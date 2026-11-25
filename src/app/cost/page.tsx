import Link from "next/link";
import { sql } from "@/lib/db";
import { dailyLimitInr, isPaused } from "@/lib/gemini";

export const dynamic = "force-dynamic";

const inr = (n: number) => `₹${Number(n).toFixed(2)}`;


function Tbl({ rows, label }: { rows: { d: string; inr: number; calls: number; apps: number }[]; label: string }) {
  return (
    <div className="table-wrap"><table className="data"><thead><tr><th>{label}</th><th className="num">Cost</th><th className="num">Calls</th><th className="num">Apps</th></tr></thead>
      <tbody>{rows.length ? rows.map((r) => <tr key={r.d}><td className="small">{r.d}</td><td className="num">{inr(r.inr)}</td><td className="num">{r.calls}</td><td className="num">{r.apps}</td></tr>) : <tr><td colSpan={4} className="muted small">No calls yet</td></tr>}</tbody></table></div>
  );
}

export default async function Cost() {
  const tz = "Asia/Kolkata";
  const [byApp, byDay, byWeek, byMonth, byCall, totals, recent, pause] = await Promise.all([
    sql`SELECT m.application_id, a.company, a.origin, SUM(m.cost_inr)::float inr, count(*)::int calls, SUM(m.input_tokens)::int tin, SUM(m.output_tokens)::int tout FROM model_calls m LEFT JOIN applications a ON a.id = m.application_id GROUP BY 1,2,3 ORDER BY inr DESC LIMIT 200`,
    sql`SELECT to_char(date_trunc('day', created_at AT TIME ZONE ${tz}), 'YYYY-MM-DD') d, SUM(cost_inr)::float inr, count(*)::int calls, count(DISTINCT application_id)::int apps FROM model_calls GROUP BY 1 ORDER BY 1 DESC LIMIT 60`,
    sql`SELECT to_char(date_trunc('week', created_at AT TIME ZONE ${tz}), 'YYYY-MM-DD') d, SUM(cost_inr)::float inr, count(*)::int calls, count(DISTINCT application_id)::int apps FROM model_calls GROUP BY 1 ORDER BY 1 DESC LIMIT 26`,
    sql`SELECT to_char(date_trunc('month', created_at AT TIME ZONE ${tz}), 'YYYY-MM') d, SUM(cost_inr)::float inr, count(*)::int calls, count(DISTINCT application_id)::int apps FROM model_calls GROUP BY 1 ORDER BY 1 DESC LIMIT 12`,
    sql`SELECT call, count(*)::int calls, SUM(cost_inr)::float inr, AVG(latency_ms)::int ms, SUM(CASE WHEN status <> 'ok' THEN 1 ELSE 0 END)::int failed FROM model_calls GROUP BY 1 ORDER BY inr DESC`,
    sql`SELECT COALESCE(SUM(cost_inr),0)::float inr, count(*)::int calls, count(DISTINCT application_id)::int apps FROM model_calls`,
    sql`SELECT m.created_at, m.application_id, m.call, m.model, m.gateway, m.attempt, m.status, m.input_tokens, m.output_tokens, m.cost_inr::float inr, m.latency_ms, m.prompt_version, m.rubric_version, m.error FROM model_calls m ORDER BY m.id DESC LIMIT 60`,
    isPaused(),
  ]);
  const scoredApps = byApp.filter((a) => a.application_id);
  const perApp = scoredApps.length ? scoredApps.reduce((s, a) => s + a.inr, 0) / scoredApps.length : 0;
  return (
    <main className="page">
      <div className="page-title"><div><span className="eyebrow">Operations</span><h1>Cost</h1><p>Every model call, priced in rupees. Token prices come from env (<code>GEMINI_PRICE_*</code>); INR conversion uses the rubric&apos;s usd_inr_rate.</p></div></div>
      {pause.paused ? (
        <div className="banner st-flag" role="alert"><span aria-hidden>⚑</span><div><strong>Paused.</strong> Today: {inr(pause.spent)} of the {inr(pause.limit)} daily limit. Scoring resumes at midnight IST or when <code>DAILY_LIMIT_INR</code> is raised.</div></div>
      ) : (
        <div className="banner st-clear"><span aria-hidden>✓</span><div><strong>Running.</strong> Today: {inr(pause.spent)} of the {inr(dailyLimitInr())} daily limit ({Math.round((pause.spent / pause.limit) * 100)}%).</div></div>
      )}
      <div className="scorebar" style={{ marginBottom: 25 }}>
        <div className="score-tile"><div className="k">All time</div><div className="v">{inr(totals[0].inr)}</div></div>
        <div className="score-tile"><div className="k">Model calls</div><div className="v">{totals[0].calls}</div></div>
        <div className="score-tile"><div className="k">Applications</div><div className="v">{totals[0].apps}</div></div>
        <div className="score-tile"><div className="k">Avg per application</div><div className="v">{inr(perApp)}</div><div className="xs muted">× 100 a month ≈ {inr(perApp * 100)}</div></div>
      </div>
      <div className="grid-3">
        <section className="card"><h2>By day (IST)</h2><Tbl rows={byDay as never} label="Day" /></section>
        <section className="card"><h2>By week</h2><Tbl rows={byWeek as never} label="Week of" /></section>
        <section className="card"><h2>By month</h2><Tbl rows={byMonth as never} label="Month" /></section>
      </div>
      <section className="card">
        <h2>By call type</h2>
        <div className="table-wrap"><table className="data"><thead><tr><th>Call</th><th className="num">Calls</th><th className="num">Failed attempts</th><th className="num">Avg ms</th><th className="num">Cost</th></tr></thead>
          <tbody>{byCall.map((c) => <tr key={c.call}><td className="small">{c.call}</td><td className="num">{c.calls}</td><td className="num">{c.failed}</td><td className="num">{c.ms}</td><td className="num">{inr(c.inr)}</td></tr>)}</tbody></table></div>
      </section>
      <section className="card">
        <h2>By application</h2>
        <div className="table-wrap"><table className="data"><thead><tr><th>Application</th><th className="num">Calls</th><th className="num">Tokens in / out</th><th className="num">Cost</th></tr></thead>
          <tbody>{byApp.map((a) => <tr key={a.application_id ?? "none"}><td className="company-cell">{a.application_id ? <Link href={`/applications/${a.application_id}`}>{a.company}</Link> : "—"}<div className="xs muted">{a.application_id} · {a.origin}</div></td><td className="num">{a.calls}</td><td className="num">{a.tin} / {a.tout}</td><td className="num">{inr(a.inr)}</td></tr>)}</tbody></table></div>
      </section>
      <section className="card">
        <h2>Recent calls</h2>
        <div className="table-wrap"><table className="data"><thead><tr><th>When</th><th>App</th><th>Call</th><th>Gateway</th><th>Try</th><th>Status</th><th className="num">ms</th><th className="num">Cost</th><th>Versions</th></tr></thead>
          <tbody>{recent.map((c, i) => <tr key={i}><td className="xs">{new Date(c.created_at).toLocaleString("en-GB", { timeZone: tz, dateStyle: "short", timeStyle: "medium" })}</td><td className="xs">{c.application_id}</td><td className="small">{c.call}</td><td className="xs">{c.gateway}</td><td className="num">{c.attempt}</td><td>{c.status === "ok" ? <span className="pill st-clear">ok</span> : <span className="pill st-flag" title={c.error ?? ""}>{c.status}</span>}</td><td className="num">{c.latency_ms}</td><td className="num">{inr(c.inr)}</td><td className="xs muted">{c.prompt_version}/{c.rubric_version}</td></tr>)}</tbody></table></div>
      </section>
    </main>
  );
}
