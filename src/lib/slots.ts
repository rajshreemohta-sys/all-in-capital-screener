import { sql } from "./db";

export interface Slot {
  id: number;
  starts_at: string;
  ends_at: string;
  booked_application_id: string | null;
}

const IST = "Asia/Kolkata";

export function slotLabel(s: { starts_at: string }) {
  const d = new Date(s.starts_at);
  const day = d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: IST });
  const time = d.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: IST }).replace(" ", " ");
  return `${day}, ${time} IST`;
}

export async function freeSlots(limit = 40, after?: Date): Promise<Slot[]> {
  const from = (after ?? new Date(Date.now() + 18 * 3600_000)).toISOString(); // at least ~a day's notice
  return (await sql`SELECT id, starts_at, ends_at, booked_application_id FROM riya_slots WHERE booked_application_id IS NULL AND starts_at > ${from} ORDER BY starts_at LIMIT ${limit}`) as Slot[];
}

/** Two named slots on different days (one Tuesday, one Thursday where possible). */
export async function offerTwo(): Promise<Slot[]> {
  const free = await freeSlots(60);
  if (!free.length) return [];
  const first = free[0];
  const firstDay = new Date(first.starts_at).toLocaleDateString("en-GB", { timeZone: IST });
  const second = free.find((s) => new Date(s.starts_at).toLocaleDateString("en-GB", { timeZone: IST }) !== firstDay) ?? free[1];
  return [first, second].filter(Boolean);
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

function istParts(iso: string) {
  const d = new Date(new Date(iso).getTime() + 5.5 * 3600_000);
  return { dow: d.getUTCDay(), day: d.getUTCDate(), month: d.getUTCMonth(), minutes: d.getUTCHours() * 60 + d.getUTCMinutes() };
}

/**
 * Match a proposed time written by a founder ("Thursday 10 Dec at 4pm", "Tue 3:30 pm") to a slot.
 * Code does this, not the model. Returns null when nothing matches exactly.
 */
export function matchSlot(text: string | null, slots: Slot[]): Slot | null {
  if (!text) return null;
  const t = text.toLowerCase();
  const wd = WEEKDAYS.findIndex((w) => new RegExp(`\\b${w.slice(0, 3)}(${w.slice(3)})?\\b`).test(t));
  const dm = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/) || t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/);
  let day: number | null = null, month: number | null = null;
  if (dm) {
    if (/^\d/.test(dm[1])) { day = +dm[1]; month = MONTHS.findIndex((m) => m.startsWith(dm[2])); }
    else { day = +dm[2]; month = MONTHS.findIndex((m) => m.startsWith(dm[1])); }
  }
  const tm = t.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/) || t.match(/\b(\d{1,2})[:.](\d{2})\b/);
  let minutes: number | null = null;
  if (tm) {
    let h = +tm[1];
    const m = tm[2] ? +tm[2] : 0;
    const ap = tm[3];
    if (ap === "pm" && h < 12) h += 12;
    if (ap === "am" && h === 12) h = 0;
    if (!ap && h < 8) h += 12; // "4:00" in a meeting context means afternoon
    minutes = h * 60 + m;
  }
  if (minutes === null) return null;
  const candidates = slots.filter((s) => {
    const p = istParts(s.starts_at);
    if (p.minutes !== minutes) return false;
    if (day !== null && month !== null) return p.day === day && p.month === month;
    if (wd >= 0) return p.dow === wd;
    return false;
  });
  return candidates[0] ?? null;
}

export async function bookSlot(slotId: number, applicationId: string) {
  const r = await sql`UPDATE riya_slots SET booked_application_id = ${applicationId}, booked_at = now() WHERE id = ${slotId} AND booked_application_id IS NULL RETURNING *`;
  return (r[0] as Slot) ?? null;
}
