# AI Goal Coach — Design Document & ADR

An "AI Partner" that turns vague aspirations (_"I want to get better at sales"_)
into **SMART goals** with measurable key results, using Google Gemini's structured
JSON output, end-to-end telemetry, and a model-agnostic eval harness.

This README is intentionally written as a **design document**: it explains _why_
each major decision was made, what was sacrificed, and how the system would
evolve at 10,000-user scale. Setup instructions are at the bottom (§6).

---

## Design decisions (short)

- Backend exists as a trust boundary so API keys never leave the server.
- Provider JSON-mode + Zod re-validation prevent contract hallucination while
  still allowing rich schema-level checks (lengths, ranges, non-empty strings).
- Storage is a simple JSON-file-backed repository (`server/data/goals.json`) to
  keep the demo zero-infra. Replace with Postgres via the `goalRepo` interface
  for production.



## 1. Goals & Non-Goals

| Goals                                                                                            | Non-Goals                                         |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| Force the LLM to produce **structured, validated** output (no regex, no contract hallucination). | Auth, multi-tenancy, real-time collaboration.     |
| Give the engineer running the system **first-class observability** (latency, tokens, cost).      | A polished design system / mobile responsiveness. |
| Make the AI provider **swappable** without touching routes or UI.                                | Persistence beyond a single dev machine.          |
| Provide a **regression net** (evals) for prompt or model changes.                                | A real CI/CD pipeline.                            |
| Handle adversarial input (gibberish, prompt injection, SQL) gracefully.                          | A complete security review.                       |

---

## 2. Architecture at a Glance

```
   ┌──────────────┐      HTTP/JSON      ┌──────────────┐      HTTPS      ┌────────────┐
   │   Browser    │  ───────────────►   │   Express    │  ─────────────► │   Gemini   │
   │ React + Vite │  ◄───────────────   │  API server  │  ◄───────────── │ 2.5 Flash  │
   └──────────────┘                     └──────┬───────┘                 └────────────┘
                          ┌────────────────────┼────────────────────┐
                          ▼                    ▼                    ▼
                       schema/              storage/          observability/
                    (Zod, single        (JSON file repo,       (telemetry:
                  source of truth)       swappable for DB)   latency, tokens, $)
```

**Three things to notice:**

1. The browser **never** talks to Gemini directly — the API key, telemetry, and guardrails all live behind the server.
2. `schema/` is the single contract used by the AI layer, the HTTP layer, and the eval suite.
3. `storage/` and `observability/` are abstractions, not tools — the JSON file and the JSON-line logger can be swapped for Postgres and OpenTelemetry without touching routes.

### Why a backend at all?

The simplest possible thing would be the React app calling Gemini directly. I
explicitly rejected that because:

1. **The API key would ship to every browser.** Anyone could inspect the bundle and burn the quota.
2. **Telemetry would be unauditable** — clients can lie or fail to report.
3. **Guardrails would be client-side**, i.e. trivially bypassable.

The backend exists primarily as a **trust boundary**, secondary as a place to
centralize logging and validation.

### Layering rules

Direction of imports — never the other way:

```
routes/  ──►  ai/   ──►  schema/
   │           │
   ▼           ▼
storage/   observability/
```

- `ai/` never imports `express`.
- `routes/` never imports `@google/generative-ai`.
- `storage/` never imports schemas it doesn't own.

Every layer is unit-testable with no network and no mocking framework.

---

## 3. Architecture Decision Records

### Q1. Why this specific AI model? → **Google Gemini 2.5 Flash

I picked Gemini 2.5 Flash because it was the only candidate that simultaneously
satisfied **all four** hard constraints from the brief:

1. **Free tier that's actually usable** — 250K TPM / 20 RPD, enough to run evals on every commit, demo live, and serve a small pilot. (OpenAI/Anthropic: paid only.)
2. **First-class JSON Mode** — `responseMimeType: "application/json"` + `responseSchema` constrains the model at decode time. (Hugging Face / Llama: no first-class guarantee → you fall back to regex/JSON-repair, exactly what the brief forbade.)
3. **Latency that fits a button click** (~1 s p50).
4. **Zero install** for the reviewer — an API key in 30 seconds.

**Why Flash over Pro.** The task is short (≤ ~400 output tokens) and fully
schema-bounded — bigger models give no measurable quality lift on this prompt
(verified with the eval suite), but they're 2–3× slower and ~16× more expensive
per token. Flash wins on cost-per-correct-answer.

**The escape hatch.** Only one line in the entire codebase names "Gemini"
(`server/src/server.js`); everything else talks through the `AiClient` shape
(`server/src/ai/types.js`). Swapping to OpenAI, Vertex AI, Llama, or anything
else is a one-file change, with the eval harness as the safety net.

---

### Q2. Why this method for JSON enforcement? → **Provider JSON Mode + Zod re-validation** _(see ADR-002)_

Not Zod **instead of** JSON mode — Zod **on top of** JSON mode. They guard
different failure modes:

| Concern                                                        | JSON Mode | Zod |
| -------------------------------------------------------------- | :-------: | :-: |
| Output is parseable JSON (no markdown fences, no prose)        |    ✅     | ❌  |
| Required fields exist & types are right                        |    ✅     | ✅  |
| `confidence_score` is **integer 1–10** (not `7.5`, `42`)       |    ❌     | ✅  |
| `key_results` has **3–5** items (not 1, not 12)                |    ❌     | ✅  |
| `refined_goal` is **non-empty / ≥ 10 chars**                   |    ❌     | ✅  |
| Produces a **typed, narrowed object** for the rest of the code |    ❌     | ✅  |
| **Provider-portable** when we swap to OpenAI / Llama           |    ❌     | ✅  |

- **JSON Mode alone** keeps the model from sending garbage _bytes_, but lets `{ "refined_goal": "", "key_results": [], "confidence_score": 42 }` through.
- **Zod alone** trips constantly on prose preambles (`"Sure! Here's your goal: \`\`\`json…"`) — leading to brittle retry/repair logic that becomes the regex hack the brief forbade.
- **Together** = defense in depth. JSON Mode raises parse-success to ~100%; Zod is the _actual_ contract (semantics, business rules, narrowing, error messages).

**Bonus payoff.** The same Zod schema is the single source of truth for three
consumers — AI output validation, the `/api/refine` request body validator, and
the eval assertions. One change, three call sites updated automatically.

**Rejected alternatives:** prompt-only + `JSON.parse` (regex in disguise),
function-calling/tools (heavier API for one return value), JSON Mode alone (no
semantics), Zod alone (too many parse failures).

---

### Q3. What did I sacrifice for speed, and how to fix at 10,000 users ?

| #   | Cut today                                            | First failure mode at 10k users                                    | Fix _(§4 ref)_                                                                                                                                          |
| --- | ---------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **JSON file storage** (no concurrency, no indexes)   | Lost writes on simultaneous saves; full-file reads at every GET.   | Drop-in **PostgreSQL** behind the same `goalRepo` interface. _(§4.1)_                                                                                   |
| 2   | **No rate limiting / no budget control**             | One user burns the 15-RPM free quota for everyone in 1 second.     | **Redis token-bucket** rate limiter + **per-user daily token budget** computed from the telemetry we already log. _(§4.2)_                              |
| 3   | **No caching** — every refine is a fresh LLM call    | ~30–60% of inputs are near-duplicates ("learn AI" / "Learn ai").   | **Exact-match Redis cache** keyed by `sha256(input + model + prompt_version)`, then a **semantic cache** (embeddings + cosine ≥ 0.95). _(§4.4)_         |
| 4   | **In-process AI call** blocks the Express event loop | Tail latency spikes; one slow Gemini call stalls others.           | Move refinement to a **BullMQ/SQS worker pool**; API returns a job ID, client streams via SSE/WebSocket. _(§4.7)_                                       |
| 5   | **Hand-rolled JSON-line logs**                       | No dashboards, no alerting on cost spikes or quality regressions.  | Replace `logAiCall` internals with **OpenTelemetry** histograms/counters → Grafana/Datadog. **Zero route changes** because of the abstraction. _(§4.5)_ |
| 6   | **4-case eval suite, run manually**                  | Prompt or model changes ship without quality regression detection. | **CI-gated** evals on every PR touching `ai/`/`schema/`/prompt; expand to ~100 labeled cases; **shadow-run** new models on 1% of prod traffic. _(§4.6)_ |
| 7   | **Naïve guardrails** (3 layers, no abuse detection)  | Determined attackers turn the endpoint into a free LLM proxy.      | Dedicated **moderation pass** + **per-user `confidence_score` distribution** for bot detection + signed short-lived auth tokens. _(§4.3)_               |
| 8   | **No auth / multi-tenancy**                          | Anyone with the URL can read/write everyone's goals.               | OIDC → JWT → `req.user.id`; row-level filter in `goalRepo`; secrets in **AWS/GCP Secret Manager**, not `.env`. _(§4.8)_                                 |
| 9   | **Single region**                                    | Cross-continent users see 300+ ms RTT before the LLM even starts.  | Deploy to **2–3 regions** behind a latency-routed CDN; pin to nearest Gemini regional endpoint. _(§4.9)_                                                |

**The principle behind every fix:** none of them require rewriting business
logic — they all drop in behind an existing abstraction (`goalRepo`, `AiClient`,
`logAiCall`). That's what the architecture was designed to enable. The
trade-offs were chosen so the _escape paths_ would be cheap.



## Quick start (Windows PowerShell)

1. Install deps (from project root):

```powershell
npm run install:all
```

2. Configure the server:

```powershell
cd server
copy .env.example .env
# Edit .env and set GEMINI_API_KEY; optionally set GEMINI_MODEL
```

3. Start the backend and frontend in two terminals:

Terminal 1 (backend, default: http://localhost:4000)

```powershell
npm run dev:server
```

Terminal 2 (frontend, default: http://localhost:5173)

```powershell
npm run dev:client
```

Open http://localhost:5173 to use the UI.

Run the evals (gates prompt+model changes):

```powershell
npm run eval
```

The eval script exits non-zero on any failure (structural or semantic).


## Files you should know

- `server/src/server.js` — composition root; reads `GEMINI_API_KEY` and
  `GEMINI_MODEL`, mounts routes.
- `server/src/schema/refinedGoal.js` — Zod schema used by AI client, routes,
  and evals.
- `server/src/ai/geminiClient.js` — Gemini client that uses provider JSON mode
  (`responseMimeType: "application/json"`) and re-validates with Zod.
- `server/src/observability/telemetry.js` — `logAiCall()` and `withTiming()`;
  writes JSON-lines to `server/logs/telemetry.log`.
- `server/src/routes/refine.js` — `POST /api/refine` with pre-filter, AI call,
  telemetry, and `MIN_CONFIDENCE` enforcement.
- `server/src/storage/goalRepo.js` — JSON-file-backed repo for saved goals.
- `server/evals/test_evals.js` — live eval harness (3 happy + 1 adversarial).
- `client/src/*` — React + Vite frontend (no secrets in client).

---

## Environment variables

- `GEMINI_API_KEY` — required. Put it in `server/.env` (do NOT commit).
- `GEMINI_MODEL` — optional. Defaults in code to a recent flash model; set in
  `.env` to override (e.g. `gemini-2.5-flash`). If you
  see model 404s, pick a model from your provider account or revert to
  `gemini-2.5-flash`.
- `PORT` — optional backend port (default 4000).

Note: `.env.example` in the repo is sanitized — it contains a placeholder.

---

## Telemetry

Telemetry is intentionally lightweight and local by default. Each AI call is
logged as a single JSON-line to `server/logs/telemetry.log` with these fields:

- ts, event, model, latency_ms
- tokens: { prompt, completion, total }
- estimated_cost_usd
- input_preview (first 120 chars)
- output_valid, confidence_score, error

This file is easy to ingest into Loki/Datadog/CloudWatch or to replace with an
OpenTelemetry exporter by changing a single function in
`server/src/observability/telemetry.js`.

---

## Evals

Run `npm run eval` to execute `server/evals/test_evals.js`. The script runs a
small set of real calls against the configured Gemini model and validates both
the JSON shape (Zod) and a handful of semantic checks (confidence thresholds
and basic content expectations). It exits non-zero on any failure — suitable
for gating changes to prompts or model selection in CI.

If evals fail with 404s or authentication errors, check `GEMINI_API_KEY` and
`GEMINI_MODEL` in `server/.env`.

---

## Troubleshooting (common issues)

1. Dev server exits immediately with code 1

- Action: Start the server directly to see the stack trace:

```powershell
cd server
node --trace-warnings src/server.js
```

- What to check:
  - Is `GEMINI_API_KEY` set in `server/.env`?
  - Do you have duplicate server ports in use? (change `PORT`)
  - Check `server/logs/telemetry.log` and the terminal output for the stack.

2. `listModels` or model calls return 404 (model retired)

- Action: Try a known-good model in `server/.env` such as `gemini-2.5-flash`,
  restart the server, and re-run the evals. If you have access to newer models
  (e.g. `gemini-3.1-flash-lite`), you can try them — but confirm with your
  provider account or the provider's model list API.

3. Eval failures on the adversarial case

- That's expected during development sometimes. The adversarial eval is meant
  to catch regressions in prompt safety and model self-reporting. If it fails,
  inspect the telemetry and the raw model response in the eval script output.

4. Telemetry doesn't show up

- Ensure `server/logs/` exists and is writable by your user. The logger will
  create the file if it can write to the directory.

---

## Next steps and low-risk improvements

- Add a CI job that runs `npm run eval` on PRs touching `server/src/ai` or
  `server/src/schema`.
- Swap `goalRepo` to a Postgres-backed implementation behind the same
  interface for concurrency and durability.
- Add a rate limiter (Redis token bucket) before calling Gemini to protect the
  free tier quota.

