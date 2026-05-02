/**
 * Abstract AI boundary. Swap Gemini for OpenAI / HuggingFace / Ollama
 * by writing another module exposing the same shape — routes and UI
 * never change.
 *
 * @typedef {Object} RefineResult
 * @property {{refined_goal:string, key_results:string[], confidence_score:number}} data
 * @property {{prompt:number, completion:number, total:number}} tokens
 *
 * @typedef {Object} AiClient
 * @property {string} modelName
 * @property {(input: string) => Promise<RefineResult>} refineGoal
 */

export class AiValidationError extends Error {
  constructor(message, raw) {
    super(message);
    this.name = "AiValidationError";
    this.raw = raw;
  }
}
