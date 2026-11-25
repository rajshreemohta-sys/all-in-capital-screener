import { runQueueTick } from "@/lib/queue";
import { ok } from "@/lib/http";

export const maxDuration = 300;

export async function POST() {
  return ok(await runQueueTick());
}
