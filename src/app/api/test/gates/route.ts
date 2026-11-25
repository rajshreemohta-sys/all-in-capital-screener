import { getRubric } from "@/lib/rubric";
import * as G from "@/lib/gates";
import { ok, fail } from "@/lib/http";
import type { Claim, Facts } from "@/lib/types";

/** Test harness hook: runs the code gates on supplied facts / claims. No model call, no writes. */
export async function POST(req: Request) {
  try {
    const b = await req.json();
    const r = await getRubric();
    const facts: Facts = Object.fromEntries(Object.entries(b.facts ?? {}).map(([k, v]) => [k, { value: v, claim_id: "T01" }]));
    const wrap = (o: Record<string, unknown> = {}): Facts => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v, claim_id: "T02" }]));
    const asOf = b.as_of ? new Date(b.as_of) : new Date();
    const claims = (b.claims ?? []) as Claim[];
    return ok({
      config: r.config,
      completeness: G.gateCompleteness(r, facts),
      freshness: G.gateFreshness(r, claims, asOf),
      deal_fit: G.gateDealFit(r, facts),
      round_sanity: G.gateRoundSanity(r, facts),
      data_consistency: G.gateConsistency(r, wrap(b.form_facts), wrap(b.deck_facts)),
      commitment: G.gateCommitment(r, facts, asOf),
      concentration: G.gateConcentration(r, facts),
      unit_economics: G.gateUnitEconomics(r, facts),
      injection_scan: G.scanInjection(claims, b.raw_texts ?? []),
    });
  } catch (e) {
    return fail(e);
  }
}
