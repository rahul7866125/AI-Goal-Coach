/**
 * Server entry point.
 *
 * Composition root: this is the *only* place where concrete dependencies
 * (the Gemini SDK client, the Express app, env config) are wired together.
 * Routes receive their dependencies as constructor arguments so they stay
 * testable in isolation and the AI provider can be swapped by editing
 * exactly one line here.
 */
import "dotenv/config";
import express from "express";
import cors from "cors";
import { GeminiClient } from "./ai/geminiClient.js";
import { refineRouter } from "./routes/refine.js";
import { goalsRouter } from "./routes/goals.js";

const PORT = Number(process.env.PORT ?? 4000);
const MIN_CONFIDENCE = Number(process.env.MIN_CONFIDENCE ?? 4);
const MODEL = process.env.GEMINI_MODEL ?? "gemini-2.5-flash";
const KEY = process.env.GEMINI_API_KEY ?? "";

if (!KEY) {
  console.error(
    "[fatal] GEMINI_API_KEY is missing. Copy server/.env.example to .env and add your key.",
  );
  process.exit(1);
}

const ai = new GeminiClient(KEY, MODEL);
const app = express();

app.use(cors());
app.use(express.json({ limit: "32kb" }));

app.get("/api/health", (_req, res) =>
  res.json({ status: "ok", model: ai.modelName }),
);

app.use("/api/refine", refineRouter(ai, MIN_CONFIDENCE));
app.use("/api/goals", goalsRouter());

app.listen(PORT, () => {
  console.log(
    `[server] AI Goal Coach API listening on http://localhost:${PORT}`,
  );
  console.log(
    `[server] model=${ai.modelName}  min_confidence=${MIN_CONFIDENCE}`,
  );
});
