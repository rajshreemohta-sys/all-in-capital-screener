"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function QueueControls({ counts }: { counts: Record<string, number> }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  const waiting = (counts.pending ?? 0) + (counts.queued ?? 0);
  async function run() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch("/api/queue/run", { method: "POST" });
      const j = await r.json();
      setMsg(j.paused ? "Paused: daily limit reached" : `Processed ${j.processed?.length ?? 0}`);
    } catch (e) {
      setMsg(String(e));
    }
    setBusy(false);
    router.refresh();
  }
  return (
    <div className="btn-row">
      <span className="small muted">
        Queue: {counts.pending ?? 0} pending · {counts.queued ?? 0} queued · {counts.processing ?? 0} processing · {counts.needs_attention ?? 0} need attention
      </span>
      <button className="btn btn-secondary btn-sm" onClick={run} disabled={busy || waiting === 0}>{busy ? "Scoring up to 5…" : "Score next 5 now"}</button>
      {msg && <span className="small muted">{msg}</span>}
    </div>
  );
}
