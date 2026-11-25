import { createApplication, pdfToText, foundersFromForm } from "@/lib/applications";
import { inboxRows } from "@/lib/views";
import { ok, fail } from "@/lib/http";

export const maxDuration = 60;

export async function GET() {
  return ok({ applications: await inboxRows() });
}

/** New application -> saved as `pending`. Accepts multipart (deck + form PDFs) or JSON text. */
export async function POST(req: Request) {
  try {
    const ct = req.headers.get("content-type") ?? "";
    if (ct.includes("multipart/form-data")) {
      const f = await req.formData();
      const company = String(f.get("company") ?? "").trim();
      if (!company) throw new Error("Company name is required");
      const deck = f.get("deck") as File | null;
      const form = f.get("form") as File | null;
      const deckText = deck && deck.size ? await pdfToText(new Uint8Array(await deck.arrayBuffer())) : null;
      const formText = form && form.size ? await pdfToText(new Uint8Array(await form.arrayBuffer())) : null;
      if (!deckText && !formText) throw new Error("Attach the deck PDF, the form PDF, or both");
      const names = String(f.get("founders") ?? "").split(/\n|,/).map((s) => s.trim()).filter(Boolean);
      const founders = names.length ? names.map((n) => ({ name: n })) : foundersFromForm(formText ?? "");
      const r = await createApplication({ company, deckText, formText, screeningReplies: String(f.get("screening_replies") ?? "") || null, founders });
      return ok(r, 201);
    }
    const b = await req.json();
    if (!b.company) throw new Error("company is required");
    if (!b.deck_text && !b.form_text) throw new Error("deck_text or form_text is required");
    const r = await createApplication({
      company: b.company, deckText: b.deck_text ?? null, formText: b.form_text ?? null, screeningReplies: b.screening_replies ?? null,
      founders: b.founders ?? foundersFromForm(b.form_text ?? ""), origin: b.origin ?? "inbound", skipWeb: !!b.skip_web, excludePortfolio: b.exclude_portfolio ?? null,
    });
    return ok(r, 201);
  } catch (e) {
    return fail(e);
  }
}
