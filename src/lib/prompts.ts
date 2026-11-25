import { sql } from "./db";

export interface PromptSet {
  version: string;
  extractionSystem: string;
  checksSystem: string;
  checksUserTemplate: string;
  emailSystem: string;
  replySystem: string;
}

const cache = new Map<string, PromptSet>();

/** Split scoring_prompt_v2.txt into its four calls, exactly as written. */
export function parsePromptFile(raw: string): Omit<PromptSet, "version"> & { version: string } {
  const text = raw.replace(/\r\n/g, "\n");
  const versionMatch = text.match(/\((v\d+)\)/);
  const version = versionMatch ? versionMatch[1] : "v?";
  const sections = text.split(/={20,}\n(CALL [A-D]) - [^\n]*\n={20,}\n/);
  // sections: [header, "CALL A", bodyA, "CALL B", bodyB, ...]
  const body: Record<string, string> = {};
  for (let i = 1; i < sections.length; i += 2) body[sections[i]] = sections[i + 1].trim();
  const afterSystem = (s: string) => s.replace(/^SYSTEM\n/, "").trim();
  const b = body["CALL B"];
  const [bSystem, bTemplate] = b.split(/\nUSER MESSAGE TEMPLATE\n/);
  return {
    version,
    extractionSystem: afterSystem(body["CALL A"]),
    checksSystem: afterSystem(bSystem),
    checksUserTemplate: bTemplate.trim(),
    emailSystem: afterSystem(body["CALL C"]),
    replySystem: afterSystem(body["CALL D"]),
  };
}

export async function getPrompts(version?: string): Promise<PromptSet> {
  const v = version ?? (await currentPromptVersion());
  const hit = cache.get(v);
  if (hit) return hit;
  const rows = await sql`SELECT raw_text FROM prompt_versions WHERE version = ${v}`;
  if (!rows.length) throw new Error(`Prompt ${v} is not loaded`);
  const p = parsePromptFile(rows[0].raw_text);
  const set = { ...p, version: v };
  cache.set(v, set);
  return set;
}

export async function currentPromptVersion(): Promise<string> {
  const rows = await sql`SELECT value FROM app_state WHERE key = 'prompt_version'`;
  if (rows.length) return rows[0].value as string;
  const r = await sql`SELECT version FROM prompt_versions ORDER BY loaded_at DESC LIMIT 1`;
  return r[0].version;
}

export function fill(template: string, values: Record<string, string>) {
  return template.replace(/\{\{([A-Z0-9_]+)\}\}/g, (m, k) => (k in values ? values[k] : m));
}
