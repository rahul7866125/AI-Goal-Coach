import { Router } from "express";
import { z } from "zod";
import { goalRepo } from "../storage/goalRepo.js";
import { RefinedGoalSchema } from "../schema/refinedGoal.js";

const SaveRequestSchema = RefinedGoalSchema.extend({
  original_input: z.string().min(1).max(2000),
});

export function goalsRouter() {
  const r = Router();

  r.get("/", (_req, res) => {
    res.json(goalRepo.list());
  });

  r.post("/", (req, res) => {
    const parse = SaveRequestSchema.safeParse(req.body);
    if (!parse.success) {
      return res
        .status(400)
        .json({
          error: "Invalid goal payload",
          details: parse.error.flatten(),
        });
    }
    const saved = goalRepo.save(parse.data);
    res.status(201).json(saved);
  });

  r.delete("/:id", (req, res) => {
    const ok = goalRepo.remove(req.params.id);
    if (!ok) return res.status(404).json({ error: "Not found" });
    res.status(204).end();
  });

  return r;
}
