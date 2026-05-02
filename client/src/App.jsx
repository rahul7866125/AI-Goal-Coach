import { useEffect, useState } from "react";
import { api } from "./api/client.js";
import { RefinedGoalView } from "./components/RefinedGoalView.jsx";
import { SavedGoalsList } from "./components/SavedGoalsList.jsx";

export default function App() {
  const [input, setInput] = useState("");
  const [refined, setRefined] = useState(null);
  const [refinedFor, setRefinedFor] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState([]);

  async function loadSaved() {
    try {
      setSaved(await api.listGoals());
    } catch (e) {
      // non-fatal on first load
      console.error(e);
    }
  }

  useEffect(() => {
    loadSaved();
  }, []);

  async function handleRefine() {
    setError(null);
    setRefined(null);
    if (!input.trim()) {
      setError("Please type a goal first.");
      return;
    }
    setLoading(true);
    try {
      const result = await api.refine(input);
      setRefined(result);
      setRefinedFor(input);
    } catch (err) {
      const tail =
        err.confidence_score !== undefined
          ? ` (confidence ${err.confidence_score}/10)`
          : "";
      setError(err.message + tail);
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    if (!refined) return;
    setSaving(true);
    try {
      await api.saveGoal({ ...refined, original_input: refinedFor });
      setRefined(null);
      setInput("");
      await loadSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id) {
    await api.deleteGoal(id);
    await loadSaved();
  }

  return (
    <div className="container">
      <header>
        <h1>🎯 AI Goal Coach</h1>
        <p>Turn vague aspirations into SMART goals with measurable key results.</p>
      </header>

      <div className="card">
        <h2>Your aspiration</h2>
        <textarea
          value={input}
          placeholder='e.g. "I want to get better at sales"'
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
        />
        <div className="row" style={{ marginTop: 12 }}>
          <button className="primary" onClick={handleRefine} disabled={loading}>
            {loading ? "Refining…" : "Refine with AI"}
          </button>
          <button
            className="ghost"
            onClick={() => {
              setInput("");
              setRefined(null);
              setError(null);
            }}
            disabled={loading}
          >
            Clear
          </button>
          <span className="hint">
            The AI returns structured JSON validated against a Zod schema.
          </span>
        </div>
        {error && <div className="error">{error}</div>}
      </div>

      {refined && (
        <RefinedGoalView
          goal={refined}
          originalInput={refinedFor}
          onSave={handleSave}
          saving={saving}
        />
      )}

      <SavedGoalsList goals={saved} onDelete={handleDelete} />
    </div>
  );
}
