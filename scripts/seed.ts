/**
 * Seed Neon: schema, rubric v1 (verbatim), prompt v2 (verbatim), 18 portfolio companies,
 * 12 deal memos split into sections, 12 Loop 1 overturned rows as corrections, Riya's slots,
 * and the 10 sample applications (deck + form PDFs -> text).
 *
 * Run: npx tsx --env-file=.env.local scripts/seed.ts [--reset]
 */
import fs from "fs";
import path from "path";
import { neon } from "@neondatabase/serverless";
import { extractText, getDocumentProxy } from "unpdf";

const ROOT = path.resolve(__dirname, "..");
const SEED = path.join(ROOT, "seed_data");
const db = neon(process.env.DATABASE_URL!);
const q = (text: string, params: unknown[] = []) => db.query(text, params) as Promise<Record<string, unknown>[]>;

async function pdfText(file: string) {
  const pdf = await getDocumentProxy(new Uint8Array(fs.readFileSync(file)));
  const { text } = await extractText(pdf, { mergePages: false });
  return (text as string[]).map((t, i) => `--- page ${i + 1} ---\n${t}`).join("\n");
}

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cur = "", inQ = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQ) {
      if (ch === '"' && s[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cur += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cur); cur = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const [head, ...rest] = rows;
  return rest.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

async function main() {
  const reset = process.argv.includes("--reset");
  if (reset) {
    for (const t of ["backtest_results", "trace_events", "model_calls", "replies", "emails", "criterion_overrides", "decisions", "runs", "founders", "applications", "corrections", "memo_sections", "memos", "portfolio", "portfolio_live", "rubric_checks", "rubric_criteria", "rubric_gates", "rubric_config", "rubric_versions", "prompt_versions", "riya_slots", "app_state"]) {
      await q(`DROP TABLE IF EXISTS ${t} CASCADE`);
    }
    await q("DROP SEQUENCE IF EXISTS app_seq");
    await q("DROP SEQUENCE IF EXISTS correction_seq");
  }
  const schema = fs.readFileSync(path.join(ROOT, "db/schema.sql"), "utf8");
  for (const stmt of schema.split(/;\s*\n/).map((s) => s.replace(/--[^\n]*/g, "").trim()).filter(Boolean)) await q(stmt);
  console.log("schema ok");

  // ---- Rubric v1, exactly as written.
  const rubricText = fs.readFileSync(path.join(SEED, "rubric_v1.json"), "utf8");
  const rubric = JSON.parse(rubricText);
  await q(`INSERT INTO rubric_versions (version, raw_json, raw_text, note) VALUES ($1,$2,$3,$4) ON CONFLICT (version) DO NOTHING`, [rubric.version, rubricText, rubricText, rubric.note]);
  const existing = await q(`SELECT raw_text FROM rubric_versions WHERE version = $1`, [rubric.version]);
  if (existing[0].raw_text !== rubricText) throw new Error("Rubric v1 in Neon differs from the file. The rubric is locked: create v2 instead.");
  for (const [k, v] of Object.entries(rubric.config)) await q(`INSERT INTO rubric_config VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [rubric.version, k, JSON.stringify(v)]);
  for (const g of rubric.gates) await q(`INSERT INTO rubric_gates VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`, [rubric.version, g.id, g.key, g.method, g.test, JSON.stringify(g.statuses)]);
  let sort = 0;
  for (const c of rubric.criteria) {
    await q(`INSERT INTO rubric_criteria VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`, [rubric.version, c.id, c.key, c.group, c.only_if ?? null, c.if_not_present ?? null, c.note ?? null]);
    for (const k of c.checks) await q(`INSERT INTO rubric_checks VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`, [rubric.version, k.id, c.id, k.question, k.points, k.applies_to ?? null, sort++]);
  }
  await q(`INSERT INTO app_state (key, value) VALUES ('rubric_version', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(rubric.version)]);
  console.log(`rubric ${rubric.version}: ${rubric.gates.length} gates, ${rubric.criteria.length} criteria, ${sort} checks`);

  // ---- Prompts v2, exactly as written.
  const promptText = fs.readFileSync(path.join(SEED, "scoring_prompt_v2.txt"), "utf8");
  const pv = promptText.match(/\((v\d+)\)/)![1];
  await q(`INSERT INTO prompt_versions (version, raw_text) VALUES ($1,$2) ON CONFLICT (version) DO NOTHING`, [pv, promptText]);
  await q(`INSERT INTO app_state (key, value) VALUES ('prompt_version', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(pv)]);
  console.log(`prompts ${pv}`);

  // ---- Portfolio (18, from https://www.allincapital.vc/portfolio).
  const portfolio = JSON.parse(fs.readFileSync(path.join(SEED, "fund/portfolio.json"), "utf8"));
  for (const p of portfolio) await q(`INSERT INTO portfolio (name, category, description, source_url) VALUES ($1,$2,$3,$4) ON CONFLICT (name) DO NOTHING`, [p.name, p.category, p.description, p.source_url]);
  console.log(`portfolio ${portfolio.length}`);
  const live = JSON.parse(fs.readFileSync(path.join(SEED, "fund/portfolio_live_page.json"), "utf8"));
  for (const c of live.companies) await q(`INSERT INTO portfolio_live (name, fund, category, source_url) VALUES ($1,$2,$3,$4) ON CONFLICT (name) DO NOTHING`, [c.name, c.fund, c.category || null, live.source_url]);
  console.log(`portfolio_live ${live.companies.length}`);

  // ---- Memos.
  const memoText = (await pdfText(path.join(SEED, "fund/MESA_T2_Case 03_Deal Memos.pdf"))).replace(/--- page \d+ ---\n/g, "");
  const parts = memoText.split(/\nMemo (\d+): /).slice(1);
  let memoCount = 0;
  for (let i = 0; i < parts.length; i += 2) {
    const id = parseInt(parts[i], 10);
    const body = parts[i + 1].replace(/\s+/g, " ").trim();
    const company = body.split(" Sector:")[0].trim();
    const header = body.match(/Sector: (.*?) \| Stage: (.*?) \| Source: (.*?) \| Decision: ?(INVESTED|PASSED)/);
    const sections: [string, string][] = [];
    const re = /(What it does\.|Founder assessment\.|Risks and open questions\.|Why we invested\.|Why we passed\.)/g;
    const marks = [...body.matchAll(re)];
    for (let j = 0; j < marks.length; j++) {
      const start = marks[j].index! + marks[j][0].length;
      const end = j + 1 < marks.length ? marks[j + 1].index! : body.length;
      sections.push([marks[j][0].replace(/\.$/, ""), body.slice(start, end).trim()]);
    }
    await q(`INSERT INTO memos (id, company, sector, stage, source, decision) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`, [id, company, header?.[1] ?? null, header?.[2] ?? null, header?.[3] ?? null, header?.[4] ?? "?"]);
    for (const [s, b] of sections) await q(`INSERT INTO memo_sections (memo_id, section, body) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [id, s, b]);
    memoCount++;
  }
  console.log(`memos ${memoCount}`);

  // ---- Corrections: the 12 overturned Loop 1 rows.
  const loop1 = parseCsv(fs.readFileSync(path.join(SEED, "fund/AIC_B6_Loop1_Screening_Export.csv"), "utf8"));
  const over = loop1.filter((r) => r.system_call !== r.riya_final_call);
  for (const r of over) {
    await q(`INSERT INTO corrections (id, created_at, source, company, sector, system_value, human_value, reason, summary) VALUES ($1,$2,'seed_loop1',$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`, [
      `COR-${r.row_id}`, `${r.date}T12:00:00+05:30`, r.startup, r.sector, `${r.system_call} (${r.system_score})`, r.riya_final_call, r.riya_reason, r.application_summary,
    ]);
  }
  console.log(`corrections ${over.length} (of ${loop1.length} Loop 1 rows)`);

  // ---- Riya's slots: Tuesday and Thursday afternoons, 30 minutes, next 8 weeks (IST).
  const now = new Date();
  let slots = 0;
  for (let d = 1; d <= 56; d++) {
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + d));
    const dow = day.getUTCDay();
    if (dow !== 2 && dow !== 4) continue;
    for (let m = 14 * 60; m < 17 * 60 + 30; m += 30) {
      const start = new Date(day.getTime() + (m - 330) * 60_000); // IST = UTC+5:30
      await q(`INSERT INTO riya_slots (starts_at, ends_at) VALUES ($1,$2) ON CONFLICT (starts_at) DO NOTHING`, [start.toISOString(), new Date(start.getTime() + 30 * 60_000).toISOString()]);
      slots++;
    }
  }
  console.log(`riya_slots ${slots}`);

  // ---- 10 sample applications.
  const have = await q(`SELECT count(*)::int AS n FROM applications WHERE origin = 'seed'`);
  if ((have[0].n as number) === 0) {
    const dir = path.join(SEED, "applications");
    const names = [...new Set(fs.readdirSync(dir).map((f) => f.split("_")[0]))].sort();
    for (const name of names) {
      const form = await pdfText(path.join(dir, `${name}_Form.pdf`));
      const deck = await pdfText(path.join(dir, `${name}_Deck.pdf`));
      const seq = (await q(`SELECT nextval('app_seq')::int AS n`))[0].n as number;
      const id = `APP-${String(seq).padStart(4, "0")}`;
      const fid = `FND-${String(seq).padStart(4, "0")}`;
      const { createHash } = await import("crypto");
      const hash = createHash("sha256").update([name, form, deck, ""].join("␞")).digest("hex");
      await q(`INSERT INTO applications (id, founder_id, company, origin, status, status_reason, deck_text, form_text, input_hash) VALUES ($1,$2,$3,'seed','pending','Waiting in queue',$4,$5,$6)`, [id, fid, name, deck, form, hash]);
      const founders = [...form.matchAll(/Founder(?: \d)?\s+(?:Name:\s*)?([A-Z][A-Za-z.]+(?: [A-Z][A-Za-z.]*){0,3}?)(?:,|\.|\n)/g)].map((m) => m[1].trim());
      let i = 0;
      for (const f of [...new Set(founders)]) {
        i++;
        const slug = f.toLowerCase().replace(/[^a-z]+/g, ".").replace(/^\.|\.$/g, "");
        // Dummy contact data, stored only here. Never sent to any model.
        await q(`INSERT INTO founders (id, founder_id, application_id, name, email, phone) VALUES ($1,$2,$3,$4,$5,$6)`, [`${fid}-${i}`, fid, id, f, `${slug}@${name.toLowerCase()}.example`, `+91 90000 ${String(10000 + seq * 10 + i).slice(-5)}`]);
      }
      console.log(`  ${id} ${name} (${founders.length} founders)`);
    }
  }
  console.log("seed done");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
