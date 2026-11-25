import type { Answer, CheckResult, Claim, CriterionScore, GateResult, Outcome, Rubric, Scores } from "./types";
import { isVerbatim } from "./text";

/** Pure scoring. Gemini answers checks; this file decides what counts and computes every number. */

export interface ModelCheck {
  criterion_id?: number | string;
  check_id: string;
  answer: string;
  claim_id?: string | null;
  quote?: string | null;
}

export function checkApplies(appliesTo: string | undefined, ctx: { deeptech: boolean; licenceNeeded: string }) {
  if (!appliesTo) return true;
  if (appliesTo === "deeptech") return ctx.deeptech;
  if (appliesTo === "non_deeptech") return !ctx.deeptech;
  if (appliesTo === "regulated") return ctx.licenceNeeded !== "no"; // rubric note on 8b
  return true;
}

/**
 * Turn the model's answers into verified answers:
 *  - every rubric check appears exactly once (missing -> not_found)
 *  - applicability is decided by code
 *  - yes/no need a usable claim and a verbatim quote, otherwise not_found
 */
export function verifyChecks(
  rubric: Rubric,
  modelChecks: ModelCheck[],
  claims: Claim[],
  ctx: { deeptech: boolean; licenceNeeded: string; pushbackPresent: boolean },
): CheckResult[] {
  const byId = new Map<string, ModelCheck>();
  for (const m of modelChecks ?? []) if (m && m.check_id && !byId.has(String(m.check_id))) byId.set(String(m.check_id), m);
  const claimById = new Map(claims.map((c) => [c.id, c]));
  const out: CheckResult[] = [];
  for (const crit of rubric.criteria) {
    const deferred = crit.only_if === "free_text_or_screening_replies_present" && !ctx.pushbackPresent;
    for (const chk of crit.checks) {
      const m = byId.get(chk.id);
      const base = { criterion_id: crit.id, check_id: chk.id, question: chk.question, points: chk.points, model_answer: m?.answer ?? null };
      if (deferred) {
        out.push({ ...base, answer: "n/a", claim_id: null, quote: null, source: null, downgraded: "deferred to call: no free text or screening replies" });
        continue;
      }
      if (!checkApplies(chk.applies_to, ctx)) {
        out.push({ ...base, answer: "n/a", claim_id: null, quote: null, source: null, downgraded: m && m.answer !== "n/a" ? `not applicable (${chk.applies_to}); model said ${m.answer}` : null });
        continue;
      }
      if (!m) {
        out.push({ ...base, answer: "not_found", claim_id: null, quote: null, source: null, downgraded: "model did not answer this check" });
        continue;
      }
      const ans = String(m.answer) as Answer;
      if (ans === "not_found") {
        out.push({ ...base, answer: "not_found", claim_id: null, quote: null, source: null, downgraded: null });
        continue;
      }
      if (ans === "n/a") {
        out.push({ ...base, answer: "not_found", claim_id: null, quote: null, source: null, downgraded: "model said n/a but the check applies" });
        continue;
      }
      if (ans !== "yes" && ans !== "no") {
        out.push({ ...base, answer: "not_found", claim_id: null, quote: null, source: null, downgraded: `invalid answer "${ans}"` });
        continue;
      }
      const claim = m.claim_id ? claimById.get(m.claim_id) : undefined;
      if (!claim) {
        out.push({ ...base, answer: "not_found", claim_id: m.claim_id ?? null, quote: m.quote ?? null, source: null, downgraded: `"${ans}" cited an unknown claim` });
        continue;
      }
      if (claim.excluded) {
        out.push({ ...base, answer: "not_found", claim_id: claim.id, quote: m.quote ?? null, source: sourceOf(claim), downgraded: `cited claim cannot be used: ${claim.excluded}` });
        continue;
      }
      if (!m.quote || !isVerbatim(m.quote, claim.text)) {
        out.push({ ...base, answer: "not_found", claim_id: claim.id, quote: m.quote ?? null, source: sourceOf(claim), downgraded: "quote is not word for word in the cited claim" });
        continue;
      }
      out.push({ ...base, answer: ans, claim_id: claim.id, quote: m.quote, source: sourceOf(claim), downgraded: null });
    }
  }
  return out;
}

export function sourceOf(c: Claim) {
  return `${c.source_type}: ${c.source_ref}${c.source_date ? ` (${c.source_date})` : ""}`;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function scoreCriteria(rubric: Rubric, checks: CheckResult[], ctx: { pushbackPresent: boolean }): Scores {
  const criteria: CriterionScore[] = rubric.criteria.map((crit) => {
    const cs = checks.filter((c) => c.criterion_id === crit.id);
    if (crit.only_if === "free_text_or_screening_replies_present" && !ctx.pushbackPresent) {
      return { id: crit.id, key: crit.key, group: crit.group, status: "defer_to_call", score: null, yes_points: 0, applicable_points: 0, confidence: null, answered_share: null, not_found_share: null };
    }
    const applicable = cs.filter((c) => c.answer !== "n/a");
    const denom = applicable.reduce((a, c) => a + c.points, 0);
    if (!denom) return { id: crit.id, key: crit.key, group: crit.group, status: "not_applicable", score: null, yes_points: 0, applicable_points: 0, confidence: null, answered_share: null, not_found_share: null };
    const yes = applicable.filter((c) => c.answer === "yes").reduce((a, c) => a + c.points, 0);
    const answered = applicable.filter((c) => c.answer === "yes" || c.answer === "no").length / applicable.length;
    const nf = applicable.filter((c) => c.answer === "not_found").length / applicable.length;
    const score = Math.round((yes / denom) * 10);
    const confidence = answered >= 0.8 ? "high" : answered >= 0.5 ? "medium" : "low";
    return { id: crit.id, key: crit.key, group: crit.group, status: "scored", score, yes_points: yes, applicable_points: denom, confidence, answered_share: answered, not_found_share: nf };
  });
  const scored = criteria.filter((c) => c.status === "scored" && c.score !== null);
  // Group membership comes from each criterion's "group" in the rubric (founder = 2,3,4,7,9; business = 1,5,6,8,10,11,12).
  const founder = mean(scored.filter((c) => c.group === "founder").map((c) => c.score!));
  const business = mean(scored.filter((c) => c.group === "business").map((c) => c.score!));
  const overall = mean(scored.map((c) => c.score!));
  const missing = checks.filter((c) => c.answer === "not_found").map((c) => ({ check_id: c.check_id, criterion_id: c.criterion_id, question: c.question, points: c.points }));
  return { criteria, founder, business, overall, missing };
}

export function suggestOutcome(rubric: Rubric, gates: GateResult[], checks: CheckResult[], scores: Scores, deeptech: boolean): Outcome {
  const cfg = rubric.config;
  const reasons: string[] = [];
  const flagged = gates.filter((g) => g.status === "flag");
  // Hold is checked first.
  for (const g of flagged) reasons.push(`Gate ${g.id} (${g.key}) flagged: ${g.reason}`);
  for (const cid of cfg.hold_criteria) {
    const c = scores.criteria.find((x) => x.id === cid);
    if (c && c.status === "scored" && c.not_found_share !== null && c.not_found_share >= cfg.hold_if_not_found_share) {
      reasons.push(`Criterion ${cid} (${c.key}): ${Math.round(c.not_found_share * 100)}% of applicable checks not found (hold at ${cfg.hold_if_not_found_share * 100}%)`);
    }
  }
  const wwc = checks
    .filter((c) => c.answer === "no" || c.answer === "not_found")
    .sort((a, b) => b.points - a.points || a.check_id.localeCompare(b.check_id, undefined, { numeric: true }))
    .slice(0, 5)
    .map((c) => ({ check_id: c.check_id, question: c.question, points: c.points, answer: c.answer }));
  if (reasons.length) return { suggested_call: "hold", reasons, what_would_change_view: wwc, deeptech_second_call: deeptech };

  const low = scores.criteria.filter((c) => c.status === "scored" && c.score !== null && c.score < cfg.take_call_criterion_floor);
  const founderOk = scores.founder !== null && scores.founder >= cfg.take_call_group_min;
  const businessOk = scores.business !== null && scores.business >= cfg.take_call_group_min;
  if (founderOk && businessOk && !low.length) {
    return { suggested_call: "take_call", reasons: [`No gate flagged; founder ${scores.founder!.toFixed(1)} and business ${scores.business!.toFixed(1)} are at least ${cfg.take_call_group_min}; no criterion below ${cfg.take_call_criterion_floor}`], what_would_change_view: [], deeptech_second_call: deeptech };
  }
  const why: string[] = [];
  if (!founderOk) why.push(`founder score ${scores.founder?.toFixed(1) ?? "n/a"} < ${cfg.take_call_group_min}`);
  if (!businessOk) why.push(`business score ${scores.business?.toFixed(1) ?? "n/a"} < ${cfg.take_call_group_min}`);
  for (const c of low) why.push(`criterion ${c.id} (${c.key}) scored ${c.score} < ${cfg.take_call_criterion_floor}`);
  return { suggested_call: "pass_for_now", reasons: why, what_would_change_view: wwc, deeptech_second_call: deeptech };
}
