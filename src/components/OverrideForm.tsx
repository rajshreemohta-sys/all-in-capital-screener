"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function OverrideForm({ id, criterionId, current }: { id: string; criterionId: number; current: number | null }) {
  const [open, setOpen] = useState(false);
  const [score, setScore] = useState<string>(current === null ? "" : String(current));
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  if (!open) return <button className="btn btn-ghost" onClick={() => setOpen(true)}>Correct this criterion score</button>;
  async function save() {
    setErr(null);
    const r = await fetch(`/api/applications/${id}/override`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ criterion_id: criterionId, score: Number(score), reason }) });
    const j = await r.json();
    if (!r.ok) return setErr(j.error ?? "Failed");
    setOpen(false);
    router.refresh();
  }
  return (
    <div className="card" style={{ background: "var(--aic-surface-2)", marginTop: 8, padding: 16 }}>
      <div className="grid-3">
        <label className="field"><span>Your score (0 to 10)</span><input type="number" min={0} max={10} step={1} value={score} onChange={(e) => setScore(e.target.value)} /></label>
        <label className="field" style={{ gridColumn: "span 2" }}><span>Reason (required, one line)</span><input type="text" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why the system got this criterion wrong" /></label>
      </div>
      <div className="btn-row">
        <button className="btn btn-primary btn-sm" disabled={!reason.trim() || score === ""} onClick={save}>Save correction</button>
        <button className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
        {err && <span className="error">{err}</span>}
      </div>
      <p className="xs muted" style={{ marginTop: 8 }}>The system score stays on record. Your score and reason are saved as a correction and reused for similar companies.</p>
    </div>
  );
}
