import { randomUUID } from "crypto";
import { sql } from "./db";

/**
 * Tracing. Every step and model call is written to trace_events (always), and mirrored to
 * Langfuse when LANGFUSE_PUBLIC_KEY / LANGFUSE_SECRET_KEY are set.
 */
type LfEvent = { id: string; type: string; timestamp: string; body: Record<string, unknown> };

export function langfuseEnabled() {
  return !!(process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY);
}

async function sendLangfuse(batch: LfEvent[]) {
  if (!langfuseEnabled() || !batch.length) return;
  const host = process.env.LANGFUSE_HOST || "https://cloud.langfuse.com";
  const auth = Buffer.from(`${process.env.LANGFUSE_PUBLIC_KEY}:${process.env.LANGFUSE_SECRET_KEY}`).toString("base64");
  try {
    await fetch(`${host}/api/public/ingestion`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Basic ${auth}` },
      body: JSON.stringify({ batch }),
    });
  } catch {
    /* tracing must never break scoring */
  }
}

export class Trace {
  readonly id: string;
  private pending: LfEvent[] = [];
  constructor(
    readonly name: string,
    readonly applicationId: string | null,
    readonly runId: string | null,
    readonly metadata: Record<string, unknown>,
    id?: string,
  ) {
    this.id = id ?? `tr_${randomUUID()}`;
    this.pending.push({
      id: randomUUID(),
      type: "trace-create",
      timestamp: new Date().toISOString(),
      body: { id: this.id, name, metadata: { ...metadata, application_id: applicationId, run_id: runId }, tags: [String(metadata.prompt_version ?? ""), String(metadata.rubric_version ?? "")].filter(Boolean) },
    });
  }

  /** Run a step as a span. Records input summary, output summary, duration and errors. */
  async span<T>(name: string, input: unknown, fn: () => Promise<T>, summarize?: (r: T) => unknown): Promise<T> {
    const start = new Date();
    const spanId = randomUUID();
    try {
      const r = await fn();
      await this.record(spanId, name, "span", "ok", input, summarize ? summarize(r) : r, start, new Date());
      return r;
    } catch (e) {
      await this.record(spanId, name, "span", "error", input, { error: String((e as Error).message ?? e) }, start, new Date());
      throw e;
    }
  }

  async generation(name: string, input: unknown, output: unknown, meta: Record<string, unknown>, start: Date, end: Date, status = "ok") {
    await this.record(randomUUID(), name, "generation", status, input, output, start, end, meta);
  }

  async event(name: string, data: unknown, status = "ok") {
    const now = new Date();
    await this.record(randomUUID(), name, "event", status, null, data, now, now);
  }

  private async record(id: string, name: string, kind: string, status: string, input: unknown, output: unknown, start: Date, end: Date, meta: Record<string, unknown> = {}) {
    const metadata = { ...this.metadata, ...meta };
    await sql`INSERT INTO trace_events (trace_id, application_id, run_id, name, kind, status, input, output, metadata, started_at, ended_at)
      VALUES (${this.id}, ${this.applicationId}, ${this.runId}, ${name}, ${kind}, ${status}, ${JSON.stringify(input ?? null)}, ${JSON.stringify(output ?? null)}, ${JSON.stringify(metadata)}, ${start.toISOString()}, ${end.toISOString()})`;
    const base = { id, traceId: this.id, name, startTime: start.toISOString(), endTime: end.toISOString(), input, output, metadata, level: status === "ok" ? "DEFAULT" : "ERROR" };
    if (kind === "generation") {
      this.pending.push({ id: randomUUID(), type: "generation-create", timestamp: end.toISOString(), body: { ...base, model: meta.model, usage: meta.usage } });
    } else if (kind === "span") {
      this.pending.push({ id: randomUUID(), type: "span-create", timestamp: end.toISOString(), body: base });
    } else {
      this.pending.push({ id: randomUUID(), type: "event-create", timestamp: end.toISOString(), body: base });
    }
  }

  async flush() {
    const b = this.pending;
    this.pending = [];
    await sendLangfuse(b);
  }
}
