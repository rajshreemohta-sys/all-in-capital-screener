import { createHash } from "crypto";

export const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// Indian mobiles (+91 optional) and any international number written with a leading +.
export const PHONE_RE = /(?:\+91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b|\+\d{1,3}[\s-]?\d[\d\s-]{8,14}\d/g;
export const LINKEDIN_RE = /(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/[^\s)]+/gi;

/** Remove contact details before anything reaches a model. */
export function redactContacts(text: string): string {
  return text
    .replace(LINKEDIN_RE, "[profile link removed]")
    .replace(EMAIL_RE, "[email removed]")
    .replace(PHONE_RE, "[phone removed]");
}

/** Returns the contact-like strings found in a payload (should always be empty). */
export function findContacts(text: string, known: string[] = []): string[] {
  const hits = [...(text.match(EMAIL_RE) ?? []), ...(text.match(PHONE_RE) ?? [])];
  for (const k of known) if (k && text.toLowerCase().includes(k.toLowerCase())) hits.push(k);
  return hits;
}

export function sha256(s: string) {
  return createHash("sha256").update(s).digest("hex");
}

export function normSpace(s: string) {
  return s.replace(/\s+/g, " ").trim();
}

export function wordCount(s: string) {
  return normSpace(s).split(" ").filter(Boolean).length;
}

/** Verbatim check: the quote must appear word for word in the claim (whitespace runs collapsed). */
export function isVerbatim(quote: string, claimText: string) {
  const q = normSpace(quote);
  if (!q) return false;
  return normSpace(claimText).includes(q);
}

const UNIT: Record<string, number> = {
  cr: 1e7, crore: 1e7, crores: 1e7, crs: 1e7,
  l: 1e5, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5,
  k: 1e3, thousand: 1e3,
  m: 1e6, mn: 1e6, million: 1e6,
};

/**
 * Parse the first money amount in a string. Handles "INR 1.5 Cr", "₹38 L", "INR 2,24,99,910",
 * "USD 250,000". Returns the amount in its own currency plus a currency tag.
 */
export function parseMoney(value: unknown): { amount: number; currency: "INR" | "USD" } | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return { amount: value, currency: "INR" };
  const s = String(value);
  const re = /(INR|Rs\.?|₹|USD|US\$|\$)?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(crores?|crs?|lakhs?|lacs?|l|k|thousand|million|mn|m)?(?![a-z])/i;
  const m = s.match(re);
  if (!m) return null;
  const num = parseFloat(m[2].replace(/,/g, ""));
  if (!isFinite(num)) return null;
  const unit = m[3] ? UNIT[m[3].toLowerCase()] ?? 1 : 1;
  const cur = m[1] && /usd|\$/i.test(m[1]) ? "USD" : /usd|\$/i.test(s) && !/inr|₹|rs/i.test(s) ? "USD" : "INR";
  return { amount: num * unit, currency: cur };
}

export function parsePercents(value: unknown): number[] {
  if (value === null || value === undefined) return [];
  if (typeof value === "number") return [value];
  return [...String(value).matchAll(/(-?\d+(?:\.\d+)?)\s*%/g)].map((m) => parseFloat(m[1]));
}

/** First plain number in a value ("1,600 workers" -> 1600). */
export function parseNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return value;
  const m = String(value).match(/-?[0-9][0-9,]*(?:\.[0-9]+)?/);
  return m ? parseFloat(m[0].replace(/,/g, "")) : null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Parse "2026-07-15", "2026-07", "July 2026", "Jul 2026", "15 July 2026". Returns a UTC date. */
export function parseDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const s = String(value).trim();
  let m = s.match(/(\d{4})-(\d{2})(?:-(\d{2}))?/);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, m[3] ? +m[3] : 1));
  m = s.match(/(?:(\d{1,2})\s+)?([A-Za-z]{3,9})\.?,?\s+(\d{4})/);
  if (m) {
    const mi = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    if (mi >= 0) return new Date(Date.UTC(+m[3], mi, m[1] ? +m[1] : 1));
  }
  m = s.match(/\b(20\d{2})\b/);
  if (m) return new Date(Date.UTC(+m[1], 0, 1));
  return null;
}

export function addMonths(d: Date, months: number) {
  const r = new Date(d.getTime());
  r.setUTCMonth(r.getUTCMonth() + months);
  return r;
}

/** True when `date` is strictly older than `months` calendar months before `asOf`. */
export function olderThanMonths(date: Date, asOf: Date, months: number) {
  return date.getTime() < addMonths(asOf, -months).getTime();
}

export function todayUTC() {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()));
}

export function round1(n: number | null) {
  return n === null ? null : Math.round(n * 10) / 10;
}
