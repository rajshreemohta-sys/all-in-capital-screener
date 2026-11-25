import { appDetail } from "@/lib/views";
import { ok, fail } from "@/lib/http";

export async function GET(_req: Request, ctx: RouteContext<"/api/applications/[id]">) {
  const { id } = await ctx.params;
  const d = await appDetail(id);
  if (!d) return fail("Not found", 404);
  return ok(d);
}
