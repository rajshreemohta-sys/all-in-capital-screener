import { sql } from "./db";

const STOP = new Set("the a an and or of to in for on with by at from is are was were be been it its this that these those as we our they their he she his her not no but if then than so into about over under per more most very can will would should could has have had do does did just also only".split(" "));

function bag(s: string) {
  const m = new Map<string, number>();
  for (const w of s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/)) {
    if (w.length < 3 || STOP.has(w)) continue;
    const t = w.replace(/(ing|ies|es|s)$/, "");
    m.set(t, (m.get(t) ?? 0) + 1);
  }
  return m;
}

function overlap(a: Map<string, number>, b: Map<string, number>) {
  let s = 0;
  for (const [t] of a) if (b.has(t)) s += 1;
  return s / Math.sqrt(Math.max(1, a.size) * Math.max(1, b.size));
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

function sectorKey(s: string | null | undefined) {
  const x = (s ?? "").toLowerCase();
  if (x.includes("fin")) return "fintech";
  if (x.includes("deep")) return "deeptech";
  if (x.includes("brand")) return "consumer_brands";
  if (x.includes("consumer")) return "consumer_tech";
  if (x.includes("commerce")) return "commerce";
  return x;
}

export interface MemoSection {
  memo: string;
  memo_id: number;
  section: string;
  body: string;
  decision: string;
}

/** Top 3 memo sections relevant to this application, never from the memo of the same company. */
export async function topMemoSections(appText: string, company: string, sector: string | null, excludeMemoIds: number[] = []): Promise<MemoSection[]> {
  const rows = await sql`SELECT m.id, m.company, m.sector, m.decision, s.section, s.body FROM memo_sections s JOIN memos m ON m.id = s.memo_id`;
  const a = bag(appText);
  const sk = sectorKey(sector);
  const scored = rows
    .filter((r) => norm(r.company) !== norm(company) && !norm(company).includes(norm(r.company)) && !norm(r.company).includes(norm(company)) && !excludeMemoIds.includes(r.id))
    .map((r) => ({
      r,
      score: overlap(a, bag(r.body)) + (sectorKey(r.sector) === sk ? 0.15 : 0) + (/why we/i.test(r.section) ? 0.05 : 0),
    }))
    .sort((x, y) => y.score - x.score || x.r.id - y.r.id);
  const out: MemoSection[] = [];
  const perMemo = new Map<number, number>();
  for (const { r } of scored) {
    if ((perMemo.get(r.id) ?? 0) >= 2) continue;
    perMemo.set(r.id, (perMemo.get(r.id) ?? 0) + 1);
    out.push({ memo: `Memo ${r.id}: ${r.company}`, memo_id: r.id, section: r.section, body: r.body, decision: r.decision });
    if (out.length === 3) break;
  }
  return out;
}

export interface CorrectionRow {
  id: string;
  created_at: string;
  company: string | null;
  sector: string | null;
  system_value: string | null;
  human_value: string | null;
  reason: string;
  summary: string | null;
}

/** Relevant past corrections (sector match + text overlap), excluding the same company. */
export async function relevantCorrections(appText: string, company: string, sector: string | null, limit = 5): Promise<CorrectionRow[]> {
  const rows = (await sql`SELECT id, created_at, company, sector, system_value, human_value, reason, summary FROM corrections ORDER BY created_at DESC`) as CorrectionRow[];
  const a = bag(appText);
  const sk = sectorKey(sector);
  return rows
    .filter((r) => norm(r.company) !== norm(company))
    .map((r) => ({ r, score: overlap(a, bag(`${r.reason} ${r.summary ?? ""}`)) + (sectorKey(r.sector) === sk ? 0.2 : 0) }))
    .sort((x, y) => y.score - x.score || String(y.r.created_at).localeCompare(String(x.r.created_at)))
    .slice(0, limit)
    .map((x) => x.r);
}

export function formatCorrections(rows: CorrectionRow[]) {
  if (!rows.length) return "(none)";
  return rows
    .map((r) => `${r.id} | ${new Date(r.created_at).toISOString().slice(0, 10)} | ${r.company ?? "-"} (${r.sector ?? "-"}) | system: ${r.system_value ?? "-"} -> human: ${r.human_value ?? "-"} | reason: ${r.reason}${r.summary ? ` | case: ${r.summary}` : ""}`)
    .join("\n");
}

export function formatMemos(rows: MemoSection[]) {
  if (!rows.length) return "(none)";
  return rows.map((m) => `[${m.memo} | ${m.decision} | section: ${m.section}]\n${m.body}`).join("\n\n");
}
