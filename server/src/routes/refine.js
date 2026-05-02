import { Router } from "express";
import { z } from "zod";
import { AiValidationError } from "../ai/types.js";
import { logAiCall, withTiming } from "../observability/telemetry.js";

const RefineRequestSchema = z.object({
  input: z.string().min(1).max(2000),
});

/**
 * @param {import("../ai/types.js").AiClient} ai
 * @param {number} minConfidence
 */
export function refineRouter(ai, minConfidence) {
  const r = Router();

  r.post("/", async (req, res) => {
    const parse = RefineRequestSchema.safeParse(req.body);
    if (!parse.success) {
      return res
        .status(400)
        .json({ error: "Input is required (1-2000 characters)." });
    }
    const { input } = parse.data;

    // Cheap pre-filter guardrail (catches obvious junk before paying for a call).
    const trimmed = input.trim();
    if (trimmed.length < 3 || /^[^a-zA-Z]+$/.test(trimmed)) {
      return res.status(422).json({
        error:
          "That doesn't look like a goal. Try something like: 'I want to get better at public speaking.'",
        confidence_score: 1,
      });
    }

    try {
      const { value: result, latency_ms } = await withTiming(() =>
        ai.refineGoal(input),
      );

      logAiCall({
        model: ai.modelName,
        latency_ms,
        tokens: result.tokens,
        input_preview: input,
        output_valid: true,
        confidence_score: result.data.confidence_score,
      });

      // Confidence-based guardrail (post-call).
      if (result.data.confidence_score < minConfidence) {
        return res.status(422).json({
          error:
            "The AI isn't confident this is a real goal. Try rephrasing with more detail.",
          confidence_score: result.data.confidence_score,
          ai_suggestion: result.data.refined_goal,
        });
      }

      return res.json(result.data);
    } catch (err) {
      const message =
        err instanceof AiValidationError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Unknown AI error";

      logAiCall({
        model: ai.modelName,
        latency_ms: 0,
        tokens: { prompt: 0, completion: 0, total: 0 },
        input_preview: input,
        output_valid: false,
        error: message,
      });

      return res.status(502).json({ error: "AI call failed: " + message });
    }
  });

  return r;
}
