/* eslint-disable @typescript-eslint/no-explicit-any */
import { processApplication } from "../src/lib/pipeline";
import { sql } from "../src/lib/db";
(async () => {
  const id = process.argv[2];
  await sql`UPDATE applications SET status='processing', locked_at=now() WHERE id=${id}`;
  const t = Date.now();
  const r = await processApplication(id);
  console.log(JSON.stringify(r), `${Math.round((Date.now() - t) / 1000)}s`);
  const run = (await sql`SELECT * FROM runs WHERE id=${r.runId}`)[0];
  if (!run) return;
  console.log("GATES", run.gates?.map((g: any) => `${g.id}.${g.key}=${g.status}: ${g.reason}`).join("\n"));
  console.log("SCORES", JSON.stringify({ f: run.scores?.founder, b: run.scores?.business, o: run.scores?.overall, crit: run.scores?.criteria?.map((c: any) => `${c.id}:${c.score ?? c.status}`) }));
  console.log("OUTCOME", JSON.stringify(run.outcome));
  console.log("CHECKS", run.checks?.map((c: any) => `${c.check_id}=${c.answer}${c.downgraded ? ` (${c.downgraded})` : ""}`).join(", "));
  console.log("CLAIMS", run.claims?.length, run.claims?.filter((c: any) => c.source_type === "web").map((c: any) => `${c.id} ${c.text.slice(0, 80)} ${c.source_ref} ${c.excluded ?? ""}`));
  const cost = await sql`SELECT call, attempt, status, input_tokens, output_tokens, cost_inr, latency_ms, error FROM model_calls WHERE run_id=${r.runId} ORDER BY id`;
  console.table(cost);
})();
