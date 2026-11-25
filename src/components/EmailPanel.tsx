"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type Email = { id: number; kind: string; subject: string; draft_body: string | null; final_body: string | null; status: string; to_email: string | null; error: string | null; sent_at: string | null };
type Reply = { id: number; text: string; label: string | null; proposed_time: string | null; quote: string | null; state: string; resolution: string | null };
type Slot = { id: number; starts_at: string };

const fmt = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }) + " IST";

export function EmailPanel({ id, emails, replies, booked }: { id: string; emails: Email[]; replies: Reply[]; booked: Slot[] }) {
  const router = useRouter();
  const first = emails.find((e) => e.kind === "first");
  const [subject, setSubject] = useState(first?.subject ?? "");
  const [body, setBody] = useState(first?.final_body ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [custom, setCustom] = useState("");
  const [proposal, setProposal] = useState<{ replyId: number; slot: Slot | null; free: Slot[] } | null>(null);
  const [manualSlot, setManualSlot] = useState<string>("");

  async function post(path: string, payload: unknown, key: string) {
    setBusy(key);
    setErr(null);
    const r = await fetch(`/api/applications/${id}/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload ?? {}) });
    const j = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) {
      setErr(j.error ?? `Failed (${r.status})`);
      return null;
    }
    return j;
  }

  const openReply = replies.find((r) => r.state === "ready_to_book" || r.state === "needs_human");

  return (
    <section className="card">
      <h2>First email and scheduling</h2>
      <p className="small muted">Drafted by Gemini from verified facts only. You edit and send. Every email goes to the owner&apos;s inbox only, never to a founder.</p>
      {err && <div className="banner st-flag" role="alert"><span aria-hidden>!</span><div>{err}</div></div>}

      {!first && (
        <button className="btn btn-primary" disabled={!!busy} onClick={async () => {
          const j = await post("email/draft", {}, "draft");
          if (j) { setSubject(j.email.subject); setBody(j.email.final_body); router.refresh(); }
        }}>{busy === "draft" ? "Drafting…" : "Draft first email"}</button>
      )}

      {first && (
        <div>
          <label className="field"><span>Subject</span><input type="text" value={subject} disabled={first.status === "sent"} onChange={(e) => setSubject(e.target.value)} /></label>
          <label className="field"><span>Body ({body.trim().split(/\s+/).filter(Boolean).length} words; the prompt asks for under 120)</span><textarea rows={9} value={body} disabled={first.status === "sent"} onChange={(e) => setBody(e.target.value)} /></label>
          {first.status === "sent" ? (
            <p className="small"><span className="pill st-clear"><span className="ico" aria-hidden>✓</span>Sent</span> to {first.to_email} on {first.sent_at ? new Date(first.sent_at).toLocaleString("en-GB", { timeZone: "Asia/Kolkata" }) : ""}</p>
          ) : (
            <div className="btn-row">
              <button className="btn btn-primary" disabled={!!busy || !subject.trim() || !body.trim()} onClick={async () => {
                const j = await post("email/send", { email_id: first.id, subject, body }, "send");
                if (j) router.refresh();
              }}>{busy === "send" ? "Sending…" : "Send (to owner inbox)"}</button>
              {first.status === "failed" && <span className="error">Last send failed: {first.error}</span>}
            </div>
          )}
        </div>
      )}

      {first?.status === "sent" && (
        <div style={{ marginTop: 24 }}>
          <h3 style={{ marginBottom: 8 }}>Simulate founder reply</h3>
          <p className="small muted">Gemini (call D) classifies the reply. Ambiguous replies come to you. Bookings use Riya&apos;s Tuesday and Thursday afternoon slots and only happen when you click.</p>
          <div className="btn-row">
            {[["interested", "Interested"], ["not_interested", "Not interested"], ["counter", "Counter-propose a time"], ["ambiguous", "Ambiguous"]].map(([k, l]) => (
              <button key={k} className="btn btn-secondary btn-sm" disabled={!!busy} onClick={async () => {
                const j = await post("reply", { kind: k }, k);
                if (j) { setProposal({ replyId: j.reply.id, slot: j.proposedSlot, free: j.free ?? [] }); router.refresh(); }
              }}>{busy === k ? "Classifying…" : l}</button>
            ))}
          </div>
          <div className="btn-row" style={{ marginTop: 8 }}>
            <input type="text" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Or type a reply, e.g. Could we do Thursday 10 Dec at 3:30 pm?" style={{ flex: 1, minWidth: 220 }} />
            <button className="btn btn-secondary btn-sm" disabled={!!busy || !custom.trim()} onClick={async () => {
              const j = await post("reply", { kind: "custom", text: custom }, "custom");
              if (j) { setProposal({ replyId: j.reply.id, slot: j.proposedSlot, free: j.free ?? [] }); setCustom(""); router.refresh(); }
            }}>Classify</button>
          </div>
        </div>
      )}

      {openReply && (
        <div className="card" style={{ background: "var(--aic-surface-2)", marginTop: 16, padding: 16 }}>
          <p className="small"><strong>Reply:</strong> “{openReply.text}”</p>
          <p className="small"><strong>Classified:</strong> {openReply.label}{openReply.proposed_time ? ` · proposed: ${openReply.proposed_time}` : ""}</p>
          <p className="small">{openReply.resolution}</p>
          {proposal?.replyId === openReply.id && proposal.slot && (
            <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={async () => {
              const j = await post("book", { slot_id: proposal.slot!.id, reply_id: openReply.id }, "book");
              if (j) { setProposal(null); router.refresh(); }
            }}>{busy === "book" ? "Booking…" : `Book ${fmt(proposal.slot.starts_at)} and send confirmation`}</button>
          )}
          {(!proposal || proposal.replyId !== openReply.id || !proposal.slot) && (
            <ManualBook id={id} replyId={openReply.id} busy={!!busy} value={manualSlot} setValue={setManualSlot} post={post} onDone={() => router.refresh()} />
          )}
        </div>
      )}

      {replies.length > 0 && (
        <div className="table-wrap" style={{ marginTop: 16 }}>
          <table className="data">
            <thead><tr><th>Reply</th><th>Label</th><th>State</th><th>Outcome</th></tr></thead>
            <tbody>{replies.map((r) => <tr key={r.id}><td className="small">{r.text}</td><td className="small">{r.label}</td><td className="small">{r.state.replace(/_/g, " ")}</td><td className="small">{r.resolution}</td></tr>)}</tbody>
          </table>
        </div>
      )}

      {booked.length > 0 && <p className="small" style={{ marginTop: 12 }}><span className="pill st-clear"><span className="ico" aria-hidden>✓</span>Booked</span> {booked.map((b) => fmt(b.starts_at)).join(", ")}</p>}
      {emails.filter((e) => e.kind === "confirmation").map((e) => <p key={e.id} className="xs muted">Confirmation “{e.subject}” {e.status} to {e.to_email}{e.error ? `: ${e.error}` : ""}</p>)}
    </section>
  );
}

function ManualBook({ id, replyId, busy, value, setValue, post, onDone }: { id: string; replyId: number; busy: boolean; value: string; setValue: (v: string) => void; post: (p: string, b: unknown, k: string) => Promise<unknown>; onDone: () => void }) {
  const [slots, setSlots] = useState<Slot[] | null>(null);
  return (
    <div className="btn-row" style={{ marginTop: 8 }}>
      {!slots ? (
        <button className="btn btn-secondary btn-sm" onClick={async () => setSlots((await (await fetch(`/api/slots`)).json()).slots)}>Pick a slot by hand</button>
      ) : (
        <>
          <select value={value} onChange={(e) => setValue(e.target.value)} style={{ maxWidth: 360 }}>
            <option value="">Choose a free Tuesday / Thursday slot</option>
            {slots.map((s) => <option key={s.id} value={s.id}>{fmt(s.starts_at)}</option>)}
          </select>
          <button className="btn btn-primary btn-sm" disabled={busy || !value} onClick={async () => { if (await post("book", { slot_id: Number(value), reply_id: replyId }, "book")) onDone(); }}>Book and send confirmation</button>
        </>
      )}
      <button className="btn btn-ghost" disabled={busy} onClick={async () => { if (await post("reply/close", { reply_id: replyId, note: "Closed by Riya" }, "close")) onDone(); }}>Close without booking</button>
      <span className="xs muted">{id}</span>
    </div>
  );
}
