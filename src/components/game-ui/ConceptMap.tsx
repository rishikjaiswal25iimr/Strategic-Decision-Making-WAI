export function ConceptMap({ rows, note }: { rows: { stage: string; concepts: string; sessions: string; model: string }[]; note?: string }) {
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Game stage</th><th>Course concepts</th><th>Sessions</th><th>Analytical model used</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.stage}><td className="font-semibold">{r.stage}</td><td>{r.concepts}</td><td className="tabular-nums">{r.sessions}</td><td>{r.model}</td></tr>)}</tbody>
        </table>
      </div>
      <p className="muted mt-2 text-[12.5px]">{note ?? 'Session numbers follow the course outline for Strategic Decision Making: A Game Theoretic Approach (IIM Ranchi, Term V). Concepts marked as extensions are complementary and not claimed to be part of the syllabus.'}</p>
    </div>
  );
}
