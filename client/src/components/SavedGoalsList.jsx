export function SavedGoalsList({ goals, onDelete }) {
  if (goals.length === 0) {
    return (
      <div className="card">
        <h2>Saved goals</h2>
        <p className="hint">No goals saved yet. Refine one above and click “Save”.</p>
      </div>
    );
  }
  return (
    <div className="card">
      <h2>Saved goals ({goals.length})</h2>
      {goals.map((g) => (
        <div key={g.id} className="saved-item">
          <header>
            <div>
              <strong>{g.refined_goal}</strong>
              <div className="meta">
                from “{g.original_input}” · {new Date(g.created_at).toLocaleString()}
              </div>
            </div>
            <button className="danger" onClick={() => onDelete(g.id)}>
              Delete
            </button>
          </header>
          <details>
            <summary>{g.key_results.length} key results</summary>
            <ul className="krs" style={{ marginTop: 8 }}>
              {g.key_results.map((kr, i) => (
                <li key={i}>{kr}</li>
              ))}
            </ul>
          </details>
        </div>
      ))}
    </div>
  );
}
