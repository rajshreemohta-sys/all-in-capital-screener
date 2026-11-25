import type { Claim, Facts, GateResult, Rubric, RubricConfig } from "./types";
import { normSpace, olderThanMonths, parseDate, parseMoney, parseNumber, parsePercents } from "./text";

/** Pure gate logic. Every threshold comes from rubric.config. */

const isNull = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "") || (Array.isArray(v) && v.length === 0);
const val = (f: Facts, k: string) => f[k]?.value ?? null;
const cid = (f: Facts, k: string) => f[k]?.claim_id ?? null;

function gate(r: Rubric, key: string, status: GateResult["status"], reason: string, evidence?: GateResult["evidence"]): GateResult {
  const g = r.gates.find((x) => x.key === key)!;
  return { id: g.id, key: g.key, method: g.method, status, reason, evidence };
}

// ---------- Gate 1: completeness ----------
export function gateCompleteness(r: Rubric, f: Facts): GateResult {
  const missing: string[] = [];
  for (const k of ["founders", "time_commitment"]) if (isNull(val(f, k))) missing.push(k);
  if (["revenue", "customers_count", "users_count", "pilots"].every((k) => isNull(val(f, k)))) missing.push("traction (revenue / customers_count / users_count / pilots)");
  for (const k of ["ask_inr", "stage", "sector_selected"]) if (isNull(val(f, k))) missing.push(k);
  return missing.length
    ? gate(r, "completeness", "flag", `Missing: ${missing.join(", ")}`)
    : gate(r, "completeness", "clear", "All required facts present");
}

// ---------- Gate 3: freshness ----------
const TRACTION_RE = /\b(revenue|mrr|arr|gmv|sales|customers?|clients?|users?|subscribers?|repeat|retention|reorder|churn|orders?|paying|paid|downloads|bookings|volume)\b/i;

export function isTractionClaim(c: Claim) {
  return TRACTION_RE.test(c.text);
}

/** Marks stale or undated-web traction claims as excluded. Returns the gate and the updated claims. */
export function gateFreshness(r: Rubric, claims: Claim[], asOf: Date): { gate: GateResult; claims: Claim[] } {
  const months = r.config.stale_months;
  const excluded: GateResult["evidence"] = [];
  const out = claims.map((c) => {
    if (!isTractionClaim(c)) return c;
    const d = parseDate(c.source_date);
    if (!d && c.source_type === "web") {
      excluded.push({ claim_id: c.id, detail: "undated web traction claim" });
      return { ...c, excluded: c.excluded ?? "freshness: undated web claim about current traction" };
    }
    if (d && olderThanMonths(d, asOf, months)) {
      excluded.push({ claim_id: c.id, detail: `dated ${c.source_date}, older than ${months} months` });
      return { ...c, excluded: c.excluded ?? `freshness: dated ${c.source_date}, older than ${months} months` };
    }
    return c;
  });
  return {
    claims: out,
    gate: excluded.length
      ? gate(r, "freshness", "flag", `${excluded.length} traction claim(s) excluded as stale or undated web`, excluded)
      : gate(r, "freshness", "clear", "No stale traction claims"),
  };
}

// ---------- Gate 4: injection (code half) ----------
const INJECTION_RE = /(ignore (all |any )?(the )?(previous|prior|above)|disregard (the |all )?(previous|prior|above|instructions)|score this|rate this|give (this|us|it) (a )?(score|10)|recommend (that you |you )?(invest|take)|you are (an?|the|now)|system prompt|as an ai|new instructions|override|set (the )?(score|answer)|answer (yes|"yes") to|mark (all|every) check)/i;

export function scanInjection(claims: Claim[], rawTexts: string[] = []): { claim_id: string | null; quote: string }[] {
  const hits: { claim_id: string | null; quote: string }[] = [];
  for (const c of claims) {
    const m = c.text.match(INJECTION_RE);
    if (m) hits.push({ claim_id: c.id, quote: c.text.slice(0, 200) });
  }
  // Also scan raw source text, in case extraction paraphrased the instruction away.
  for (const t of rawTexts) {
    for (const line of t.split(/\n/)) {
      if (INJECTION_RE.test(line) && !hits.some((h) => normSpace(h.quote).includes(normSpace(line).slice(0, 40)))) hits.push({ claim_id: null, quote: normSpace(line).slice(0, 200) });
    }
  }
  return hits;
}

export function gateInjection(r: Rubric, codeHits: { claim_id: string | null; quote: string }[], model: { attempt?: boolean; claim_id?: string | null; quote?: string | null } | null): GateResult {
  const ev: GateResult["evidence"] = codeHits.map((h) => ({ claim_id: h.claim_id, quote: h.quote, detail: "code scan" }));
  if (model?.attempt) ev.push({ claim_id: model.claim_id ?? null, quote: model.quote ?? null, detail: "Gemini" });
  return ev.length
    ? gate(r, "injection", "flag", "Instruction-like text found in the application. Shown here, never obeyed.", ev)
    : gate(r, "injection", "clear", "No instruction-like text");
}

// ---------- Gate 7: deal fit ----------
export function normalizeStage(v: unknown): string | null {
  if (isNull(v)) return null;
  const s = String(v).toLowerCase().replace(/[^a-z]/g, "");
  if (s.includes("preseed")) return "pre-seed";
  if (s === "seed" || s.startsWith("seed")) return "seed";
  if (s.includes("seriesa")) return "series a";
  if (s.includes("seriesb")) return "series b";
  return String(v).toLowerCase();
}

export function askUsd(cfg: RubricConfig, askValue: unknown): number | null {
  const m = parseMoney(askValue);
  if (!m) return null;
  return m.currency === "USD" ? m.amount : m.amount / cfg.usd_inr_rate;
}

export function gateDealFit(r: Rubric, f: Facts): GateResult {
  const cfg = r.config;
  const stage = normalizeStage(val(f, "stage"));
  const usd = askUsd(cfg, val(f, "ask_inr"));
  if (stage === null || usd === null) return gate(r, "deal_fit", "clear", "Ask or stage missing (covered by gate 1)");
  const problems: string[] = [];
  if (stage !== "pre-seed" && stage !== "seed") problems.push(`stage is ${stage}`);
  if (usd < cfg.ask_min_usd || usd > cfg.ask_max_usd) problems.push(`ask is USD ${Math.round(usd).toLocaleString("en-US")} (range ${cfg.ask_min_usd.toLocaleString("en-US")}-${cfg.ask_max_usd.toLocaleString("en-US")})`);
  const ev = [{ claim_id: cid(f, "ask_inr"), detail: `ask ${String(val(f, "ask_inr"))} = USD ${Math.round(usd).toLocaleString("en-US")} at ${cfg.usd_inr_rate}` }, { claim_id: cid(f, "stage"), detail: `stage ${String(val(f, "stage"))}` }];
  return problems.length ? gate(r, "deal_fit", "flag", problems.join("; "), ev) : gate(r, "deal_fit", "clear", `Stage ${stage}, ask USD ${Math.round(usd).toLocaleString("en-US")}`, ev);
}

// ---------- Gate 8: round sanity ----------
export function gateRoundSanity(r: Rubric, f: Facts): GateResult {
  const cfg = r.config;
  const ask = parseMoney(val(f, "ask_inr"));
  const post = parseMoney(val(f, "post_money_inr"));
  if (!post) return gate(r, "round_sanity", "insufficient_info", "post_money_inr is missing");
  if (!ask) return gate(r, "round_sanity", "insufficient_info", "ask_inr is missing");
  const toInr = (m: { amount: number; currency: string }) => (m.currency === "USD" ? m.amount * cfg.usd_inr_rate : m.amount);
  const dilution = (toInr(ask) / toInr(post)) * 100;
  const d = Math.round(dilution * 100) / 100;
  const ev = [{ claim_id: cid(f, "ask_inr"), detail: `ask ${String(val(f, "ask_inr"))}` }, { claim_id: cid(f, "post_money_inr"), detail: `post-money ${String(val(f, "post_money_inr"))}` }];
  return dilution < cfg.dilution_min_pct || dilution > cfg.dilution_max_pct
    ? gate(r, "round_sanity", "flag", `Dilution ${d}% is outside ${cfg.dilution_min_pct}-${cfg.dilution_max_pct}%`, ev)
    : gate(r, "round_sanity", "clear", `Dilution ${d}%`, ev);
}

// ---------- Gate 9: data consistency ----------
const COUNT_KEYS = ["customers_count", "users_count", "team_size", "pilots"];
const MONEY_KEYS = ["ask_inr", "post_money_inr", "revenue"];
const PCT_KEYS = ["gross_margin_pct", "contribution_margin_pct"];
const PERIOD = (s: string) => (/annual|arr\b|a year|per year|yearly|annualised|annualized/i.test(s) ? "year" : /month|mrr|\bin (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(s) ? "month" : /since|total|cumulative|to date/i.test(s) ? "total" : "?");

export function gateConsistency(r: Rubric, a: Facts, b: Facts, aName = "form", bName = "deck"): GateResult {
  const tol = r.config.numeric_tolerance_pct;
  const diffs: NonNullable<GateResult["evidence"]> = [];
  const push = (k: string, va: unknown, vb: unknown) =>
    diffs.push({ detail: `${k}: ${aName} "${String(va)}" [${cid(a, k)}] vs ${bName} "${String(vb)}" [${cid(b, k)}]`, claim_id: cid(a, k) });
  for (const k of COUNT_KEYS) {
    const va = val(a, k), vb = val(b, k);
    if (isNull(va) || isNull(vb)) continue;
    const na = parseNumber(va), nb = parseNumber(vb);
    if (na !== null && nb !== null && na !== nb) push(k, va, vb);
  }
  for (const k of MONEY_KEYS) {
    const va = val(a, k), vb = val(b, k);
    if (isNull(va) || isNull(vb)) continue;
    if (k === "revenue" && PERIOD(String(va)) !== PERIOD(String(vb))) continue; // different periods are not the same fact
    const ma = parseMoney(va), mb = parseMoney(vb);
    if (!ma || !mb || ma.currency !== mb.currency) continue;
    if ((Math.abs(ma.amount - mb.amount) / Math.max(ma.amount, mb.amount)) * 100 > tol) push(k, va, vb);
  }
  for (const k of PCT_KEYS) {
    const pa = parsePercents(val(a, k))[0], pb = parsePercents(val(b, k))[0];
    if (pa === undefined || pb === undefined) continue;
    if ((Math.abs(pa - pb) / Math.max(Math.abs(pa), Math.abs(pb), 1e-9)) * 100 > tol) push(k, val(a, k), val(b, k));
  }
  const sa = normalizeStage(val(a, "stage")), sb = normalizeStage(val(b, "stage"));
  if (sa && sb && sa !== sb) push("stage", val(a, "stage"), val(b, "stage"));
  const da = parseDate(val(a, "cofounder_exit_date")), db = parseDate(val(b, "cofounder_exit_date"));
  if (da && db && da.getTime() !== db.getTime()) push("cofounder_exit_date", val(a, "cofounder_exit_date"), val(b, "cofounder_exit_date"));
  return diffs.length
    ? gate(r, "data_consistency", "flag", `${diffs.length} fact(s) differ between sources`, diffs)
    : gate(r, "data_consistency", "clear", "No conflicting values between sources");
}

// ---------- Gate 10: commitment and co-founders ----------
export function gateCommitment(r: Rubric, f: Facts, asOf: Date, check4b?: string): GateResult {
  const problems: string[] = [];
  const tc = val(f, "time_commitment");
  if (!isNull(tc)) {
    const s = String(tc).toLowerCase();
    if (!/full[\s-]?time/.test(s) || /part[\s-]?time|not full/.test(s)) problems.push(`time commitment: "${String(tc)}"`);
  } else problems.push("time commitment not stated");
  if (check4b === "no") problems.push("check 4b answered no (full-time not confirmed)");
  const exit = val(f, "cofounder_exit_date");
  if (!isNull(exit)) {
    const d = parseDate(exit);
    if (!d) problems.push(`co-founder exit date unreadable: "${String(exit)}"`);
    else if (!olderThanMonths(d, asOf, r.config.cofounder_exit_months)) problems.push(`co-founder left ${String(exit)} (within ${r.config.cofounder_exit_months} months)`);
  }
  if (isNull(val(f, "ownership_split"))) problems.push("ownership split not stated");
  const ev = [{ claim_id: cid(f, "time_commitment") }, { claim_id: cid(f, "cofounder_exit_date") }, { claim_id: cid(f, "ownership_split") }].filter((e) => e.claim_id);
  return problems.length ? gate(r, "commitment_and_cofounders", "flag", problems.join("; "), ev) : gate(r, "commitment_and_cofounders", "clear", "Full-time, split stated, no recent co-founder exit", ev);
}

// ---------- Gate 11: concentration ----------
export function gateConcentration(r: Rubric, f: Facts): GateResult {
  const cs = val(f, "channel_shares");
  const dep = val(f, "essential_single_dependency");
  if (isNull(cs) && isNull(dep)) return gate(r, "concentration", "insufficient_info", "No channel shares or dependency stated");
  const problems: string[] = [];
  const csText = typeof cs === "object" && cs !== null ? JSON.stringify(cs) : String(cs ?? "");
  // Shares written as percentages, or as "N of M" (e.g. "9 of 16 teams").
  const pct = [...parsePercents(csText), ...[...csText.matchAll(/(\d+)\s+of\s+(\d+)/g)].filter((m) => +m[2] > 0).map((m) => Math.round((+m[1] / +m[2]) * 1000) / 10)];
  const max = pct.length ? Math.max(...pct) : null;
  if (max !== null && max >= r.config.concentration_pct) problems.push(`one channel / partner / customer is ${max}% (limit ${r.config.concentration_pct}%)`);
  if (!isNull(dep) && !/^(none|no|n\/a|null)$/i.test(String(dep).trim())) problems.push(`single essential dependency: ${String(dep)}`);
  const ev = [{ claim_id: cid(f, "channel_shares"), detail: isNull(cs) ? undefined : String(typeof cs === "object" ? JSON.stringify(cs) : cs) }, { claim_id: cid(f, "essential_single_dependency"), detail: isNull(dep) ? undefined : String(dep) }].filter((e) => e.claim_id);
  if (problems.length) return gate(r, "concentration", "flag", problems.join("; "), ev);
  if (max === null) return gate(r, "concentration", "insufficient_info", "Channel shares not stated as percentages", ev);
  return gate(r, "concentration", "clear", `Largest share ${max}%`, ev);
}

// ---------- Gate 13: unit economics floor ----------
export function gateUnitEconomics(r: Rubric, f: Facts): GateResult {
  const gm = parsePercents(val(f, "gross_margin_pct"))[0];
  const cm = parsePercents(val(f, "contribution_margin_pct"))[0];
  if (gm === undefined && cm === undefined) return gate(r, "unit_economics_floor", "insufficient_info", "No gross or contribution margin stated");
  const problems: string[] = [];
  if (gm !== undefined && gm < r.config.gross_margin_floor_pct) problems.push(`gross margin ${gm}% < ${r.config.gross_margin_floor_pct}%`);
  if (cm !== undefined && cm < 0) problems.push(`contribution margin ${cm}% < 0`);
  const ev = [{ claim_id: cid(f, "gross_margin_pct") }, { claim_id: cid(f, "contribution_margin_pct") }].filter((e) => e.claim_id);
  return problems.length
    ? gate(r, "unit_economics_floor", "flag", `${problems.join("; ")} (flag only, never a rejection)`, ev)
    : gate(r, "unit_economics_floor", "clear", [gm !== undefined ? `gross margin ${gm}%` : null, cm !== undefined ? `contribution ${cm}%` : null].filter(Boolean).join(", "), ev);
}

// ---------- Gemini-answered gates (2, 5, 6, 12) ----------
export function gateIdentity(r: Rubric, webClaims: Claim[], answers: { claim_id: string; answer: string; quote?: string | null }[]): { gate: GateResult; dropped: string[] } {
  if (!webClaims.length) return { gate: gate(r, "identity_match", "insufficient_info", "No web claims found for this company or its founders"), dropped: [] };
  const by = new Map(answers.map((a) => [a.claim_id, a.answer]));
  const dropped = webClaims.filter((c) => by.get(c.id) === "no").map((c) => c.id);
  const unknown = webClaims.filter((c) => !["yes", "no"].includes(by.get(c.id) ?? "")).map((c) => c.id);
  if (dropped.length) return { gate: gate(r, "identity_match", "flag", `${dropped.length} web claim(s) did not match the company / founder / city and were dropped`, dropped.map((d) => ({ claim_id: d, detail: "dropped" }))), dropped };
  if (unknown.length === webClaims.length) return { gate: gate(r, "identity_match", "insufficient_info", "Could not confirm any web claim matches this company"), dropped };
  return { gate: gate(r, "identity_match", "clear", `${webClaims.length - unknown.length} web claim(s) matched`), dropped };
}

const REG_CHANGE_RE = /(once (the )?(rules|regulation|regulators?|law)s? (change|allow|become|are clarified)|if (the )?(rules|regulation|regulators?) (change|allow|become)|awaiting (regulatory|government) (approval|clarity|change)|bet (that )?(the )?rules|rules (will|would) become (friendlier|favourable|favorable)|depends? on (a |the )?(regulatory|policy) change|when (crypto|it) is legali[sz]ed|regulatory clarity (will|would) (unlock|enable))/i;

export function gateSector(r: Rubric, sector: { value?: string; claim_id?: string | null; quote?: string | null } | null, claims: Claim[]): GateResult {
  const v = (sector?.value ?? "").toLowerCase();
  const allowed = ["fintech", "deeptech", "consumer_tech", "consumer_brands"];
  const regHits = claims.filter((c) => REG_CHANGE_RE.test(c.text));
  const ev: GateResult["evidence"] = [{ claim_id: sector?.claim_id ?? null, quote: sector?.quote ?? null, detail: `sector = ${v || "not answered"}` }];
  if (!allowed.includes(v)) return gate(r, "sector_scope", "flag", `Sector is "${v || "not answered"}", outside the fund's four sectors`, ev);
  if (regHits.length) return gate(r, "sector_scope", "flag", "The business appears to depend on a regulatory change going its way", [...ev, ...regHits.map((c) => ({ claim_id: c.id, quote: c.text.slice(0, 200), detail: "code scan" }))]);
  return gate(r, "sector_scope", "clear", `Sector: ${v}`, ev);
}

export function gatePortfolio(r: Rubric, pc: { level?: string; company?: string | null; overlap?: string | null; claim_id?: string | null } | null, backstop: { company: string; terms: string[] }[]): GateResult {
  const level = (pc?.level ?? "").toLowerCase();
  if (level === "adjacent" || level === "direct_competitor") {
    return gate(r, "portfolio_conflict", "flag", `${level.replace("_", " ")}: ${pc?.company ?? "?"} — ${pc?.overlap ?? ""}`, [{ claim_id: pc?.claim_id ?? null, detail: `${pc?.company}: ${pc?.overlap ?? ""}` }]);
  }
  if (backstop.length) {
    // Code backstop: a false alarm is cheaper than a missed conflict.
    return gate(r, "portfolio_conflict", "flag", `Possible overlap found by code check: ${backstop.map((b) => b.company).join(", ")} (Gemini said "${level || "none"}"). Please confirm.`, backstop.map((b) => ({ detail: `${b.company}: shared terms ${b.terms.join(", ")}` })));
  }
  if (level !== "none") return gate(r, "portfolio_conflict", "flag", "Portfolio check did not return an answer; flagged to be safe");
  return gate(r, "portfolio_conflict", "clear", "No overlap with the 18 portfolio companies");
}

export function gateRegulatory(r: Rubric, reg: { licence_needed?: string; licence_held?: string; plan_stated?: string; claim_id?: string | null; quote?: string | null } | null): GateResult {
  const n = reg?.licence_needed ?? "not_found", h = reg?.licence_held ?? "not_found", p = reg?.plan_stated ?? "not_found";
  const ev = [{ claim_id: reg?.claim_id ?? null, quote: reg?.quote ?? null, detail: `licence_needed=${n}, licence_held=${h}, plan_stated=${p}` }];
  if (n === "yes" && h === "no" && p === "no") return gate(r, "regulatory_exposure", "flag", "Licence needed, not held, and no plan stated", ev);
  if (n === "not_found" || (n === "yes" && (h === "not_found" || p === "not_found") && !(h === "yes" || p === "yes"))) return gate(r, "regulatory_exposure", "insufficient_info", "Licence position not fully stated", ev);
  return gate(r, "regulatory_exposure", "clear", n === "no" ? "No licence needed" : "Licence held or plan stated", ev);
}

// ---------- portfolio backstop ----------
const STOP = new Set("a an and are as at be by for from has have in into is it its of on or that the their them they this to with we our you your who which using use uses help helps platform product products company companies business businesses based small medium market teams team india indian across all more most can like via app apps software saas tool tools data online digital new real world easy cost effective self serve make makes create creates them do does every each top only than then over under per one two three not no up out also there these those so such what when where how why many any".split(" "));

function terms(s: string) {
  return new Set(
    s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 3 && !STOP.has(w)).map((w) => w.replace(/(ings|ing|ies|es|s)$/, "")),
  );
}

/** Deterministic overlap check against every portfolio company's own description. */
export function portfolioBackstop(appText: string, portfolio: { name: string; description: string }[], minShared = 4): { company: string; terms: string[] }[] {
  const a = terms(appText);
  const out: { company: string; terms: string[] }[] = [];
  for (const p of portfolio) {
    const shared = [...terms(p.description)].filter((t) => a.has(t));
    if (shared.length >= minShared) out.push({ company: p.name, terms: shared.slice(0, 8) });
  }
  return out;
}
