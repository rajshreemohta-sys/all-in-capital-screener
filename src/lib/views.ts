import { sql } from "./db";

export async function inboxRows() {
  return sql`
    SELECT a.id, a.company, a.founder_id, a.origin, a.status, a.status_reason, a.received_at, a.updated_at,
           r.scores->>'founder' AS founder, r.scores->>'business' AS business, r.scores->>'overall' AS overall,
           r.outcome->>'suggested_call' AS suggested, r.gates AS gates, r.prompt_version, r.rubric_version, r.reused_from,
           d.outcome AS decided, d.created_at AS decided_at
    FROM applications a
    LEFT JOIN runs r ON r.id = a.latest_run_id
    LEFT JOIN LATERAL (SELECT outcome, created_at FROM decisions WHERE application_id = a.id ORDER BY created_at DESC LIMIT 1) d ON true
    ORDER BY a.received_at DESC, a.id DESC`;
}

export async function appDetail(id: string) {
  const app = (await sql`SELECT * FROM applications WHERE id = ${id}`)[0];
  if (!app) return null;
  const run = app.latest_run_id ? (await sql`SELECT * FROM runs WHERE id = ${app.latest_run_id}`)[0] : null;
  const runs = await sql`SELECT id, status, prompt_version, rubric_version, reused_from, error, started_at, finished_at, trace_id FROM runs WHERE application_id = ${id} ORDER BY started_at DESC`;
  const decisions = await sql`SELECT * FROM decisions WHERE application_id = ${id} ORDER BY created_at DESC`;
  const overrides = await sql`SELECT * FROM criterion_overrides WHERE application_id = ${id} ORDER BY created_at DESC`;
  const emails = await sql`SELECT * FROM emails WHERE application_id = ${id} ORDER BY id DESC`;
  const replies = await sql`SELECT * FROM replies WHERE application_id = ${id} ORDER BY id DESC`;
  const founders = await sql`SELECT id, name, role FROM founders WHERE application_id = ${id} ORDER BY id`; // contact columns deliberately not selected
  const cost = (await sql`SELECT COALESCE(SUM(cost_inr),0)::float AS inr, count(*)::int AS calls FROM model_calls WHERE application_id = ${id}`)[0];
  const trace = run?.trace_id ? await sql`SELECT name, kind, status, output, metadata, started_at, ended_at FROM trace_events WHERE trace_id = ${run.trace_id} ORDER BY id` : [];
  const booked = await sql`SELECT * FROM riya_slots WHERE booked_application_id = ${id} ORDER BY starts_at`;
  return { app, run, runs, decisions, overrides, emails, replies, founders, cost, trace, booked };
}
