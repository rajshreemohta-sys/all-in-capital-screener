/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Backtest.
 *  (a) the 40 Loop 1 rows: take_call = Go, pass_for_now = No-go, hold reported separately.
 *  (b) the 12 deal memos with the "Why we invested / passed" section removed before scoring.
 * Uses the same pipeline and the same Neon DB as the live app (no web research: these are
 * historical records). Writes reports/backtest.md.
 *
 * Run: npx tsx --env-file=.env.local scripts/backtest.ts [--create] [--score] [--report]
 */
import fs from "fs";
import path from "path";
import { sql } from "../src/lib/db";
import { createApplication } from "../src/lib/applications";
import { processApplication } from "../src/lib/pipeline";
import { getRubric } from "../src/lib/rubric";

const ROOT = path.resolve(__dirname, "..");
const args = process.argv.slice(2);
const all = !args.length;

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cur = "", inQ = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQ) { if (ch === '"' && s[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') inQ = false; else cur += ch; }
    else if (ch === '"') inQ = true;
    else if (ch === ",") { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && s[i + 1] === "\n") i++; row.push(cur); cur = ""; if (row.length > 1) rows.push(row); row = []; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const [head, ...rest] = rows;
  return rest.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

const PORTFOLIO_ALIAS: Record<string, string> = { "The ePlane Company": "ePlane" };

async function create() {
  const existing = await sql`SELECT count(*)::int n FROM backtest_results`;
  if (existing[0].n > 0) { console.log("backtest apps already created"); return; }
  const loop1 = parseCsv(fs.readFileSync(path.join(ROOT, "seed_data/fund/AIC_B6_Loop1_Screening_Export.csv"), "utf8"));
  for (const r of loop1) {
    // The export is all we have: a short summary. Turned into a minimal form, nothing added.
    const form = [
      `Company name ${r.startup}`,
      `Location ${r.city}`,
      `Sector (as selected) ${r.sector}`,
      `Stage (as selected) ${r.stage}`,
      `Founder type ${r.founder_type}`,
      `Application summary ${r.application_summary}`,
    ].join("\n");
    const { id } = await createApplication({ company: r.startup, formText: form, origin: "backtest_loop1", skipWeb: true });
    await sql`UPDATE applications SET received_at = ${`${r.date}T10:00:00+05:30`} WHERE id = ${id}`;
    await sql`INSERT INTO backtest_results (kind, ref, application_id, expected, human_reason) VALUES ('loop1', ${r.row_id}, ${id}, ${r.riya_final_call}, ${JSON.stringify({ riya_reason: r.riya_reason, old_system_call: r.system_call, old_system_score: r.system_score })})`;
  }
  const memos = await sql`SELECT m.*, json_agg(json_build_object('section', s.section, 'body', s.body)) secs FROM memos m JOIN memo_sections s ON s.memo_id = m.id GROUP BY m.id ORDER BY m.id`;
  for (const m of memos) {
    const keep = (m.secs as { section: string; body: string }[]).filter((s) => !/^Why we/i.test(s.section)); // decision section removed
    const form = [`Company name ${m.company}`, `Sector ${m.sector}`, `Stage ${m.stage}`, `Source ${m.source}`, ...keep.map((s) => `${s.section}. ${s.body}`)].join("\n");
    const { id } = await createApplication({ company: m.company, formText: form, origin: "backtest_memo", skipWeb: true, excludePortfolio: PORTFOLIO_ALIAS[m.company] ?? m.company });
    await sql`INSERT INTO backtest_results (kind, ref, application_id, expected, human_reason) VALUES ('memo', ${`Memo ${m.id}`}, ${id}, ${m.decision === "INVESTED" ? "Go" : "No-go"}, ${JSON.stringify({ decision: m.decision })})`;
  }
  console.log(`created ${loop1.length} Loop 1 + ${memos.length} memo applications`);
}

async function score() {
  const ids = (await sql`SELECT b.application_id FROM backtest_results b JOIN applications a ON a.id = b.application_id WHERE a.status <> 'scored' ORDER BY b.id`).map((r) => r.application_id as string);
  console.log(`scoring ${ids.length}`);
  let i = 0;
  const worker = async () => {
    while (i < ids.length) {
      const id = ids[i++];
      await sql`UPDATE applications SET status = 'processing', locked_at = now() WHERE id = ${id}`;
      const r = await processApplication(id);
      console.log(`  ${id} ${r.status} ${r.reason ?? ""}`);
    }
  };
  await Promise.all(Array.from({ length: 5 }, worker));
}

const toGo = (c: string | null) => (c === "take_call" ? "Go" : c === "pass_for_now" ? "No-go" : c === "hold" ? "Hold" : "—");

async function report() {
  const rubric = await getRubric();
  const cfg = rubric.config;
  const rows = await sql`SELECT b.*, a.company, a.status, r.scores, r.outcome, r.gates, r.gemini_b FROM backtest_results b JOIN applications a ON a.id = b.application_id LEFT JOIN runs r ON r.id = a.latest_run_id ORDER BY b.id`;
  // Score-only view: the take_call rule without gates (thresholds still from rubric config).
  const scoreOnly = (s: any) => {
    if (!s) return "—";
    const low = (s.criteria ?? []).some((c: any) => c.status === "scored" && c.score !== null && c.score < cfg.take_call_criterion_floor);
    return s.founder !== null && s.business !== null && s.founder >= cfg.take_call_group_min && s.business >= cfg.take_call_group_min && !low ? "Go" : "No-go";
  };
  const section = (kind: string) => {
    const rs = rows.filter((r) => r.kind === kind);
    const strict = rs.map((r) => ({ r, sys: toGo(r.outcome?.suggested_call ?? null), so: scoreOnly(r.scores) }));
    const decided = strict.filter((x) => x.sys === "Go" || x.sys === "No-go");
    const agree = decided.filter((x) => x.sys === x.r.expected);
    const holds = strict.filter((x) => x.sys === "Hold");
    const soAgree = strict.filter((x) => x.so === x.r.expected);
    const flagsOf = (r: any) => (r.gates ?? []).filter((g: any) => g.status === "flag").map((g: any) => g.key).join(", ");
    return { rs, strict, decided, agree, holds, soAgree, flagsOf };
  };
  const L = section("loop1");
  const M = section("memo");
  const oldAgree = L.rs.filter((r) => JSON.parse(r.human_reason).old_system_call === r.expected).length;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "n/a");
  const fmt = (n: any) => (n === null || n === undefined ? "—" : Number(n).toFixed(1));
  const holdFlagCounts = (S: typeof L) => {
    const m: Record<string, number> = {};
    for (const x of S.holds) for (const k of S.flagsOf(x.r).split(", ").filter(Boolean)) m[k] = (m[k] ?? 0) + 1;
    return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} (${n})`).join(", ");
  };

  const out: string[] = [];
  out.push(`# Backtest`, ``, `Generated ${new Date().toISOString()} · rubric ${rubric.version} · prompt v2 · model ${process.env.GEMINI_MODEL}. No web research (historical records). Corrections from the same company are never sent; the memo of the same company is never sent; for memo companies now in the portfolio, that company is removed from the portfolio list before the conflict check.`, ``);
  out.push(`## Summary`, ``);
  out.push(`| Set | Rows | Strict rubric: Go/No-go decided | Agreement on decided | Hold (reported separately) | Score-only view agreement (all rows) |`);
  out.push(`|---|---|---|---|---|---|`);
  out.push(`| (a) Loop 1 export | ${L.rs.length} | ${L.decided.length} | ${L.agree.length}/${L.decided.length} = **${pct(L.agree.length, L.decided.length)}** | ${L.holds.length} | ${L.soAgree.length}/${L.rs.length} = **${pct(L.soAgree.length, L.rs.length)}** |`);
  out.push(`| (b) 12 deal memos, decision removed | ${M.rs.length} | ${M.decided.length} | ${M.agree.length}/${M.decided.length} = **${pct(M.agree.length, M.decided.length)}** | ${M.holds.length} | ${M.soAgree.length}/${M.rs.length} = **${pct(M.soAgree.length, M.rs.length)}** |`);
  out.push(``, `Reference: the old Loop 1 system agreed with Riya's final call on ${oldAgree}/40 = ${pct(oldAgree, 40)} rows (it was overturned 12 times).`, ``);
  out.push(`**How to read this.** "Strict rubric" is exactly what the dashboard suggests: any flagged gate means Hold. "Score-only view" applies the take_call rule (both group scores ≥ ${cfg.take_call_group_min}, no criterion < ${cfg.take_call_criterion_floor}) and ignores gates, to show whether the *scores* point the same way as the humans. Hold is not counted as agreement or disagreement.`, ``);
  out.push(`Most common gates behind a Hold: Loop 1 — ${holdFlagCounts(L) || "none"}; memos — ${holdFlagCounts(M) || "none"}.`, ``);

  for (const [title, S] of [["(a) Loop 1 rows", L], ["(b) Deal memos (Why we invested / passed removed)", M]] as const) {
    out.push(`## ${title}`, ``);
    out.push(`| Row | Company | Human | System (strict) | Score-only | Founder | Business | Flagged gates | Human's reason |`);
    out.push(`|---|---|---|---|---|---|---|---|---|`);
    for (const x of S.strict) {
      const hr = JSON.parse(x.r.human_reason);
      out.push(`| ${x.r.ref} | ${x.r.company} | ${x.r.expected} | ${x.sys} | ${x.so} | ${fmt(x.r.scores?.founder)} | ${fmt(x.r.scores?.business)} | ${S.flagsOf(x.r) || "—"} | ${(hr.riya_reason || (hr.decision ?? "")).replace(/\|/g, "/")} |`);
    }
    out.push(``, `### Disagreements (strict rubric, Go/No-go only)`, ``);
    const dis = S.decided.filter((x) => x.sys !== x.r.expected);
    if (!dis.length) out.push(`None.`, ``);
    for (const x of dis) {
      const hr = JSON.parse(x.r.human_reason);
      out.push(`- **${x.r.ref} ${x.r.company}**: humans said **${x.r.expected}**, system suggested **${x.sys}**. Human's reason: ${hr.riya_reason || `memo decision ${hr.decision}`}. System's reasons: ${(x.r.outcome?.reasons ?? []).join("; ")}.`);
    }
    out.push(``, `### Disagreements (score-only view)`, ``);
    const dso = S.strict.filter((x) => x.so !== x.r.expected);
    if (!dso.length) out.push(`None.`, ``);
    for (const x of dso) {
      const hr = JSON.parse(x.r.human_reason);
      const weak = (x.r.scores?.criteria ?? []).filter((c: any) => c.status === "scored").sort((a: any, b: any) => a.score - b.score).slice(0, 3).map((c: any) => `${c.key} ${c.score}`).join(", ");
      out.push(`- **${x.r.ref} ${x.r.company}**: humans **${x.r.expected}**, scores say **${x.so}** (founder ${fmt(x.r.scores?.founder)}, business ${fmt(x.r.scores?.business)}; weakest: ${weak}). Human's reason: ${hr.riya_reason || `memo decision ${hr.decision}`}.`);
    }
    out.push(``);
  }
  out.push(`## Who was wrong?`, ``, `See the "Who was wrong" discussion in the README; the per-row judgement is written by hand from the reasons above, not generated.`, ``);
  fs.mkdirSync(path.join(ROOT, "reports"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "reports/backtest.md"), out.join("\n"));
  console.log(out.slice(0, 16).join("\n"));
}

(async () => {
  if (all || args.includes("--create")) await create();
  if (all || args.includes("--score")) await score();
  if (all || args.includes("--report")) await report();
})();
