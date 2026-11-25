"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function RescoreButton({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <button className="btn btn-secondary btn-sm" disabled={busy} onClick={async () => {
      setBusy(true);
      await fetch(`/api/applications/${id}/process`, { method: "POST" });
      setBusy(false);
      router.refresh();
    }}>{busy ? "Scoring… (about a minute)" : "Score now"}</button>
  );
}
