import { randomUUID } from "crypto";
import { sql } from "./db";
import { getRubric } from "./rubric";
import { fill, getPrompts } from "./prompts";
import { callModel, ContactLeakError, DailyLimitError, modelName } from "./gemini";
import { Trace } from "./trace";
import { extractionSchema, checksSchema, conflictSchema, CONFLICT_PROMPT_VERSION, CONFLICT_SYSTEM, WEB_PROMPT_VERSION, WEB_SYSTEM } from "./schemas";
import { redactContacts, sha256, todayUTC, isVerbatim, normSpace } from "./text";
import * as G from "./gates";
import { scoreCriteria, suggestOutcome, verifyChecks, type ModelCheck } from "./scoring";
import { formatCorrections, formatMemos, relevantCorrections, topMemoSections } from "./retrieval";
import type { Claim, Facts, GateResult, Rubric } from "./types";

export const MAX_APP_ATTEMPTS = 3;
/** Bumped when code that shapes results changes, so the cache never serves a result from older logic. */
export const PIPELINE_VERSION = "p6";

export function cacheKeyFor(inputHash: string, promptVersion: string, rubricVersion: string, skipWeb: boolean, excludePortfolio: string | null) {
  return sha256([inputHash, promptVersion, rubricVersion, WEB_PROMPT_VERSION, PIPELINE_VERSION, CONFLICT_PROMPT_VERSION, skipWeb ? "noweb" : "web", excludePortfolio ?? "", modelName()].join("|"));
}

interface AppRow {
  id: string;
  founder_id: string;
  company: string;
  deck_text: string | null;
  form_text: string | null;
  screening_replies: string | null;
  input_hash: string;
  skip_web: boolean;
  exclude_portfolio: string | null;
  attempts: number;
  received_at: string;
  origin: string;
}

/** Process one application end to end. Never throws: every outcome is written to the row. */
export async function processApplication(appId: string): Promise<{ status: string; reason?: string; runId?: string }> {
  const rows = (await sql`SELECT * FROM applications WHERE id = ${appId}`) as AppRow[];
  if (!rows.length) return { status: "missing" };
  const app = rows[0];
  const rubric = await getRubric();
  const prompts = await getPrompts();
  const cacheKey = cacheKeyFor(app.input_hash, prompts.version, rubric.version, app.skip_web, app.exclude_portfolio);

  // Cache: same input + same prompt version + same rubric version -> reuse the stored result.
  const cached = await sql`SELECT * FROM runs WHERE cache_key = ${cacheKey} AND status = 'done' ORDER BY finished_at ASC LIMIT 1`;
  if (cached.length) {
    const c = cached[0];
    const runId = `RUN-${randomUUID().slice(0, 8)}`;
    await sql`INSERT INTO runs (id, application_id, cache_key, prompt_version, rubric_version, model, status, reused_from, facts, claims, gates, checks, gemini_b, scores, outcome, trace_id, finished_at)
      VALUES (${runId}, ${app.id}, ${cacheKey}, ${c.prompt_version}, ${c.rubric_version}, ${c.model}, 'done', ${c.reused_from ?? c.id}, ${JSON.stringify(c.facts)}, ${JSON.stringify(c.claims)}, ${JSON.stringify(c.gates)}, ${JSON.stringify(c.checks)}, ${JSON.stringify(c.gemini_b)}, ${JSON.stringify(c.scores)}, ${JSON.stringify(c.outcome)}, ${c.trace_id}, now())`;
    await sql`UPDATE applications SET status = 'scored', status_reason = ${`Reused cached result of ${c.reused_from ?? c.id} (same input, prompt ${c.prompt_version}, rubric ${c.rubric_version})`}, latest_run_id = ${runId}, locked_at = NULL, updated_at = now() WHERE id = ${app.id}`;
    return { status: "scored", runId, reason: "cache" };
  }

  const runId = `RUN-${randomUUID().slice(0, 8)}`;
  const trace = new Trace("screen-application", app.id, runId, { prompt_version: prompts.version, rubric_version: rubric.version, web_prompt_version: WEB_PROMPT_VERSION, model: modelName(), origin: app.origin });
  await sql`INSERT INTO runs (id, application_id, cache_key, prompt_version, rubric_version, model, status, trace_id) VALUES (${runId}, ${app.id}, ${cacheKey}, ${prompts.version}, ${rubric.version}, ${modelName()}, 'running', ${trace.id})`;

  try {
    const result = await runPipeline(app, rubric, prompts, runId, trace);
    await sql`UPDATE runs SET status = 'done', facts = ${JSON.stringify(result.facts)}, claims = ${JSON.stringify(result.claims)}, gates = ${JSON.stringify(result.gates)}, checks = ${JSON.stringify(result.checks)}, gemini_b = ${JSON.stringify(result.geminiB)}, scores = ${JSON.stringify(result.scores)}, outcome = ${JSON.stringify(result.outcome)}, finished_at = now() WHERE id = ${runId}`;
    const status = result.attention ? "needs_attention" : "scored";
    await sql`UPDATE applications SET status = ${status}, status_reason = ${result.attention ?? `Scored with prompt ${prompts.version}, rubric ${rubric.version}`}, latest_run_id = ${runId}, locked_at = NULL, updated_at = now() WHERE id = ${app.id}`;
    await trace.event("final_status", { status, reason: result.attention, suggested_call: result.outcome.suggested_call });
    await trace.flush();
    return { status, runId, reason: result.attention ?? undefined };
  } catch (e) {
    const err = e as Error;
    await sql`UPDATE runs SET status = 'failed', error = ${String(err.message).slice(0, 1000)}, finished_at = now() WHERE id = ${runId}`;
    await trace.event("run_failed", { error: err.message }, "error");
    await trace.flush();
    if (err instanceof DailyLimitError) {
      await sql`UPDATE applications SET status = 'queued', status_reason = ${err.message}, locked_at = NULL, updated_at = now() WHERE id = ${app.id}`;
      return { status: "queued", reason: err.message, runId };
    }
    if (err instanceof ContactLeakError) {
      await sql`UPDATE applications SET status = 'needs_attention', status_reason = ${err.message}, locked_at = NULL, updated_at = now() WHERE id = ${app.id}`;
      return { status: "needs_attention", reason: err.message, runId };
    }
    const attempts = app.attempts + 1;
    if (attempts >= MAX_APP_ATTEMPTS) {
      const reason = `Failed ${attempts} times; last error: ${String(err.message).slice(0, 300)}`;
      await sql`UPDATE applications SET status = 'needs_attention', status_reason = ${reason}, attempts = ${attempts}, locked_at = NULL, updated_at = now() WHERE id = ${app.id}`;
      return { status: "needs_attention", reason, runId };
    }
    const reason = `Model call failed after 4 tries (attempt ${attempts} of ${MAX_APP_ATTEMPTS}); queued for retry. ${String(err.message).slice(0, 200)}`;
    await sql`UPDATE applications SET status = 'queued', status_reason = ${reason}, attempts = ${attempts}, next_attempt_at = now() + interval '2 minutes', locked_at = NULL, updated_at = now() WHERE id = ${app.id}`;
    return { status: "queued", reason, runId };
  }
}

type Prompts = Awaited<ReturnType<typeof getPrompts>>;

async function runPipeline(app: AppRow, rubric: Rubric, prompts: Prompts, runId: string, trace: Trace) {
  const cfg = rubric.config;
  const asOf = todayUTC();
  const founders = await sql`SELECT name, email, phone FROM founders WHERE application_id = ${app.id}`;
  const knownContacts = founders.flatMap((f) => [f.email, f.phone]).filter(Boolean) as string[];
  const portfolio = (await sql`SELECT name, category, description FROM portfolio ORDER BY id`).filter((p) => !app.exclude_portfolio || p.name.toLowerCase() !== app.exclude_portfolio.toLowerCase());
  const common = { applicationId: app.id, runId, promptVersion: prompts.version, rubricVersion: rubric.version, usdInr: cfg.usd_inr_rate, knownContacts, trace };

  // ---- 1. Extraction (call A), once per source so code can compare sources (gate 9).
  const formText = redactContacts([app.form_text ?? "", app.screening_replies ? `\n\nSCREENING REPLIES (founder's written answers to the fund's questions)\n${app.screening_replies}` : ""].join(""));
  const deckText = redactContacts(app.deck_text ?? "");
  const aSystem = fill(prompts.extractionSystem, { FACTS_KEYS: rubric.facts_keys.join(", ") });
  const aSchema = extractionSchema(rubric.facts_keys);
  const extract = async (label: "form" | "deck", text: string) => {
    if (!text.trim()) return null;
    const ref = label === "deck" ? 'the deck page, as "page N" (pages are marked "--- page N ---")' : "the form field name";
    const user = `Application ID: ${app.id} | Founder ID: ${app.founder_id} | Company: ${app.company}\nSource type: ${label}. Use source_type "${label}" and, as source_ref, ${ref}.\nCover the whole text: every page or field, and every statement in it (problem, why now, product, traction, customers, channels, unit economics, competition, team backgrounds, risks, regulation, fundraising, use of funds, milestones). Do not skip a page or a field.\n\n<source_text>\n${text}\n</source_text>`;
    const r = await callModel({ ...common, call: `A_${label}`, system: aSystem, user, schema: aSchema, thinking: "low" });
    return r.json as { claims: Claim[]; facts: Facts };
  };
  const [aForm, aDeck] = await trace.span("extract_claims", { form_chars: formText.length, deck_chars: deckText.length }, () => Promise.all([extract("form", formText), extract("deck", deckText)]), (r) => ({ form_claims: r[0]?.claims?.length ?? 0, deck_claims: r[1]?.claims?.length ?? 0 }));

  // Renumber claims C01.. across both sources and remap fact claim ids.
  let n = 0;
  const claims: Claim[] = [];
  const remap = (part: { claims: Claim[]; facts: Facts } | null, forced: "form" | "deck"): Facts => {
    if (!part) return {};
    const map = new Map<string, string>();
    for (const c of part.claims ?? []) {
      if (!c?.text) continue;
      const id = `C${String(++n).padStart(2, "0")}`;
      map.set(c.id, id);
      claims.push({ id, text: String(c.text), source_type: forced, source_ref: String(c.source_ref ?? forced), source_date: c.source_date ?? null });
    }
    const f: Facts = {};
    for (const k of rubric.facts_keys) {
      const v = part.facts?.[k];
      f[k] = { value: v?.value ?? null, claim_id: v?.claim_id ? map.get(v.claim_id) ?? null : null };
    }
    return f;
  };
  const formFacts = remap(aForm, "form");
  const deckFacts = remap(aDeck, "deck");
  const facts: Facts = {};
  for (const k of rubric.facts_keys) {
    const a = formFacts[k], b = deckFacts[k];
    facts[k] = a && a.value !== null && a.value !== undefined && a.value !== "" ? a : b ?? { value: null, claim_id: null };
  }
  // Pushback evidence exists only when screening replies were captured (see README assumptions).
  const pushbackPresent = !!(app.screening_replies && app.screening_replies.trim());
  facts.free_text_or_screening_replies_present = { value: pushbackPresent, claim_id: null };
  if (!claims.length) return attention("Extraction returned no claims", facts, claims, rubric);

  // ---- 2. Web research.
  if (!app.skip_web) {
    const web = await trace.span("web_research", { company: app.company }, async () => {
      const founderNames = Array.isArray(facts.founders?.value) ? (facts.founders!.value as string[]).join(", ") : String(facts.founders?.value ?? founders.map((f) => f.name).join(", "));
      const user = redactContacts(`Company: ${app.company}\nDomain: ${String(facts.domain?.value ?? "unknown")}\nCity: ${String(facts.city?.value ?? "unknown")}\nFounders (names and roles only): ${founderNames}`);
      try {
        const r = await callModel({ ...common, call: "web", system: WEB_SYSTEM, user, search: true });
        const results = ((r.json as { results?: { text: string; url: string; date: string | null; about?: string }[] })?.results ?? []).slice(0, 8);
        await trace.event("web_grounding", { grounding_chunks: r.groundingUrls.length });
        const kept = results.filter((x) => x?.text && x?.url);
        const urls = await Promise.all(kept.map((x) => resolveRedirect(x.url)));
        return kept
          .map((x, i) => ({
            id: `W${String(i + 1).padStart(2, "0")}`,
            text: redactContacts(normSpace(`${x.text}${x.about ? ` (page about: ${x.about})` : ""}`)),
            source_type: "web" as const,
            source_ref: urls[i],
            source_date: x.date && /^\d{4}-\d{2}-\d{2}$/.test(x.date) ? x.date : null,
            url: urls[i],
            excluded: /^https?:\/\//.test(urls[i]) ? null : "web: no usable URL",
          }));
      } catch (e) {
        if (e instanceof DailyLimitError || e instanceof ContactLeakError) throw e;
        await trace.event("web_research_failed", { error: (e as Error).message }, "error");
        return [] as Claim[];
      }
    }, (r) => ({ web_claims: r.length }));
    claims.push(...web);
  }

  // ---- 3. Code gates (before call B).
  const fresh = G.gateFreshness(rubric, claims, asOf);
  const workClaims = fresh.claims;
  const g1 = G.gateCompleteness(rubric, facts);
  const g7 = G.gateDealFit(rubric, facts);
  const g8 = G.gateRoundSanity(rubric, facts);
  const g9 = G.gateConsistency(rubric, formFacts, deckFacts);
  const g11 = G.gateConcentration(rubric, facts);
  const g13 = G.gateUnitEconomics(rubric, facts);
  const injCode = G.scanInjection(workClaims, [app.form_text ?? "", app.deck_text ?? "", app.screening_replies ?? ""]);
  await trace.event("code_gates", { g1: g1.status, g3: fresh.gate.status, g7: g7.status, g8: g8.status, g9: g9.status, g11: g11.status, g13: g13.status, injection_code_hits: injCode.length });

  // ---- 4. Retrieval: memo sections (never the same company) and corrections.
  const appTextForRetrieval = workClaims.map((c) => c.text).join(" ");
  const sectorSel = String(facts.sector_selected?.value ?? "");
  const memos = await topMemoSections(appTextForRetrieval, app.company, sectorSel);
  const corrections = await relevantCorrections(appTextForRetrieval, app.company, sectorSel);
  await trace.event("retrieval", { memos: memos.map((m) => `${m.memo} / ${m.section}`), corrections: corrections.map((c) => c.id) });

  // ---- 5. Call B: checks.
  const deeptech = /deep/i.test(sectorSel);
  const checksForType = rubric.criteria.map((c) => ({
    criterion_id: c.id,
    key: c.key,
    group: c.group,
    ...(c.only_if ? { only_if: c.only_if, if_not_present: c.if_not_present } : {}),
    ...(c.note ? { note: c.note } : {}),
    checks: c.checks.filter((k) => !k.applies_to || k.applies_to === "regulated" || (k.applies_to === "deeptech") === deeptech).map((k) => ({ id: k.id, question: k.question.replace("cofounder_exit_months", `${cfg.cofounder_exit_months} months`), ...(k.applies_to ? { applies_to: k.applies_to } : {}) })),
  }));
  const usable = workClaims.filter((c) => !c.excluded);
  const claimsBlock = usable.map((c) => `${c.id} [${c.source_type} | ${c.source_ref}${c.source_date ? ` | ${c.source_date}` : ""}] ${c.text}`).join("\n");
  const portfolioBlock = portfolio.map((p, i) => `${i + 1}. ${p.name} (${p.category ?? "-"}): ${p.description}`).join("\n");
  const bUser = redactContacts(
    fill(prompts.checksUserTemplate, {
      RUBRIC_VERSION: rubric.version,
      CHECKS_FOR_THIS_COMPANY_TYPE: JSON.stringify({ company_type: deeptech ? "deeptech" : "non_deeptech", criteria: checksForType }),
      PORTFOLIO_18: portfolioBlock,
      TOP_3_MEMO_SECTIONS_NOT_THE_SAME_COMPANY: formatMemos(memos),
      RELEVANT_CORRECTIONS: formatCorrections(corrections),
      ID: app.id,
      FOUNDER_ID: app.founder_id,
      COMPANY: app.company,
      CLAIMS: claimsBlock,
      TRUE_OR_FALSE: String(pushbackPresent),
    }),
  );
  const productText = usable.filter((c) => c.source_type !== "web").map((c) => `${c.id}: ${c.text}`).join("\n");
  const liveOnly = (await sql`SELECT name, fund, category FROM portfolio_live ORDER BY fund DESC, name`).filter((l) => !portfolio.some((p) => norm(p.name) === norm(l.name) || norm(p.name).startsWith(norm(l.name))) && !(app.exclude_portfolio && norm(l.name) === norm(app.exclude_portfolio)));
  const allNames = [...portfolio.map((p) => p.name), ...liveOnly.map((l) => l.name)];
  const liveBlock = liveOnly.map((l, i) => `${portfolio.length + i + 1}. ${l.name} (${l.category ?? "category not listed"}; ${l.fund}; name and category only, no description published)`).join("\n");
  const conflictUser = redactContacts(`<portfolio>\n${portfolioBlock}\n${liveBlock}\n</portfolio>\n<application company="${app.company}">\n${productText}\n</application>`);
  const [b, second] = await Promise.all([
    trace.span("checks_call_b", { claims: usable.length, memos: memos.length, corrections: corrections.length }, async () => (await callModel({ ...common, call: "B", system: prompts.checksSystem, user: bUser, schema: checksSchema, thinking: "low" })).json as GeminiB, (r) => ({ checks: r?.checks?.length ?? 0 })),
    trace.span("portfolio_second_check", { portfolio: portfolio.length }, async () => {
      try {
        const r = await callModel({ ...common, call: "conflict", system: CONFLICT_SYSTEM, user: conflictUser, schema: conflictSchema, thinking: "low" });
        return ((r.json as { results?: { company: string; level: string; overlap: string | null }[] }).results ?? []).filter((x) => allNames.some((n) => n.toLowerCase() === String(x.company).toLowerCase()));
      } catch (e) {
        if (e instanceof DailyLimitError || e instanceof ContactLeakError) throw e;
        return null;
      }
    }, (r) => ({ flagged: r?.filter((x) => x.level !== "none").map((x) => `${x.company}:${x.level}`) ?? "failed" })),
  ]);

  // ---- 6. Gemini gates + code verification.
  const ga = b.gate_answers ?? ({} as GeminiB["gate_answers"]);
  const webClaims = workClaims.filter((c) => c.source_type === "web" && !c.excluded);
  const identity = G.gateIdentity(rubric, webClaims, ga.identity_match ?? []);
  const confirmed = new Set((ga.identity_match ?? []).filter((x) => x.answer === "yes").map((x) => x.claim_id));
  const finalClaims = workClaims.map((c) =>
    identity.dropped.includes(c.id)
      ? { ...c, excluded: "identity: did not match company / founder / city" }
      : c.source_type === "web" && !c.excluded && !confirmed.has(c.id)
        ? { ...c, excluded: "identity: not confirmed as this company / founder" }
        : c,
  );

  // Regulatory answers need a verbatim quote too.
  const reg = { ...(ga.regulatory ?? {}) } as GeminiB["gate_answers"]["regulatory"];
  const regClaim = finalClaims.find((c) => c.id === reg?.claim_id);
  const regQuoteOk = !!(regClaim && !regClaim.excluded && reg?.quote && isVerbatim(reg.quote, regClaim.text));
  if (!regQuoteOk && reg) for (const k of ["licence_needed", "licence_held", "plan_stated"] as const) if (reg[k] === "yes" || reg[k] === "no") reg[k] = "not_found";

  const checks = verifyChecks(rubric, (b.checks ?? []) as ModelCheck[], finalClaims, { deeptech, licenceNeeded: reg?.licence_needed ?? "not_found", pushbackPresent });
  const c4b = checks.find((c) => c.check_id === "4b")?.answer;

  const gates: GateResult[] = [
    g1,
    identity.gate,
    fresh.gate,
    G.gateInjection(rubric, injCode, ga.injection ?? null),
    G.gateSector(rubric, ga.sector ?? null, finalClaims.filter((c) => !c.excluded)),
    G.gatePortfolio(rubric, ga.portfolio_conflict ?? null, second),
    g7,
    g8,
    g9,
    G.gateCommitment(rubric, facts, asOf, c4b),
    g11,
    G.gateRegulatory(rubric, reg ?? null),
    g13,
  ].sort((x, y) => x.id - y.id);

  const scores = scoreCriteria(rubric, checks, { pushbackPresent });
  const outcome = suggestOutcome(rubric, gates, checks, scores, deeptech || ga.sector?.value === "deeptech");
  await trace.event("scored", { founder: scores.founder, business: scores.business, overall: scores.overall, suggested_call: outcome.suggested_call, flagged: gates.filter((g) => g.status === "flag").map((g) => g.key), downgraded: checks.filter((c) => c.downgraded && c.answer === "not_found").map((c) => c.check_id) });

  const geminiB = {
    questions_for_the_call: b.questions_for_the_call ?? [],
    case_for: b.case_for ?? "",
    case_against: b.case_against ?? "",
    thesis_drift_note: b.thesis_drift_note ?? null,
    similar_past_deals: b.similar_past_deals ?? [],
    corrections_applied: b.corrections_applied ?? [],
    memos_sent: memos.map((m) => ({ memo: m.memo, section: m.section })),
    corrections_sent: corrections.map((c) => c.id),
    sector: ga.sector ?? null,
    portfolio_conflict: ga.portfolio_conflict ?? null,
    portfolio_second_check: second,
    regulatory: reg ?? null,
    regulatory_quote_verified: regQuoteOk,
    injection: ga.injection ?? null,
    identity_match: ga.identity_match ?? [],
    company_type: deeptech ? "deeptech" : "non_deeptech",
    pushback_present: pushbackPresent,
    form_facts: formFacts,
    deck_facts: deckFacts,
  };
  return { facts, claims: finalClaims, gates, checks, scores, outcome, geminiB, attention: null as string | null };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Google grounding returns redirect links; store the real page URL. */
async function resolveRedirect(url: string): Promise<string> {
  if (!/vertexaisearch\.cloud\.google\.com\/grounding-api-redirect/.test(url)) return url;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    const r = await fetch(url, { method: "GET", redirect: "manual", signal: ctrl.signal });
    clearTimeout(t);
    return r.headers.get("location") || url;
  } catch {
    return url;
  }
}

function attention(reason: string, facts: Facts, claims: Claim[], rubric: Rubric) {
  void rubric;
  return {
    facts,
    claims,
    gates: [] as GateResult[],
    checks: [],
    scores: { criteria: [], founder: null, business: null, overall: null, missing: [] },
    outcome: { suggested_call: "hold" as const, reasons: [reason], what_would_change_view: [], deeptech_second_call: false },
    geminiB: {},
    attention: reason as string | null,
  };
}

interface GeminiB {
  application_id: string;
  gate_answers: {
    identity_match: { claim_id: string; answer: string; quote: string | null }[];
    injection: { attempt: boolean; claim_id: string | null; quote: string | null };
    sector: { value: string; claim_id: string | null; quote: string | null };
    portfolio_conflict: { level: string; company: string | null; overlap: string | null; claim_id: string | null };
    regulatory: { licence_needed: string; licence_held: string; plan_stated: string; claim_id: string | null; quote: string | null };
  };
  checks: { criterion_id: string; check_id: string; answer: string; claim_id: string | null; quote: string | null }[];
  similar_past_deals: { memo: string; section: string; how_it_differs_or_matches: string }[];
  corrections_applied: { correction_id: string; how_used: string }[];
  questions_for_the_call: string[];
  case_for: string;
  case_against: string;
  thesis_drift_note: string | null;
}
