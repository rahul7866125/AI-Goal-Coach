import fs from "node:fs";
import path from "node:path";

/**
 * Lightweight observability layer.
 *
 * Demonstrates the *pattern* a production system would use: every AI
 * call goes through `logAiCall`, so latency, tokens and cost can later
 * be shipped to Datadog / OpenTelemetry / a warehouse without touching
 * route code.
 *
 * @typedef {Object} AiCallTelemetry
 * @property {string} model
 * @property {number} latency_ms
 * @property {{prompt:number, completion:number, total:number}} tokens
 * @property {string} input_preview
 * @property {boolean} output_valid
 * @property {number} [confidence_score]
 * @property {string} [error]
 */

// Free-tier Gemini 2.5 Flash pricing (USD per 1M tokens) — used only as
// an *estimate* so engineers can see relative cost in logs.
const PRICE_PER_M = { prompt: 0.075, completion: 0.3 };

function estimateCostUsd(prompt, completion) {
  return (
    (prompt / 1_000_000) * PRICE_PER_M.prompt +
    (completion / 1_000_000) * PRICE_PER_M.completion
  );
}

const LOG_DIR = path.resolve(process.cwd(), "logs");
const LOG_FILE = path.join(LOG_DIR, "telemetry.log");

function ensureLogDir() {
  if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
}

function emit(record) {
  const line = JSON.stringify(record);
  // 1. Console (visible during dev)
  console.log(line);
  // 2. File (persistent, tail-able)
  try {
    ensureLogDir();
    fs.appendFileSync(LOG_FILE, line + "\n");
  } catch {
    /* never let logging crash the request */
  }
}

/** @param {AiCallTelemetry} t */
export function logAiCall(t) {
  emit({
    ts: new Date().toISOString(),
    event: "ai.call",
    model: t.model,
    latency_ms: t.latency_ms,
    tokens: t.tokens,
    estimated_cost_usd: Number(
      estimateCostUsd(t.tokens.prompt, t.tokens.completion).toFixed(8),
    ),
    input_preview: t.input_preview.slice(0, 120),
    output_valid: t.output_valid,
    confidence_score: t.confidence_score,
    error: t.error,
  });
}

/** Tiny helper for timing. */
export async function withTiming(fn) {
  const start = Date.now();
  const value = await fn();
  return { value, latency_ms: Date.now() - start };
}
