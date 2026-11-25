import { sql } from "@/lib/db";
import { currentPromptVersion } from "@/lib/prompts";
import { currentRubricVersion } from "@/lib/rubric";
import { gatewayName, isPaused, modelName } from "@/lib/gemini";
import { langfuseEnabled } from "@/lib/trace";
import { ok } from "@/lib/http";

export async function GET() {
  const [counts, pause] = await Promise.all([sql`SELECT status, count(*)::int n FROM applications GROUP BY status`, isPaused()]);
  return ok({
    rubric_version: await currentRubricVersion(),
    prompt_version: await currentPromptVersion(),
    model: modelName(),
    gateway: gatewayName(),
    langfuse: langfuseEnabled(),
    resend: !!process.env.RESEND_API_KEY,
    owner_email_set: !!process.env.OWNER_EMAIL,
    daily_limit: pause,
    counts,
  });
}
