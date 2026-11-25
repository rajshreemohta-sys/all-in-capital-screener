"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function NewApplication() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const r = await fetch("/api/applications", { method: "POST", body: new FormData(e.currentTarget) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) return setErr(j.error ?? "Failed");
    router.push(`/applications/${j.id}`);
  }
  return (
    <main className="page" style={{ maxWidth: 820 }}>
      <div className="page-title"><div><span className="eyebrow">Intake</span><h1>New application</h1><p>Upload the founder&apos;s deck and form. It is saved as pending and scored by the queue, 5 a minute.</p></div></div>
      <form className="card" onSubmit={submit}>
        <label className="field"><span>Company name</span><input type="text" name="company" required /></label>
        <div className="grid-2">
          <label className="field"><span>Deck (PDF)</span><input type="file" name="deck" accept="application/pdf" /></label>
          <label className="field"><span>Application form (PDF)</span><input type="file" name="form" accept="application/pdf" /></label>
        </div>
        <label className="field"><span>Founder names (optional, one per line)</span><textarea name="founders" rows={2} placeholder="Read from the form if left empty" /></label>
        <label className="field"><span>Screening replies (optional)</span><textarea name="screening_replies" rows={4} placeholder="Paste the founder's written answers to our follow-up questions. Without these, criterion 9 (conduct under pushback) is deferred to the call." /></label>
        <p className="hint">Emails and phone numbers are stripped before any text reaches a model. The founder is referred to by founder ID.</p>
        <div className="btn-row"><button className="btn btn-primary" disabled={busy}>{busy ? "Reading PDFs…" : "Add to queue"}</button>{err && <span className="error">{err}</span>}</div>
      </form>
    </main>
  );
}
