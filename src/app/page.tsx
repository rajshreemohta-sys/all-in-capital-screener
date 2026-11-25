import Link from "next/link";
import { inboxRows } from "@/lib/views";
import { isPaused } from "@/lib/gemini";
import { queueCounts } from "@/lib/queue";
import { AppStatusPill, CallPill, fmtScore } from "@/components/Pills";
import { QueueControls } from "@/components/QueueControls";
import type { GateResult } from "@/lib/types";

export const dynamic = "force-dynamic";

const ORIGINS: Record<string, string> = { inbound: "Inbound", seed: "Inbound", test: "Test", backtest_loop1: "Backtest", backtest_memo: "Backtest" };

export default async function Inbox({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view = "inbound" } = await searchParams;
  const [rows, pause, counts] = await Promise.all([inboxRows(), isPaused(), queueCounts()]);
  const filtered = rows.filter((r) => (view === "all" ? true : view === "inbound" ? ["inbound", "seed"].includes(r.origin) : view === "test" ? r.origin === "test" : r.origin.startsWith("backtest")));
  const tab = (v: string, label: string, n: number) => (
    <Link className="tab" aria-current={view === v ? "true" : undefined} href={`/?view=${v}`}>{label} ({n})</Link>
  );
  return (
    <main className="page">
      <div className="page-title">
        <div>
          <span className="eyebrow">Screening desk</span>
          <h1>Inbox</h1>
          <p>Every application, read against the fund&apos;s rubric with its evidence. The system suggests; you decide.</p>
        </div>
        <QueueControls counts={counts} />
      </div>
      {pause.paused && (
        <div className="banner st-flag" role="alert">
          <span aria-hidden>⚑</span>
          <div><strong>Scoring is paused.</strong> Today&apos;s model spend is ₹{pause.spent.toFixed(2)}, over the daily limit of ₹{pause.limit}. New applications wait in the queue and resume tomorrow, or raise <code>DAILY_LIMIT_INR</code>. <Link href="/cost">See costs</Link></div>
        </div>
      )}
      <div className="tabs">
        {tab("inbound", "Applications", rows.filter((r) => ["inbound", "seed"].includes(r.origin)).length)}
        {tab("test", "Test harness", rows.filter((r) => r.origin === "test").length)}
        {tab("backtest", "Backtest", rows.filter((r) => r.origin.startsWith("backtest")).length)}
        {tab("all", "All", rows.length)}
      </div>
      <section className="card">
        {filtered.length === 0 ? (
          <div className="empty"><h3>Nothing here yet</h3><p>When founders apply, their applications land here first. <Link href="/applications/new">Add one by hand</Link>.</p></div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Company</th><th>Status</th><th>Flagged gates</th>
                  <th className="num" title="Founder group score">Founder</th><th className="num" title="Business group score">Business</th><th className="num">Overall</th>
                  <th>Suggested</th><th>Decision</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const flags = ((r.gates ?? []) as GateResult[]).filter((g) => g.status === "flag");
                  return (
                    <tr key={r.id} className="row-link">
                      <td className="company-cell">
                        <Link href={`/applications/${r.id}`}>{r.company}</Link>
                        <div className="xs muted">{r.id} · {ORIGINS[r.origin] ?? r.origin} · {new Date(r.received_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</div>
                      </td>
                      <td><AppStatusPill status={r.status} />{r.status !== "scored" && r.status_reason ? <div className="xs muted" style={{ maxWidth: 220 }}>{r.status_reason}</div> : null}</td>
                      <td><div className="chips">{flags.length ? flags.map((g) => <span key={g.id} className="pill st-flag" title={g.reason}><span className="ico" aria-hidden>⚑</span>{g.id}. {g.key.replace(/_/g, " ")}</span>) : r.gates ? <span className="pill st-clear"><span className="ico" aria-hidden>✓</span>None</span> : <span className="muted">—</span>}</div></td>
                      <td className="num">{fmtScore(r.founder === null ? null : Number(r.founder))}</td>
                      <td className="num">{fmtScore(r.business === null ? null : Number(r.business))}</td>
                      <td className="num">{fmtScore(r.overall === null ? null : Number(r.overall))}</td>
                      <td><CallPill call={r.suggested} /></td>
                      <td>{r.decided ? <CallPill call={r.decided} /> : <span className="xs muted">Awaiting you</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
