import { sql } from "@/lib/db";
import { processApplication } from "@/lib/pipeline";
import { ok, fail } from "@/lib/http";

export const maxDuration = 300;

/** Score one application now (human click). Same rules as the queue; cache applies. */
export async function POST(_req: Request, ctx: RouteContext<"/api/applications/[id]/process">) {
  const { id } = await ctx.params;
  const claimed = await sql`UPDATE applications SET status = 'processing', locked_at = now(), updated_at = now() WHERE id = ${id} AND status <> 'processing' RETURNING id`;
  if (!claimed.length) return fail("Already processing or not found", 409);
  return ok(await processApplication(id));
}
