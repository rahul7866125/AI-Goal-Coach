// Simple typed-by-convention client. Server response shape:
//   RefinedGoal = { refined_goal, key_results[], confidence_score }
//   SavedGoal   = RefinedGoal & { id, original_input, created_at }

async function handle(res) {
  if (!res.ok) {
    let body = { error: `HTTP ${res.status}` };
    try {
      body = await res.json();
    } catch {
      /* ignore */
    }
    const err = new Error(body.error || `HTTP ${res.status}`);
    Object.assign(err, body);
    throw err;
  }
  return res.json();
}

export const api = {
  refine(input) {
    return fetch("/api/refine", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input }),
    }).then(handle);
  },

  listGoals() {
    return fetch("/api/goals").then(handle);
  },

  saveGoal(payload) {
    return fetch("/api/goals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then(handle);
  },

  deleteGoal(id) {
    return fetch(`/api/goals/${id}`, { method: "DELETE" }).then((r) => {
      if (!r.ok && r.status !== 204) throw new Error("Delete failed");
    });
  },
};
