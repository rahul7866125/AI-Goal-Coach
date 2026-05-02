import { z } from "zod";

/**
 * Single source of truth for the AI's structured output.
 * Re-used by:
 *   - Gemini's `responseSchema` (JSON Mode)
 *   - The /api/refine response validator
 *   - The eval harness assertions
 */
export const RefinedGoalSchema = z.object({
  refined_goal: z
    .string()
    .min(10, "refined_goal must be a full SMART sentence"),
  key_results: z
    .array(z.string().min(3))
    .min(3, "need at least 3 key results")
    .max(5, "no more than 5 key results"),
  confidence_score: z
    .number()
    .int()
    .min(1)
    .max(10)
    .describe(
      "1 = input is nonsense / unsafe / not a goal. 10 = clearly a real, actionable aspiration.",
    ),
});

/**
 * Gemini-flavored JSON schema (a subset of OpenAPI). The Gemini SDK
 * enforces shape, but not Zod-level rules (e.g., min length), so we
 * always re-validate with Zod after.
 */
export const GeminiResponseSchema = {
  type: "object",
  properties: {
    refined_goal: {
      type: "string",
      description: "The SMART version of the user's goal.",
    },
    key_results: {
      type: "array",
      description: "3 to 5 measurable, time-bound steps.",
      items: { type: "string" },
    },
    confidence_score: {
      type: "integer",
      description:
        "1-10. How confident are you that the input is a genuine, actionable goal? Use <=3 for nonsense, gibberish, unsafe content, or non-goal text.",
    },
  },
  required: ["refined_goal", "key_results", "confidence_score"],
};

export const SavedGoalSchema = RefinedGoalSchema.extend({
  id: z.string(),
  original_input: z.string(),
  created_at: z.string(),
});
