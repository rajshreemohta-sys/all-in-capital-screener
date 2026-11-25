import { sql } from "./db";
import { getRubric } from "./rubric";
import { getPrompts, fill } from "./prompts";
import { callModel } from "./gemini";
import { Trace } from "./trace";
import { emailSchema, replySchema } from "./schemas";
import { sendToOwner, icsFor, ownerEmail } from "./email";
import { bookSlot, freeSlots, matchSlot, offerTwo, slotLabel, type Slot } from "./slots";
import { redactContacts } from "./text";

/** Everything here is triggered by a human click. Nothing in this file runs on a schedule. */

const OUTCOMES = ["take_call", "hold", "pass_for_now"] as const;
export type HumanOutcome = (typeof OUTCOMES)[number];

async function latestRun(appId: string) {
  const r = await sql`SELECT r.* FROM applications a JOIN runs r ON r.id = a.latest_run_id WHERE a.id = ${appId}`;
  return r[0] ?? null;
}

async function nextCorrectionId() {
  const n = (await sql`SELECT nextval('correction_seq')::int AS n`)[0].n as number;
  return `COR-${String(n).padStart(4, "0")}`;
}

export async function decide(appId: string, outcome: string, reason: string, by = "Riya") {
  if (!OUTCOMES.includes(outcome as HumanOutcome)) throw new Error("Unknown outcome");
  if (!reason || !reason.trim()) throw new Error("A one-line reason is required");
  const app = (await sql`SELECT id, company FROM applications WHERE id = ${appId}`)[0];
  if (!app) throw new Error("Application not found");
  const run = await latestRun(appId);
  const suggested = run?.outcome?.suggested_call ?? null;
  let correctionId: string | null = null;
  if (suggested && suggested !== outcome) {
    correctionId = await nextCorrectionId();
    const sector = run?.gemini_b?.sector?.value ?? run?.facts?.sector_selected?.value ?? null;
    const summary = String(run?.facts?.company_name?.value ?? app.company);
    await sql`INSERT INTO corrections (id, source, application_id, company, sector, system_value, human_value, reason, summary)
      VALUES (${correctionId}, 'human_outcome', ${appId}, ${app.company}, ${sector}, ${suggested}, ${outcome}, ${reason.trim()}, ${summary})`;
  }
  const d = await sql`INSERT INTO decisions (application_id, run_id, suggested, outcome, reason, decided_by, correction_id) VALUES (${appId}, ${run?.id ?? null}, ${suggested}, ${outcome}, ${reason.trim()}, ${by}, ${correctionId}) RETURNING *`;
  return { decision: d[0], correctionId };
}

export async function overrideCriterion(appId: string, criterionId: number, score: number, reason: string, by = "Riya") {
  if (!reason || !reason.trim()) throw new Error("A reason is required");
  if (!(score >= 0 && score <= 10)) throw new Error("Score must be 0 to 10");
  const app = (await sql`SELECT id, company FROM applications WHERE id = ${appId}`)[0];
  const run = await latestRun(appId);
  const crit = run?.scores?.criteria?.find((c: { id: number }) => c.id === criterionId);
  const correctionId = await nextCorrectionId();
  const sector = run?.gemini_b?.sector?.value ?? null;
  await sql`INSERT INTO corrections (id, source, application_id, company, sector, criterion_id, system_value, human_value, reason, summary)
    VALUES (${correctionId}, 'human_criterion', ${appId}, ${app.company}, ${sector}, ${criterionId}, ${crit?.score === null || crit?.score === undefined ? "not scored" : String(crit.score)}, ${String(score)}, ${reason.trim()}, ${`criterion ${criterionId} (${crit?.key ?? "?"})`})`;
  const o = await sql`INSERT INTO criterion_overrides (application_id, run_id, criterion_id, system_score, human_score, reason, decided_by, correction_id)
    VALUES (${appId}, ${run?.id ?? null}, ${criterionId}, ${crit?.score ?? null}, ${score}, ${reason.trim()}, ${by}, ${correctionId}) RETURNING *`;
  return { override: o[0], correctionId };
}

async function hasTakeCall(appId: string) {
  const d = await sql`SELECT outcome FROM decisions WHERE application_id = ${appId} ORDER BY created_at DESC LIMIT 1`;
  return d[0]?.outcome === "take_call";
}

/** Call C. Only after a human clicked "Take the call". */
export async function draftFirstEmail(appId: string) {
  if (!(await hasTakeCall(appId))) throw new Error('Draft is available only after a human picks "Take the call"');
  const app = (await sql`SELECT * FROM applications WHERE id = ${appId}`)[0];
  const run = await latestRun(appId);
  const rubric = await getRubric(run?.rubric_version);
  const prompts = await getPrompts(run?.prompt_version);
  const founders = await sql`SELECT name, role, email, phone FROM founders WHERE application_id = ${appId} ORDER BY id`;
  const slots = await offerTwo();
  const slotText = slots.map(slotLabel).join(" or ");
  const deeptech = run?.gemini_b?.company_type === "deeptech" || run?.gemini_b?.sector?.value === "deeptech";
  // Facts provided = verified "yes" quotes only (plus company basics). No contact details.
  const yes = (run?.checks ?? []).filter((c: { answer: string }) => c.answer === "yes").slice(0, 8).map((c: { quote: string; check_id: string }) => `- ${c.quote} [check ${c.check_id}]`);
  const facts = [
    `Company: ${app.company}`,
    `Founder ID: ${app.founder_id}`,
    `Founder first name(s): ${founders.map((f) => String(f.name).replace(/^Dr\.?\s+/, "").split(" ")[0]).join(", ") || "unknown"}`,
    `Sector: ${run?.gemini_b?.sector?.value ?? run?.facts?.sector_selected?.value ?? "unknown"}`,
    `City: ${run?.facts?.city?.value ?? "unknown"}`,
    `Verified facts:\n${yes.join("\n") || "- (none)"}`,
  ].join("\n");
  const system = fill(prompts.emailSystem, { SLOTS: slotText });
  const trace = new Trace("first-email-draft", appId, run?.id ?? null, { prompt_version: prompts.version, rubric_version: rubric.version, call: "C" });
  const r = await callModel({
    call: "C", system, user: redactContacts(`${facts}\nDeeptech: ${deeptech ? "yes" : "no"}\nSlots to offer: ${slotText}`), schema: emailSchema, thinking: "low",
    applicationId: appId, runId: run?.id, promptVersion: prompts.version, rubricVersion: rubric.version, usdInr: rubric.config.usd_inr_rate,
    knownContacts: founders.flatMap((f) => [f.email, f.phone]).filter(Boolean), trace,
  });
  await trace.flush();
  const out = r.json as { subject: string; body: string };
  const e = await sql`INSERT INTO emails (application_id, kind, subject, draft_body, final_body, status, offered_slot_ids) VALUES (${appId}, 'first', ${out.subject}, ${out.body}, ${out.body}, 'draft', ${slots.map((s) => s.id)}) RETURNING *`;
  return e[0];
}

/** Riya clicks Send. Goes to OWNER_EMAIL only. */
export async function sendEmail(emailId: number, subject: string, body: string) {
  const e = (await sql`SELECT * FROM emails WHERE id = ${emailId}`)[0];
  if (!e) throw new Error("Email not found");
  if (e.status === "sent") throw new Error("Already sent");
  const app = (await sql`SELECT founder_id, company FROM applications WHERE id = ${e.application_id}`)[0];
  const banner = `[Screener test send. In production this would go to the founder of ${app.company} (${app.founder_id}). Delivered only to the fund owner's inbox.]\n\n`;
  const res = await sendToOwner({ subject, text: banner + body });
  await sql`UPDATE emails SET subject = ${subject}, final_body = ${body}, to_email = ${res.to}, status = ${res.ok ? "sent" : "failed"}, provider_id = ${res.ok ? res.id : null}, error = ${res.ok ? null : res.error}, sent_at = ${res.ok ? new Date().toISOString() : null} WHERE id = ${emailId}`;
  return { ...res };
}

export const SIMULATED_REPLIES: Record<string, (offered: Slot[], alt: Slot | null) => string> = {
  interested: (o) => `Thanks Riya, happy to talk. ${o[0] ? slotLabel(o[0]).replace(" IST", "") : "Your first slot"} works for me.`,
  not_interested: () => "Thanks for reaching out, but we have closed our round and are not taking new investors right now.",
  counter: (_o, alt) => `Neither of those works for me, sorry. Could we do ${alt ? slotLabel(alt).replace(" IST", "") : "next Thursday at 4 pm"} instead?`,
  ambiguous: () => "Interesting, maybe next quarter once we have more numbers? Let's see.",
};

/** Simulate a founder reply (human click), classify it with call D, then propose the next step. */
export async function simulateReply(appId: string, kind: string, customText?: string) {
  const first = (await sql`SELECT * FROM emails WHERE application_id = ${appId} AND kind = 'first' AND status = 'sent' ORDER BY id DESC LIMIT 1`)[0];
  if (!first) throw new Error("Send the first email before simulating a reply");
  const offered = (await sql`SELECT * FROM riya_slots WHERE id = ANY(${first.offered_slot_ids ?? []}) ORDER BY starts_at`) as Slot[];
  const free = await freeSlots(60);
  const alt = free.find((s) => !offered.some((o) => o.id === s.id) && new Date(s.starts_at).getUTCDay() === 4) ?? free.find((s) => !offered.some((o) => o.id === s.id)) ?? null;
  const text = (customText && customText.trim()) || (SIMULATED_REPLIES[kind] ?? SIMULATED_REPLIES.ambiguous)(offered, alt);
  const run = await latestRun(appId);
  const prompts = await getPrompts(run?.prompt_version);
  const rubric = await getRubric(run?.rubric_version);
  const trace = new Trace("reply-classification", appId, run?.id ?? null, { prompt_version: prompts.version, call: "D" });
  const r = await callModel({ call: "D", system: prompts.replySystem, user: redactContacts(`Founder reply:\n"""${text}"""`), schema: replySchema, thinking: "low",
    applicationId: appId, runId: run?.id, promptVersion: prompts.version, rubricVersion: rubric.version, usdInr: rubric.config.usd_inr_rate, trace });
  await trace.flush();
  const out = r.json as { label: string; proposed_time: string | null; quote: string | null };
  let state = "needs_human";
  let resolution = "";
  let proposedSlot: Slot | null = null;
  if (out.label === "interested") {
    proposedSlot = matchSlot(out.proposed_time ?? out.quote ?? text, offered) ?? matchSlot(text, offered) ?? offered[0] ?? null;
    state = proposedSlot ? "ready_to_book" : "needs_human";
    resolution = proposedSlot ? `Founder accepted. Proposed booking: ${slotLabel(proposedSlot)}` : "Interested, but no slot could be matched";
  } else if (out.label === "counter_proposal") {
    proposedSlot = matchSlot(out.proposed_time, free) ?? matchSlot(text, free);
    state = proposedSlot ? "ready_to_book" : "needs_human";
    resolution = proposedSlot ? `Counter-proposal matches a free Tuesday/Thursday slot: ${slotLabel(proposedSlot)}` : `Counter-proposal "${out.proposed_time ?? ""}" does not match a free Tuesday/Thursday afternoon slot. Pick one by hand.`;
  } else if (out.label === "not_interested") {
    state = "closed";
    resolution = "Founder is not interested. No email sent.";
  } else {
    state = "needs_human";
    resolution = "Ambiguous reply. A human decides the next step.";
  }
  const row = await sql`INSERT INTO replies (application_id, text, label, proposed_time, quote, state, resolution) VALUES (${appId}, ${text}, ${out.label}, ${out.proposed_time}, ${out.quote}, ${state}, ${resolution}) RETURNING *`;
  return { reply: row[0], proposedSlot };
}

/** Riya clicks "Book and send confirmation". */
export async function bookAndConfirm(appId: string, slotId: number, replyId: number | null) {
  const slot = await bookSlot(slotId, appId);
  if (!slot) throw new Error("That slot is no longer free");
  const app = (await sql`SELECT * FROM applications WHERE id = ${appId}`)[0];
  const run = await latestRun(appId);
  const founders = await sql`SELECT name FROM founders WHERE application_id = ${appId} ORDER BY id`;
  const deeptech = run?.gemini_b?.company_type === "deeptech";
  const label = slotLabel(slot);
  const subject = `Confirmed: All In Capital x ${app.company}, ${label}`;
  const body = [
    `Hi ${founders.map((f) => String(f.name).replace(/^Dr\.?\s+/, "").split(" ")[0]).join(" and ") || "there"},`,
    "",
    `Confirming our 30-minute call on ${label}. A calendar invite is attached.`,
    deeptech ? "Our partner Aditya will join us for the technical part." : "",
    "",
    "Riya / All In Capital",
  ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
  const banner = `[Screener test send. In production this would go to the founder of ${app.company} (${app.founder_id}). Delivered only to ${ownerEmail()}.]\n\n`;
  const ics = icsFor(slot, `All In Capital x ${app.company}`, `30-minute intro call. Founder ID ${app.founder_id}.`);
  const res = await sendToOwner({ subject, text: banner + body, ics });
  await sql`INSERT INTO emails (application_id, kind, subject, draft_body, final_body, to_email, status, provider_id, error, sent_at, offered_slot_ids)
    VALUES (${appId}, 'confirmation', ${subject}, ${body}, ${body}, ${res.to}, ${res.ok ? "sent" : "failed"}, ${res.ok ? res.id : null}, ${res.ok ? null : res.error}, ${res.ok ? new Date().toISOString() : null}, ${[slot.id]})`;
  if (replyId) await sql`UPDATE replies SET state = 'booked', resolution = ${`Booked ${label}; confirmation ${res.ok ? "sent" : "failed"}`} WHERE id = ${replyId}`;
  return { slot, label, email: res };
}

export async function closeReply(replyId: number, note: string) {
  await sql`UPDATE replies SET state = 'closed', resolution = ${note || "Closed by a human"} WHERE id = ${replyId}`;
}
