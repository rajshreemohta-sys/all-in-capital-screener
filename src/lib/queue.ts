import { sql } from "./db";
import { isPaused } from "./gemini";
import { processApplication } from "./pipeline";

export const BATCH_SIZE = 5;

/** Put rows stuck in "processing" (function timed out) back in the queue. Nothing is ever lost. */
export async function reclaimStuck() {
  return sql`UPDATE applications SET status = 'queued', status_reason = 'Re-queued: previous run did not finish', locked_at = NULL, updated_at = now()
    WHERE status = 'processing' AND locked_at < now() - interval '6 minutes' RETURNING id`;
}

/** Atomically claim up to `n` pending / due queued applications. */
export async function claimBatch(n = BATCH_SIZE): Promise<string[]> {
  const rows = await sql`UPDATE applications SET status = 'processing', locked_at = now(), updated_at = now()
    WHERE id IN (
      SELECT id FROM applications
      WHERE status IN ('pending','queued') AND (next_attempt_at IS NULL OR next_attempt_at <= now())
      ORDER BY received_at, id
      LIMIT ${n}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id`;
  return rows.map((r) => r.id);
}

export async function runQueueTick(n = BATCH_SIZE) {
  const reclaimed = await reclaimStuck();
  const pause = await isPaused();
  if (pause.paused) {
    await sql`UPDATE applications SET status = 'queued', status_reason = ${`Paused: daily limit INR ${pause.limit} reached (spent INR ${pause.spent.toFixed(2)})`}, updated_at = now() WHERE status = 'pending'`;
    return { paused: true, spent: pause.spent, limit: pause.limit, processed: [], reclaimed: reclaimed.length };
  }
  const ids = await claimBatch(n);
  const results = await Promise.allSettled(ids.map((id) => processApplication(id)));
  const processed = results.map((r, i) => ({ id: ids[i], ...(r.status === "fulfilled" ? r.value : { status: "error", reason: String(r.reason) }) }));
  // A rejected promise should never happen (processApplication catches), but never leave a row in processing.
  for (const p of processed) if (p.status === "error") await sql`UPDATE applications SET status = 'queued', status_reason = ${p.reason ?? "unexpected error"}, locked_at = NULL WHERE id = ${p.id}`;
  return { paused: false, processed, reclaimed: reclaimed.length };
}

export async function queueCounts() {
  const rows = await sql`SELECT status, count(*)::int AS n FROM applications GROUP BY status`;
  return Object.fromEntries(rows.map((r) => [r.status, r.n])) as Record<string, number>;
}
