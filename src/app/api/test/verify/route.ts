import { getRubric } from "@/lib/rubric";
import { scoreCriteria, suggestOutcome, verifyChecks } from "@/lib/scoring";
import { ok, fail } from "@/lib/http";

/** Test harness hook: runs quote verification + scoring on a supplied model answer. No model call. */
export async function POST(req: Request) {
  try {
    const b = await req.json();
    const r = await getRubric();
    const checks = verifyChecks(r, b.model_checks ?? [], b.claims ?? [], { deeptech: !!b.deeptech, licenceNeeded: b.licence_needed ?? "not_found", pushbackPresent: !!b.pushback_present });
    const scores = scoreCriteria(r, checks, { pushbackPresent: !!b.pushback_present });
    const outcome = suggestOutcome(r, b.gates ?? [], checks, scores, !!b.deeptech);
    return ok({ checks, scores, outcome });
  } catch (e) {
    return fail(e);
  }
}
