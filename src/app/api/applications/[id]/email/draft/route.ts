import { draftFirstEmail } from "@/lib/actions";
import { ok, fail } from "@/lib/http";

export const maxDuration = 120;

export async function POST(_req: Request, ctx: RouteContext<"/api/applications/[id]/email/draft">) {
  const { id } = await ctx.params;
  try {
    return ok({ email: await draftFirstEmail(id) });
  } catch (e) {
    return fail(e);
  }
}
