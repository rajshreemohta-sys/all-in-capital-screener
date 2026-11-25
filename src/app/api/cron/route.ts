import { runQueueTick } from "@/lib/queue";
import { ok, fail } from "@/lib/http";

export const maxDuration = 300;

/** Vercel cron: scores up to 5 applications per tick. Protected by CRON_SECRET. */
export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return fail("Unauthorized", 401);
  return ok(await runQueueTick());
}
