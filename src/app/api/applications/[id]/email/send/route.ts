import { sql } from "@/lib/db";
import { sendEmail } from "@/lib/actions";
import { ok, fail } from "@/lib/http";

/** Send ignores any recipient in the request: the only destination is OWNER_EMAIL. */
export async function POST(req: Request, ctx: RouteContext<"/api/applications/[id]/email/send">) {
  const { id } = await ctx.params;
  try {
    const b = await req.json();
    const e = (await sql`SELECT id FROM emails WHERE id = ${Number(b.email_id)} AND application_id = ${id}`)[0];
    if (!e) throw new Error("Email not found for this application");
    const r = await sendEmail(e.id, String(b.subject ?? ""), String(b.body ?? ""));
    return r.ok ? ok(r) : fail(r.error, 502);
  } catch (e) {
    return fail(e);
  }
}
