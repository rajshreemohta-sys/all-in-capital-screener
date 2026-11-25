import { simulateReply } from "@/lib/actions";
import { freeSlots } from "@/lib/slots";
import { ok, fail } from "@/lib/http";

export const maxDuration = 120;

export async function POST(req: Request, ctx: RouteContext<"/api/applications/[id]/reply">) {
  const { id } = await ctx.params;
  try {
    const b = await req.json();
    const r = await simulateReply(id, String(b.kind ?? "custom"), b.text);
    return ok({ ...r, free: await freeSlots(20) });
  } catch (e) {
    return fail(e);
  }
}
