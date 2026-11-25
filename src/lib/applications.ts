import { sql } from "./db";
import { sha256 } from "./text";

export interface NewApplication {
  company: string;
  deckText?: string | null;
  formText?: string | null;
  screeningReplies?: string | null;
  founders?: { name: string; role?: string; email?: string; phone?: string }[];
  origin?: string;
  skipWeb?: boolean;
  excludePortfolio?: string | null;
}

/** Save a new application as `pending`. The queue picks it up; nothing is scored inline. */
export async function createApplication(a: NewApplication) {
  const seq = (await sql`SELECT nextval('app_seq')::int AS n`)[0].n as number;
  const id = `APP-${String(seq).padStart(4, "0")}`;
  const founderId = `FND-${String(seq).padStart(4, "0")}`;
  const inputHash = sha256([a.company.trim(), a.formText ?? "", a.deckText ?? "", a.screeningReplies ?? ""].join("␞"));
  await sql`INSERT INTO applications (id, founder_id, company, origin, status, status_reason, deck_text, form_text, screening_replies, input_hash, skip_web, exclude_portfolio)
    VALUES (${id}, ${founderId}, ${a.company.trim()}, ${a.origin ?? "inbound"}, 'pending', 'Waiting in queue', ${a.deckText ?? null}, ${a.formText ?? null}, ${a.screeningReplies ?? null}, ${inputHash}, ${!!a.skipWeb}, ${a.excludePortfolio ?? null})`;
  let i = 0;
  for (const f of a.founders ?? []) {
    i++;
    await sql`INSERT INTO founders (id, founder_id, application_id, name, role, email, phone) VALUES (${`${founderId}-${i}`}, ${founderId}, ${id}, ${f.name}, ${f.role ?? null}, ${f.email ?? null}, ${f.phone ?? null})`;
  }
  return { id, founderId };
}

export async function pdfToText(buf: Uint8Array): Promise<string> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(buf);
  const { text } = await extractText(pdf, { mergePages: false });
  return (text as string[]).map((t, i) => `--- page ${i + 1} ---\n${t}`).join("\n");
}

/** Best-effort founder names from a form ("Founder 1  Name, Role. ..."). Used for the founders table only. */
export function foundersFromForm(formText: string) {
  const out: { name: string; role?: string }[] = [];
  for (const m of formText.matchAll(/^Founder(?: \d)?\s+(?:Name:\s*)?([A-Z][A-Za-z.]+(?: [A-Z][A-Za-z.]*){0,3})(?:,\s*([A-Za-z ]+?)[.\n])?/gm)) {
    if (!out.some((o) => o.name === m[1])) out.push({ name: m[1].trim(), role: m[2]?.trim() });
  }
  return out;
}
