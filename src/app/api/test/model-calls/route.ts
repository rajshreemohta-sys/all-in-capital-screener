import { sql } from "@/lib/db";
import { findContacts } from "@/lib/text";
import { ok } from "@/lib/http";

/** Test harness hook: scans every prompt sent for an application for contact details. */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("application_id");
  const calls = id
    ? await sql`SELECT id, call, status, contact_scan, request_text FROM model_calls WHERE application_id = ${id} ORDER BY id`
    : await sql`SELECT id, call, status, contact_scan, request_text FROM model_calls ORDER BY id`;
  const founders = id ? await sql`SELECT email, phone FROM founders WHERE application_id = ${id}` : await sql`SELECT email, phone FROM founders`;
  const known = founders.flatMap((f) => [f.email, f.phone]).filter(Boolean) as string[];
  const leaks = calls.filter((c) => c.request_text && findContacts(c.request_text, known).length).map((c) => ({ id: c.id, call: c.call }));
  const emails = await sql`SELECT DISTINCT to_email FROM emails WHERE status = 'sent'`;
  return ok({ calls: calls.length, blocked: calls.filter((c) => c.contact_scan === "blocked").length, leaks, sent_to: emails.map((e) => e.to_email) });
}
