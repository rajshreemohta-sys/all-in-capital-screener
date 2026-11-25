import { freeSlots } from "@/lib/slots";
import { ok } from "@/lib/http";

export async function GET() {
  return ok({ slots: await freeSlots(40) });
}
