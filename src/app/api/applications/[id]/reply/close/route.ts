import { closeReply } from "@/lib/actions";
import { ok, fail } from "@/lib/http";

export async function POST(req: Request) {
  try {
    const b = await req.json();
    await closeReply(Number(b.reply_id), String(b.note ?? ""));
    return ok({ closed: true });
  } catch (e) {
    return fail(e);
  }
}
