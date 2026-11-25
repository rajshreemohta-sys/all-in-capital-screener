const GATE: Record<string, { cls: string; ico: string; word: string }> = {
  clear: { cls: "st-clear", ico: "✓", word: "Clear" },
  flag: { cls: "st-flag", ico: "⚑", word: "Flag" },
  insufficient_info: { cls: "st-info", ico: "?", word: "Insufficient info" },
};
export function GatePill({ status }: { status: string }) {
  const g = GATE[status] ?? { cls: "st-neutral", ico: "·", word: status };
  return <span className={`pill ${g.cls}`}><span className="ico" aria-hidden>{g.ico}</span>{g.word}</span>;
}

const ANS: Record<string, { cls: string; ico: string; word: string }> = {
  yes: { cls: "st-clear", ico: "✓", word: "Yes" },
  no: { cls: "st-flag", ico: "✕", word: "No" },
  not_found: { cls: "st-info", ico: "?", word: "Not found" },
  "n/a": { cls: "st-neutral", ico: "–", word: "n/a" },
};
export function AnswerPill({ answer }: { answer: string }) {
  const a = ANS[answer] ?? { cls: "st-neutral", ico: "·", word: answer };
  return <span className={`pill ans ${a.cls}`}><span className="ico" aria-hidden>{a.ico}</span>{a.word}</span>;
}

const CALL: Record<string, { ico: string; word: string }> = {
  take_call: { ico: "☎", word: "Take the call" },
  hold: { ico: "❚❚", word: "Hold" },
  pass_for_now: { ico: "→", word: "Pass for now" },
};
export function CallPill({ call, prefix }: { call: string | null | undefined; prefix?: string }) {
  if (!call) return <span className="pill st-neutral">—</span>;
  const c = CALL[call] ?? { ico: "·", word: call };
  return <span className={`pill call-${call}`}><span className="ico" aria-hidden>{c.ico}</span>{prefix ? `${prefix} ` : ""}{c.word}</span>;
}

const APP: Record<string, { cls: string; ico: string; word: string }> = {
  pending: { cls: "st-neutral", ico: "…", word: "Pending" },
  processing: { cls: "st-info", ico: "⟳", word: "Processing" },
  queued: { cls: "st-info", ico: "⏸", word: "Queued" },
  scored: { cls: "st-clear", ico: "✓", word: "Scored" },
  needs_attention: { cls: "st-flag", ico: "!", word: "Needs attention" },
};
export function AppStatusPill({ status }: { status: string }) {
  const a = APP[status] ?? { cls: "st-neutral", ico: "·", word: status };
  return <span className={`pill ${a.cls}`}><span className="ico" aria-hidden>{a.ico}</span>{a.word}</span>;
}

export function fmtScore(n: number | null | undefined) {
  return n === null || n === undefined ? "—" : (Math.round(n * 10) / 10).toFixed(1);
}
