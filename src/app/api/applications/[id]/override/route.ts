import { overrideCriterion } from "@/lib/actions";
import { ok, fail } from "@/lib/http";

export async function POST(req: Request, ctx: RouteContext<"/api/applications/[id]/override">) {
  const { id } = await ctx.params;
  try {
    const b = await req.json();
    return ok(await overrideCriterion(id, Number(b.criterion_id), Number(b.score), b.reason, b.decided_by ?? "Riya"));
  } catch (e) {
    return fail(e);
  }
}
