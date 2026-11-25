import { bookAndConfirm } from "@/lib/actions";
import { ok, fail } from "@/lib/http";

export async function POST(req: Request, ctx: RouteContext<"/api/applications/[id]/book">) {
  const { id } = await ctx.params;
  try {
    const b = await req.json();
    return ok(await bookAndConfirm(id, Number(b.slot_id), b.reply_id ? Number(b.reply_id) : null));
  } catch (e) {
    return fail(e);
  }
}
