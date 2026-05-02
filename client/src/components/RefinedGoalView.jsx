function confidenceBadge(score) {
  if (score >= 7) return <span className="badge ok">confidence {score}/10</span>;
  if (score >= 4) return <span className="badge warn">confidence {score}/10</span>;
  return <span className="badge bad">confidence {score}/10</span>;
}

export function RefinedGoalView({ goal, onSave, saving }) {
  return (
    <div className="card refined">
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
        <h3>Refined SMART Goal</h3>
        {confidenceBadge(goal.confidence_score)}
      </div>
      <p className="goal">{goal.refined_goal}</p>

      <h3>Key Results</h3>
      <ul className="krs">
        {goal.key_results.map((kr, i) => (
          <li key={i}>{kr}</li>
        ))}
      </ul>

      <div className="row" style={{ marginTop: 16 }}>
        <button className="primary" onClick={onSave} disabled={saving}>
          {saving ? "Saving…" : "Save goal"}
        </button>
      </div>
    </div>
  );
}
