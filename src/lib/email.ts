/**
 * Outbound email. There is exactly one recipient: OWNER_EMAIL. This function has no "to" parameter
 * on purpose, so no code path can send to a founder (founder addresses in the DB are dummy data).
 */
export function ownerEmail() {
  const e = process.env.OWNER_EMAIL;
  if (!e) throw new Error("OWNER_EMAIL is not set");
  return e;
}

export async function sendToOwner(m: { subject: string; text: string; ics?: string }) {
  const to = ownerEmail();
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false as const, to, error: "RESEND_API_KEY missing (stub: email not sent)" };
  const body: Record<string, unknown> = {
    from: process.env.RESEND_FROM || "All In Capital Screener <onboarding@resend.dev>",
    to: [to],
    subject: m.subject,
    text: m.text,
  };
  if (m.ics) body.attachments = [{ filename: "invite.ics", content: Buffer.from(m.ics).toString("base64") }];
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false as const, to, error: `Resend ${res.status}: ${JSON.stringify(data).slice(0, 300)}` };
  return { ok: true as const, to, id: data.id as string };
}

export function icsFor(slot: { starts_at: string; ends_at: string }, title: string, description: string) {
  const f = (d: string) => new Date(d).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//All In Capital//Screener//EN",
    "METHOD:REQUEST",
    "BEGIN:VEVENT",
    `UID:${f(slot.starts_at)}-${Math.random().toString(36).slice(2)}@allincapital-screener`,
    `DTSTAMP:${f(new Date().toISOString())}`,
    `DTSTART:${f(slot.starts_at)}`,
    `DTEND:${f(slot.ends_at)}`,
    `SUMMARY:${title}`,
    `DESCRIPTION:${description.replace(/\n/g, "\\n")}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}
