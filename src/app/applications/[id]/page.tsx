import Link from "next/link";
import { notFound } from "next/navigation";
import { appDetail } from "@/lib/views";
import { getRubric } from "@/lib/rubric";
import { AnswerPill, AppStatusPill, CallPill, GatePill, fmtScore } from "@/components/Pills";
import { DecisionPanel } from "@/components/DecisionPanel";
import { OverrideForm } from "@/components/OverrideForm";
import { EmailPanel } from "@/components/EmailPanel";
import { RescoreButton } from "@/components/RescoreButton";
import type { CheckResult, Claim, CriterionScore, GateResult, Outcome, Scores } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await appDetail(id);
  if (!d) notFound();
  const { app, run } = d;
  const rubric = await getRubric(run?.rubric_version);
  const scores = (run?.scores ?? null) as Scores | null;
  const outcome = (run?.outcome ?? null) as Outcome | null;
  const gates = (run?.gates ?? []) as GateResult[];
  const checks = (run?.checks ?? []) as CheckResult[];
  const claims = (run?.claims ?? []) as Claim[];
  const b = run?.gemini_b ?? {};
  const claimById = new Map(claims.map((c) => [c.id, c]));
  const overridesByCrit = new Map<number, { human_score: number; reason: string }>();
  for (const o of [...d.overrides].reverse()) overridesByCrit.set(o.criterion_id, o);
  const latestDecision = d.decisions[0] ?? null;

  return (
    <main className="page">
      <div className="page-title">
        <div>
          <Link href="/" className="small">← Inbox</Link>
          <h1 style={{ marginTop: 8 }}>{app.company}</h1>
          <p>
            {app.id} · Founder ID {app.founder_id} · {d.founders.map((f) => f.name).join(", ") || "founders not parsed"} · received {new Date(app.received_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}
          </p>
        </div>
        <div className="btn-row">
          <AppStatusPill status={app.status} />
          <span className="pill st-neutral">Rubric {run?.rubric_version ?? rubric.version}</span>
          <span className="pill st-neutral">Prompt {run?.prompt_version ?? "—"}</span>
          <RescoreButton id={app.id} />
        </div>
      </div>

      {app.status !== "scored" && (
        <div className={`banner ${app.status === "needs_attention" ? "st-flag" : "st-info"}`} role="status">
          <span aria-hidden>{app.status === "needs_attention" ? "!" : "…"}</span>
          <div><strong>{app.status.replace("_", " ")}.</strong> {app.status_reason}</div>
        </div>
      )}

      {!run ? (
        <section className="card"><div className="empty"><h3>Not scored yet</h3><p>This application is waiting in the queue. The cron scores 5 a minute, or use “Score next 5 now” in the Inbox.</p></div></section>
      ) : (
        <>
          {/* ---------- summary ---------- */}
          <section className="card">
            <div className="scorebar">
              <div className="score-tile"><div className="k">Founder</div><div className="v">{fmtScore(scores?.founder)}<small> /10</small></div><div className="xs muted">criteria 2, 3, 4, 7, 9</div></div>
              <div className="score-tile"><div className="k">Business</div><div className="v">{fmtScore(scores?.business)}<small> /10</small></div><div className="xs muted">criteria 1, 5, 6, 8, 10, 11, 12</div></div>
              <div className="score-tile"><div className="k">Overall</div><div className="v">{fmtScore(scores?.overall)}<small> /10</small></div><div className="xs muted">mean of scored criteria</div></div>
              <div className="score-tile"><div className="k">Suggested</div><div style={{ marginTop: 8 }}><CallPill call={outcome?.suggested_call} /></div>{outcome?.deeptech_second_call && <div className="xs muted" style={{ marginTop: 6 }}>Deeptech: a partner takes the second call</div>}</div>
            </div>
            {outcome && (
              <div className="grid-2" style={{ marginTop: 20 }}>
                <div>
                  <h3 style={{ marginBottom: 8 }}>Why this suggestion</h3>
                  <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{outcome.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
                </div>
                <div>
                  <h3 style={{ marginBottom: 8 }}>What would change our view</h3>
                  {outcome.what_would_change_view.length ? (
                    <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{outcome.what_would_change_view.map((w) => <li key={w.check_id}><strong>{w.check_id}</strong> ({w.points} pts, {w.answer.replace("_", " ")}): {w.question}</li>)}</ul>
                  ) : <p className="small muted">Nothing outstanding.</p>}
                </div>
              </div>
            )}
          </section>

          {/* ---------- human decision ---------- */}
          <DecisionPanel id={app.id} suggested={outcome?.suggested_call ?? null} decisions={d.decisions.map((x) => ({ outcome: x.outcome, reason: x.reason, created_at: String(x.created_at), suggested: x.suggested, correction_id: x.correction_id, decided_by: x.decided_by }))} />

          {latestDecision?.outcome === "take_call" && (
            <EmailPanel
              id={app.id}
              emails={d.emails.map((e) => ({ id: e.id, kind: e.kind, subject: e.subject, draft_body: e.draft_body, final_body: e.final_body, status: e.status, to_email: e.to_email, error: e.error, sent_at: e.sent_at ? String(e.sent_at) : null }))}
              replies={d.replies.map((r) => ({ id: r.id, text: r.text, label: r.label, proposed_time: r.proposed_time, quote: r.quote, state: r.state, resolution: r.resolution }))}
              booked={d.booked.map((s) => ({ id: s.id, starts_at: String(s.starts_at) }))}
            />
          )}

          {/* ---------- gates ---------- */}
          <section className="card">
            <h2>Gates <span className="small muted">({gates.filter((g) => g.status === "flag").length} flagged of {gates.length})</span></h2>
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>#</th><th>Gate</th><th>Method</th><th>Status</th><th>Finding</th></tr></thead>
                <tbody>
                  {gates.map((g) => (
                    <tr key={g.id}>
                      <td>{g.id}</td>
                      <td style={{ whiteSpace: "nowrap" }}>{g.key.replace(/_/g, " ")}</td>
                      <td className="xs muted">{g.method}</td>
                      <td><GatePill status={g.status} /></td>
                      <td className="small">
                        {g.reason}
                        {g.evidence?.filter((e) => e.quote || e.detail).map((e, i) => (
                          <div key={i} className="xs muted">{e.claim_id ? <code>{e.claim_id}</code> : null} {e.quote ? <span className="quote" style={{ display: "inline-block" }}>“{e.quote}”</span> : null} {e.detail}</div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* ---------- criteria and checks ---------- */}
          <section className="card">
            <h2>Criteria and checks</h2>
            <p className="small muted">Gemini answers each check yes / no / not found / n/a with a claim ID and a quote. Code verifies every quote word for word and computes every score. A quote that is not verbatim is turned into “not found”.</p>
            {rubric.criteria.map((c) => {
              const cs = scores?.criteria.find((x) => x.id === c.id) as CriterionScore | undefined;
              const rows = checks.filter((k) => k.criterion_id === c.id);
              const ov = overridesByCrit.get(c.id);
              return (
                <details className="crit" key={c.id} open={rows.some((r) => r.answer === "no")}>
                  <summary>
                    <span className="name">{c.id}. {c.key.replace(/_/g, " ")} <span className="xs muted">({c.group})</span></span>
                    <span className="xs muted">{cs?.confidence ? `${cs.confidence} confidence` : ""}</span>
                    {cs?.status === "defer_to_call" ? <span className="pill st-info"><span className="ico" aria-hidden>☎</span>Defer to call</span> : <span className="crit-score">{cs?.score ?? "—"}<span className="xs muted">/10</span></span>}
                    {ov ? <span className="pill st-neutral" title={ov.reason}>Human: {ov.human_score}</span> : <span />}
                  </summary>
                  <div className="table-wrap" style={{ marginTop: 10 }}>
                    <table className="data">
                      <thead><tr><th>Check</th><th className="num">Pts</th><th>Answer</th><th>Evidence</th></tr></thead>
                      <tbody>
                        {rows.map((k) => {
                          const claim = k.claim_id ? claimById.get(k.claim_id) : undefined;
                          return (
                            <tr key={k.check_id}>
                              <td style={{ minWidth: 220 }}><strong>{k.check_id}</strong> {k.question}</td>
                              <td className="num">{k.points}</td>
                              <td><AnswerPill answer={k.answer} /></td>
                              <td className="small" style={{ minWidth: 260 }}>
                                {k.quote && <div className={`quote ${k.downgraded && k.answer === "not_found" ? "quote-bad" : ""}`}>“{k.quote}”</div>}
                                {k.claim_id && <div className="xs muted"><code>{k.claim_id}</code> · {claim ? `${claim.source_type}: ${claim.source_ref.slice(0, 80)}` : "unknown claim"}</div>}
                                {k.downgraded && <div className="xs" style={{ color: "var(--status-info-fg)" }}>{k.downgraded}</div>}
                                {!k.quote && !k.downgraded && k.answer === "not_found" && <div className="xs muted">No evidence in the application or web claims.</div>}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {c.note && <p className="xs muted">Rubric note: {c.note}</p>}
                  <OverrideForm id={app.id} criterionId={c.id} current={cs?.score ?? null} />
                </details>
              );
            })}
          </section>

          {/* ---------- missing ---------- */}
          <section className="card">
            <h2>Missing evidence <span className="small muted">({scores?.missing.length ?? 0} checks not found, 0 points each)</span></h2>
            {scores?.missing.length ? (
              <ul className="small" style={{ columns: 2, columnGap: 32, margin: 0, paddingLeft: 18 }}>
                {scores.missing.map((m) => <li key={m.check_id}><strong>{m.check_id}</strong> ({m.points}) {m.question}</li>)}
              </ul>
            ) : <p className="muted small">Nothing missing.</p>}
          </section>

          {/* ---------- narrative ---------- */}
          <div className="grid-2">
            <section className="card">
              <h2>Case for</h2>
              <p className="small">{b.case_for || <span className="muted">—</span>}</p>
              <h2 style={{ marginTop: 20 }}>Case against</h2>
              <p className="small">{b.case_against || <span className="muted">—</span>}</p>
            </section>
            <section className="card">
              <h2>Questions for the call</h2>
              {b.questions_for_the_call?.length ? <ol className="small" style={{ paddingLeft: 18, margin: 0 }}>{b.questions_for_the_call.map((q: string, i: number) => <li key={i}>{q}</li>)}</ol> : <p className="muted small">None.</p>}
              <h3 style={{ marginTop: 20, marginBottom: 6 }}>Thesis drift note</h3>
              <p className="small">{b.thesis_drift_note ?? <span className="muted">None: written thesis and past decisions agree here.</span>}</p>
            </section>
          </div>

          <div className="grid-2">
            <section className="card">
              <h2>Similar past deals</h2>
              <p className="xs muted">Sent to the model: {(b.memos_sent ?? []).map((m: { memo: string; section: string }) => `${m.memo} / ${m.section}`).join("; ") || "none"}. Never the memo of the same company. These never change a check answer.</p>
              {b.similar_past_deals?.length ? (
                <ul className="small" style={{ paddingLeft: 18 }}>{b.similar_past_deals.map((s: { memo: string; section: string; how_it_differs_or_matches: string }, i: number) => <li key={i}><strong>{s.memo}</strong> ({s.section}): {s.how_it_differs_or_matches}</li>)}</ul>
              ) : <p className="muted small">None cited.</p>}
            </section>
            <section className="card">
              <h2>Corrections applied</h2>
              <p className="xs muted">Relevant corrections sent: {(b.corrections_sent ?? []).join(", ") || "none"}. Corrections never change a check answer.</p>
              {b.corrections_applied?.length ? (
                <ul className="small" style={{ paddingLeft: 18 }}>{b.corrections_applied.map((s: { correction_id: string; how_used: string }, i: number) => <li key={i}><strong>{s.correction_id}</strong>: {s.how_used}</li>)}</ul>
              ) : <p className="muted small">None used.</p>}
            </section>
          </div>

          {/* ---------- claims ---------- */}
          <section className="card">
            <details>
              <summary style={{ cursor: "pointer" }}><h2 style={{ display: "inline" }}>Claims ({claims.length})</h2> <span className="small muted">every fact the system could use, with its source</span></summary>
              <div className="table-wrap" style={{ marginTop: 12 }}>
                <table className="data">
                  <thead><tr><th>ID</th><th>Claim</th><th>Source</th><th>Usable?</th></tr></thead>
                  <tbody>
                    {claims.map((c) => (
                      <tr key={c.id}>
                        <td><code>{c.id}</code></td>
                        <td className="small">{c.text}</td>
                        <td className="xs" style={{ maxWidth: 260, wordBreak: "break-all" }}>{c.source_type}: {c.source_type === "web" ? <a href={c.source_ref} target="_blank" rel="noreferrer">{c.source_ref.slice(0, 70)}</a> : c.source_ref}{c.source_date ? ` · ${c.source_date}` : ""}</td>
                        <td>{c.excluded ? <span className="pill st-flag" title={c.excluded}><span className="ico" aria-hidden>✕</span>Excluded</span> : <span className="pill st-clear"><span className="ico" aria-hidden>✓</span>Yes</span>}{c.excluded && <div className="xs muted">{c.excluded}</div>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </section>

          {/* ---------- facts ---------- */}
          <section className="card">
            <details>
              <summary style={{ cursor: "pointer" }}><h2 style={{ display: "inline" }}>Facts</h2> <span className="small muted">form vs deck, as extracted (null = not stated)</span></summary>
              <div className="table-wrap" style={{ marginTop: 12 }}>
                <table className="data">
                  <thead><tr><th>Fact</th><th>Used</th><th>Form</th><th>Deck</th></tr></thead>
                  <tbody>
                    {rubric.facts_keys.map((k) => {
                      const f = run.facts?.[k];
                      const ff = b.form_facts?.[k];
                      const df = b.deck_facts?.[k];
                      const show = (v: { value: unknown; claim_id: string | null } | undefined) => (v && v.value !== null && v.value !== undefined ? <>{String(v.value)} {v.claim_id && <code className="xs muted">{v.claim_id}</code>}</> : <span className="muted">null</span>);
                      return <tr key={k}><td className="small"><code>{k}</code></td><td className="small">{show(f)}</td><td className="small">{show(ff)}</td><td className="small">{show(df)}</td></tr>;
                    })}
                  </tbody>
                </table>
              </div>
            </details>
          </section>

          {/* ---------- run + trace ---------- */}
          <section className="card">
            <details>
              <summary style={{ cursor: "pointer" }}><h2 style={{ display: "inline" }}>Run and trace</h2> <span className="small muted">{run.id} · model {run.model} · ₹{d.cost.inr.toFixed(2)} across {d.cost.calls} model calls{run.reused_from ? ` · reused from ${run.reused_from}` : ""}</span></summary>
              <div className="table-wrap" style={{ marginTop: 12 }}>
                <table className="data">
                  <thead><tr><th>Step</th><th>Kind</th><th>Status</th><th className="num">ms</th><th>Output</th></tr></thead>
                  <tbody>
                    {d.trace.map((t, i) => (
                      <tr key={i}><td className="small">{t.name}</td><td className="xs muted">{t.kind}</td><td>{t.status === "ok" ? <span className="pill st-clear">ok</span> : <span className="pill st-flag">{t.status}</span>}</td><td className="num xs">{new Date(t.ended_at).getTime() - new Date(t.started_at).getTime()}</td><td className="xs mono" style={{ maxWidth: 520, wordBreak: "break-word" }}>{JSON.stringify(t.kind === "generation" ? { cost_inr: t.metadata?.cost_inr, usage: t.metadata?.usage, attempt: t.metadata?.attempt } : t.output).slice(0, 300)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <h3 style={{ margin: "16px 0 8px" }}>All runs</h3>
              <ul className="small">{d.runs.map((r) => <li key={r.id}><code>{r.id}</code> {r.status} · prompt {r.prompt_version} · rubric {r.rubric_version} {r.reused_from ? `· cache of ${r.reused_from}` : ""} {r.error ? `· ${r.error}` : ""}</li>)}</ul>
            </details>
          </section>
        </>
      )}
    </main>
  );
}
