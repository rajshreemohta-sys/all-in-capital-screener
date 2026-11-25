"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CallPill } from "./Pills";

type D = { outcome: string; reason: string; created_at: string; suggested: string | null; correction_id: string | null; decided_by: string };
const OPTIONS = [
  { v: "take_call", label: "Take the call" },
  { v: "hold", label: "Hold" },
  { v: "pass_for_now", label: "Pass for now" },
];

export function DecisionPanel({ id, suggested, decisions }: { id: string; suggested: string | null; decisions: D[] }) {
  const [choice, setChoice] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  async function submit() {
    if (!choice || !reason.trim()) return;
    setBusy(true);
    setErr(null);
    const r = await fetch(`/api/applications/${id}/decision`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ outcome: choice, reason }) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) return setErr(j.error ?? "Failed");
    setChoice(null);
    setReason("");
    router.refresh();
  }
  return (
    <section className="card">
      <h2>Your decision</h2>
      <p className="small muted">Nothing moves until you click. Each outcome needs a one-line reason. If you differ from the suggestion, it is saved as a correction and shown to future screens of similar companies.</p>
      <div className="btn-row" role="group" aria-label="Outcome">
        {OPTIONS.map((o) => (
          <button key={o.v} className={`btn ${choice === o.v ? "btn-primary" : "btn-secondary"}`} onClick={() => setChoice(o.v)} aria-pressed={choice === o.v}>
            {o.label}{suggested === o.v ? " · suggested" : ""}
          </button>
        ))}
      </div>
      {choice && (
        <div style={{ marginTop: 16 }}>
          <label className="field">
            <span>One-line reason {suggested && choice !== suggested ? <em className="error">(differs from the suggestion: this becomes a correction)</em> : null}</span>
            <input type="text" value={reason} maxLength={240} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Repeat rate not tracked; a missing number should drag the score" />
          </label>
          <div className="btn-row">
            <button className="btn btn-primary" onClick={submit} disabled={busy || !reason.trim()}>{busy ? "Saving…" : "Confirm"}</button>
            <button className="btn btn-ghost" onClick={() => setChoice(null)}>Cancel</button>
            {err && <span className="error">{err}</span>}
          </div>
        </div>
      )}
      {decisions.length > 0 && (
        <div className="table-wrap" style={{ marginTop: 16 }}>
          <table className="data">
            <thead><tr><th>When</th><th>Decision</th><th>Suggested</th><th>Reason</th><th>Correction</th></tr></thead>
            <tbody>
              {decisions.map((d, i) => (
                <tr key={i}>
                  <td className="xs">{new Date(d.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}<div className="muted">{d.decided_by}</div></td>
                  <td><CallPill call={d.outcome} /></td>
                  <td><CallPill call={d.suggested} /></td>
                  <td className="small">{d.reason}</td>
                  <td className="xs">{d.correction_id ?? <span className="muted">agreed</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
