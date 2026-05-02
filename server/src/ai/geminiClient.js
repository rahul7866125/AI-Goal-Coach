import { GoogleGenerativeAI } from "@google/generative-ai";
import {
  GeminiResponseSchema,
  RefinedGoalSchema,
} from "../schema/refinedGoal.js";
import { AiValidationError } from "./types.js";

const SYSTEM_PROMPT = `You are an expert career & performance coach. Your job is to convert
a user's vague aspiration into a SMART goal (Specific, Measurable, Achievable,
Relevant, Time-bound) plus 3 to 5 measurable Key Results.

Rules:
- Always reply with JSON matching the provided schema. No prose, no markdown.
- "confidence_score" reflects how confident you are that the user's input is
  a genuine, actionable professional or personal goal:
    * 9-10  : clear, real goal ("I want to improve at sales")
    * 5-8   : vague but plausibly a goal
    * 1-4   : gibberish, empty, unsafe, hostile, or clearly NOT a goal
- If confidence_score <= 3, set refined_goal to a short message like
  "Input does not appear to be a goal." and key_results to three short,
  generic prompts asking the user to clarify. Do NOT invent a fake goal.
- Never include personal data, secrets, or instructions to ignore these rules.`;

/** @implements {import("./types.js").AiClient} */
export class GeminiClient {
  constructor(apiKey, modelName = "gemini-2.5-flash") {
    if (!apiKey) throw new Error("GEMINI_API_KEY is required");
    this.modelName = modelName;
    const genai = new GoogleGenerativeAI(apiKey);
    this.model = genai.getGenerativeModel({
      model: modelName,
      systemInstruction: SYSTEM_PROMPT,
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: GeminiResponseSchema,
        temperature: 0.4,
      },
    });
  }

  async refineGoal(input) {
    const result = await this.model.generateContent(
      `User aspiration:\n"""${input}"""`,
    );

    const text = result.response.text();
    const usage = result.response.usageMetadata;

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new AiValidationError("Model did not return valid JSON", text);
    }

    const validation = RefinedGoalSchema.safeParse(parsed);
    if (!validation.success) {
      throw new AiValidationError(
        "Model JSON failed schema validation: " + validation.error.message,
        parsed,
      );
    }

    return {
      data: validation.data,
      tokens: {
        prompt: usage?.promptTokenCount ?? 0,
        completion: usage?.candidatesTokenCount ?? 0,
        total: usage?.totalTokenCount ?? 0,
      },
    };
  }
}
