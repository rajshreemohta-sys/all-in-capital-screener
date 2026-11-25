import { decide } from "@/lib/actions";
import { ok, fail } from "@/lib/http";

export async function POST(req: Request, ctx: RouteContext<"/api/applications/[id]/decision">) {
  const { id } = await ctx.params;
  try {
    const b = await req.json();
    return ok(await decide(id, b.outcome, b.reason, b.decided_by ?? "Riya"));
  } catch (e) {
    return fail(e);
  }
}
