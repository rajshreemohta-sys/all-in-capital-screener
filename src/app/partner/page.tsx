import Link from "next/link";
import { sql } from "@/lib/db";
import { CallPill } from "@/components/Pills";

export const dynamic = "force-dynamic";

export default async function Partner() {
  const decisions = await sql`SELECT d.*, a.company, a.origin FROM decisions d JOIN applications a ON a.id = d.application_id ORDER BY d.created_at DESC`;
  const overrides = await sql`SELECT o.*, a.company FROM criterion_overrides o JOIN applications a ON a.id = o.application_id ORDER BY o.created_at DESC`;
  const corrections = await sql`SELECT * FROM corrections ORDER BY created_at DESC`;
  const disagree = decisions.filter((d) => d.suggested && d.suggested !== d.outcome);
  const agreeRate = decisions.length ? Math.round(((decisions.length - disagree.length) / decisions.length) * 100) : null;
  const awaiting = await sql`SELECT count(*)::int n FROM applications a JOIN runs r ON r.id = a.latest_run_id WHERE NOT EXISTS (SELECT 1 FROM decisions d WHERE d.application_id = a.id) AND a.origin IN ('inbound','seed')`;
  return (
    <main className="page">
      <div className="page-title"><div><span className="eyebrow">For Kushal and Aditya</span><h1>Partner view</h1><p>Every outcome a person chose, and every place a person disagreed with the system.</p></div></div>
      <div className="scorebar" style={{ marginBottom: 25 }}>
        <div className="score-tile"><div className="k">Outcomes decided</div><div className="v">{decisions.length}</div></div>
        <div className="score-tile"><div className="k">Disagreed with suggestion</div><div className="v">{disagree.length}</div></div>
        <div className="score-tile"><div className="k">Agreement</div><div className="v">{agreeRate === null ? "—" : `${agreeRate}%`}</div></div>
        <div className="score-tile"><div className="k">Scored, awaiting a person</div><div className="v">{awaiting[0].n}</div></div>
      </div>
      <section className="card">
        <h2>Disagreements</h2>
        {disagree.length + overrides.length === 0 ? <div className="empty"><h3>No disagreements yet</h3><p>When someone picks a different outcome or corrects a criterion score, it shows up here.</p></div> : (
          <div className="table-wrap"><table className="data">
            <thead><tr><th>When</th><th>Company</th><th>What changed</th><th>System</th><th>Human</th><th>Reason</th><th>Correction</th></tr></thead>
            <tbody>
              {disagree.map((d) => <tr key={`d${d.id}`}><td className="xs">{new Date(d.created_at).toLocaleDateString("en-GB")}</td><td className="company-cell"><Link href={`/applications/${d.application_id}`}>{d.company}</Link></td><td className="small">Outcome</td><td><CallPill call={d.suggested} /></td><td><CallPill call={d.outcome} /></td><td className="small">{d.reason}</td><td className="xs">{d.correction_id}</td></tr>)}
              {overrides.map((o) => <tr key={`o${o.id}`}><td className="xs">{new Date(o.created_at).toLocaleDateString("en-GB")}</td><td className="company-cell"><Link href={`/applications/${o.application_id}`}>{o.company}</Link></td><td className="small">Criterion {o.criterion_id} score</td><td className="small">{o.system_score ?? "not scored"}</td><td className="small">{String(o.human_score)}</td><td className="small">{o.reason}</td><td className="xs">{o.correction_id}</td></tr>)}
            </tbody>
          </table></div>
        )}
      </section>
      <section className="card">
        <h2>All outcomes</h2>
        {decisions.length === 0 ? <div className="empty"><h3>No outcomes yet</h3><p>Outcomes appear once Riya or a partner clicks Take the call, Hold or Pass for now.</p></div> : (
          <div className="table-wrap"><table className="data">
            <thead><tr><th>When</th><th>Company</th><th>By</th><th>Suggested</th><th>Decided</th><th>Reason</th></tr></thead>
            <tbody>{decisions.map((d) => <tr key={d.id}><td className="xs">{new Date(d.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}</td><td className="company-cell"><Link href={`/applications/${d.application_id}`}>{d.company}</Link><div className="xs muted">{d.application_id}{d.origin !== "inbound" && d.origin !== "seed" ? ` · ${d.origin}` : ""}</div></td><td className="small">{d.decided_by}</td><td><CallPill call={d.suggested} /></td><td><CallPill call={d.outcome} /></td><td className="small">{d.reason}</td></tr>)}</tbody>
          </table></div>
        )}
      </section>
      <section className="card">
        <h2>Correction memory <span className="small muted">({corrections.length})</span></h2>
        <p className="small muted">Sent to the model as context for similar companies. They shape the case for, case against and questions. They never change a check answer or a score.</p>
        <div className="table-wrap"><table className="data">
          <thead><tr><th>ID</th><th>Date</th><th>Company</th><th>Sector</th><th>System → Human</th><th>Reason</th></tr></thead>
          <tbody>{corrections.map((c) => <tr key={c.id}><td className="xs"><code>{c.id}</code><div className="muted">{c.source}</div></td><td className="xs">{new Date(c.created_at).toLocaleDateString("en-GB")}</td><td className="small">{c.company}</td><td className="small">{c.sector}</td><td className="small">{c.system_value} → {c.human_value}{c.criterion_id ? ` (criterion ${c.criterion_id})` : ""}</td><td className="small">{c.reason}</td></tr>)}</tbody>
        </table></div>
      </section>
    </main>
  );
}
