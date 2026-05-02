import fs from "node:fs";
import path from "node:path";
import { SavedGoalSchema } from "../schema/refinedGoal.js";

/**
 * Repository pattern over a JSON file. Swap with Postgres/Mongo later
 * without changing routes.
 */

const DATA_DIR = path.resolve(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "goals.json");

function ensure() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, "[]", "utf8");
}

function readAll() {
  ensure();
  try {
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (!Array.isArray(raw)) return [];
    // Be lenient on read; drop entries that no longer match the schema.
    return raw.filter((r) => SavedGoalSchema.safeParse(r).success);
  } catch {
    return [];
  }
}

function writeAll(goals) {
  ensure();
  fs.writeFileSync(DATA_FILE, JSON.stringify(goals, null, 2), "utf8");
}

function cryptoRandomId() {
  return (
    globalThis.crypto?.randomUUID?.() ??
    Math.random().toString(36).slice(2) + Date.now().toString(36)
  );
}

export const goalRepo = {
  list() {
    return readAll().sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  save(goal) {
    const all = readAll();
    const saved = {
      ...goal,
      id: cryptoRandomId(),
      created_at: new Date().toISOString(),
    };
    all.push(saved);
    writeAll(all);
    return saved;
  },
  remove(id) {
    const all = readAll();
    const next = all.filter((g) => g.id !== id);
    if (next.length === all.length) return false;
    writeAll(next);
    return true;
  },
};
