import { sql } from "./db";
import { findContacts } from "./text";
import type { Trace } from "./trace";

export class DailyLimitError extends Error {
  constructor(spent: number, limit: number) {
    super(`Daily spend limit reached: INR ${spent.toFixed(2)} of INR ${limit}. Scoring is paused.`);
  }
}
export class ContactLeakError extends Error {}
export class ModelError extends Error {
  constructor(msg: string, readonly retriable: boolean) {
    super(msg);
  }
}

export function modelName() {
  return process.env.GEMINI_MODEL || "gemini-3.8-flash";
}
export function gatewayName() {
  return process.env.PORTKEY_API_KEY ? "portkey" : "direct";
}

export function dailyLimitInr() {
  const v = parseFloat(process.env.DAILY_LIMIT_INR ?? "");
  return isFinite(v) && v > 0 ? v : 500;
}

/** Start of today in India (the fund's working day), as UTC ISO. */
export function istDayStart(d = new Date()) {
  const ist = new Date(d.getTime() + 5.5 * 3600_000);
  const start = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 5.5 * 3600_000;
  return new Date(start).toISOString();
}

export async function spentTodayInr() {
  const r = await sql`SELECT COALESCE(SUM(cost_inr),0)::float AS s FROM model_calls WHERE created_at >= ${istDayStart()}`;
  return r[0].s as number;
}

export async function isPaused() {
  const spent = await spentTodayInr();
  return { paused: spent >= dailyLimitInr(), spent, limit: dailyLimitInr() };
}

function price() {
  const inUsd = parseFloat(process.env.GEMINI_PRICE_IN_USD_PER_M ?? "0.30");
  const outUsd = parseFloat(process.env.GEMINI_PRICE_OUT_USD_PER_M ?? "2.50");
  const searchUsd = parseFloat(process.env.GEMINI_SEARCH_USD_PER_CALL ?? "0.035");
  return { inUsd, outUsd, searchUsd };
}

export interface ModelCall {
  call: string; // A_form | A_deck | web | B | C | D
  system: string;
  user: string;
  schema?: object; // JSON schema for structured output
  search?: boolean; // Google Search grounding (web research)
  thinking?: "low" | "high"; // Gemini thinking level; omitted = model default
  applicationId?: string | null;
  runId?: string | null;
  promptVersion?: string;
  rubricVersion?: string;
  usdInr: number; // from rubric config
  knownContacts?: string[];
  trace?: Trace;
}

export interface ModelResult {
  text: string;
  json: unknown;
  inputTokens: number;
  outputTokens: number;
  costInr: number;
  groundingUrls: { url: string; title?: string }[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One model call: daily-limit check, contact-detail guard, Portkey (if configured) or direct
 * Gemini, temperature 0, retries 1s/2s/4s + jitter (max 4 tries), cost + trace for every attempt.
 */
export async function callModel(c: ModelCall): Promise<ModelResult> {
  const payload = `${c.system}\n\n${c.user}`;
  const contacts = findContacts(payload, c.knownContacts ?? []);
  if (contacts.length) {
    await logCall(c, 0, "blocked", null, 0, 0, 0, 0, "blocked", `contact details in payload (${contacts.length})`);
    throw new ContactLeakError("Blocked: the payload contained contact details. Nothing was sent to the model.");
  }

  const maxTries = 4;
  let lastErr: Error | null = null;
  for (let attempt = 1; attempt <= maxTries; attempt++) {
    const { paused, spent, limit } = await isPaused();
    if (paused) throw new DailyLimitError(spent, limit);
    const start = new Date();
    try {
      const r = gatewayName() === "portkey" ? await viaPortkey(c) : await viaGemini(c);
      const p = price();
      const usd = (r.inputTokens / 1e6) * p.inUsd + (r.outputTokens / 1e6) * p.outUsd + (c.search ? p.searchUsd : 0);
      const costInr = usd * c.usdInr;
      const ms = Date.now() - start.getTime();
      await logCall(c, attempt, "ok", 200, r.inputTokens, r.outputTokens, costInr, ms, "clean", null);
      await c.trace?.generation(`model:${c.call}`, { system_chars: c.system.length, user: c.user.slice(0, 4000) }, r.json ?? r.text.slice(0, 4000),
        { model: modelName(), gateway: gatewayName(), attempt, cost_inr: costInr, usage: { input: r.inputTokens, output: r.outputTokens }, prompt_version: c.promptVersion, rubric_version: c.rubricVersion }, start, new Date());
      return { ...r, costInr };
    } catch (e) {
      const err = e as ModelError;
      lastErr = err;
      const ms = Date.now() - start.getTime();
      await logCall(c, attempt, "error", (err as { status?: number }).status ?? null, 0, 0, 0, ms, "clean", String(err.message).slice(0, 500));
      await c.trace?.generation(`model:${c.call}`, { user_chars: c.user.length }, { error: String(err.message).slice(0, 500) }, { model: modelName(), attempt }, start, new Date(), "error");
      if (err instanceof ModelError && !err.retriable) break;
      if (attempt < maxTries) await sleep(1000 * 2 ** (attempt - 1) + Math.floor(Math.random() * 400));
    }
  }
  throw lastErr ?? new Error("model call failed");
}

async function logCall(c: ModelCall, attempt: number, status: string, http: number | null, inTok: number, outTok: number, cost: number, ms: number, scan: string, error: string | null) {
  await sql`INSERT INTO model_calls (application_id, run_id, call, model, gateway, prompt_version, rubric_version, attempt, status, http_status, input_tokens, output_tokens, cost_inr, latency_ms, contact_scan, request_text, error)
    VALUES (${c.applicationId ?? null}, ${c.runId ?? null}, ${c.call}, ${modelName()}, ${gatewayName()}, ${c.promptVersion ?? null}, ${c.rubricVersion ?? null}, ${attempt}, ${status}, ${http}, ${inTok}, ${outTok}, ${cost}, ${ms}, ${scan}, ${attempt <= 1 && scan === "clean" ? `${c.system}\n\n${c.user}` : null}, ${error})`;
}

function parseJsonLoose(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
  try {
    return JSON.parse(t);
  } catch {
    const s = t.indexOf("{");
    const e = t.lastIndexOf("}");
    if (s >= 0 && e > s) return JSON.parse(t.slice(s, e + 1));
    throw new ModelError("Model did not return JSON", true);
  }
}

async function viaGemini(c: ModelCall) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new ModelError("GEMINI_API_KEY missing", false);
  const generationConfig: Record<string, unknown> = { temperature: 0, topP: 1, seed: 7 };
  if (c.schema && !c.search) {
    generationConfig.responseMimeType = "application/json";
    generationConfig.responseJsonSchema = c.schema;
  }
  const level = c.thinking ?? process.env.GEMINI_THINKING_LEVEL;
  if (level) generationConfig.thinkingConfig = { thinkingLevel: level };
  const body: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: c.system }] },
    contents: [{ role: "user", parts: [{ text: c.user }] }],
    generationConfig,
  };
  if (c.search) body.tools = [{ googleSearch: {} }];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 120_000);
  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName()}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    throw new ModelError(`network: ${(e as Error).message}`, true);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const t = await res.text();
    const err = new ModelError(`Gemini HTTP ${res.status}: ${t.slice(0, 300)}`, res.status === 429 || res.status >= 500);
    (err as unknown as { status: number }).status = res.status;
    throw err;
  }
  const data = await res.json();
  const cand = data.candidates?.[0];
  const text: string = (cand?.content?.parts ?? []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? "").join("");
  if (!text) throw new ModelError(`Empty response (${cand?.finishReason ?? "no candidate"})`, true);
  const u = data.usageMetadata ?? {};
  const groundingUrls = (cand?.groundingMetadata?.groundingChunks ?? [])
    .map((g: { web?: { uri: string; title?: string } }) => g.web)
    .filter(Boolean)
    .map((w: { uri: string; title?: string }) => ({ url: w.uri, title: w.title }));
  return {
    text,
    json: c.schema || c.search ? parseJsonLoose(text) : null,
    inputTokens: u.promptTokenCount ?? 0,
    outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0),
    groundingUrls,
  };
}

/** Portkey gateway (OpenAI-compatible), with Portkey's own retry config switched on. */
async function viaPortkey(c: ModelCall) {
  const body: Record<string, unknown> = {
    model: modelName(),
    temperature: 0,
    seed: 7,
    messages: [
      { role: "system", content: c.system },
      { role: "user", content: c.user },
    ],
  };
  if (c.schema && !c.search) body.response_format = { type: "json_schema", json_schema: { name: `call_${c.call}`, schema: c.schema } };
  if (c.search) body.tools = [{ type: "function", function: { name: "google_search" } }];
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-portkey-api-key": process.env.PORTKEY_API_KEY!,
    "x-portkey-config": JSON.stringify({ retry: { attempts: 3, on_status_codes: [429, 500, 502, 503, 504] } }),
  };
  if (process.env.PORTKEY_VIRTUAL_KEY) headers["x-portkey-virtual-key"] = process.env.PORTKEY_VIRTUAL_KEY;
  else {
    headers["x-portkey-provider"] = "google";
    headers.authorization = `Bearer ${process.env.GEMINI_API_KEY}`;
  }
  const res = await fetch("https://api.portkey.ai/v1/chat/completions", { method: "POST", headers, body: JSON.stringify(body) });
  if (!res.ok) {
    const t = await res.text();
    const err = new ModelError(`Portkey HTTP ${res.status}: ${t.slice(0, 300)}`, res.status === 429 || res.status >= 500);
    (err as unknown as { status: number }).status = res.status;
    throw err;
  }
  const data = await res.json();
  const text: string = data.choices?.[0]?.message?.content ?? "";
  if (!text) throw new ModelError("Empty response", true);
  return {
    text,
    json: c.schema || c.search ? parseJsonLoose(text) : null,
    inputTokens: data.usage?.prompt_tokens ?? 0,
    outputTokens: data.usage?.completion_tokens ?? 0,
    groundingUrls: [] as { url: string; title?: string }[],
  };
}
