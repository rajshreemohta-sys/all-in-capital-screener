import { sql } from "./db";
import type { Rubric } from "./types";

const cache = new Map<string, Rubric>();

/** The rubric is read from Neon (loaded verbatim from rubric_v1.json). Never hard-coded. */
export async function getRubric(version?: string): Promise<Rubric> {
  const v = version ?? (await currentRubricVersion());
  const hit = cache.get(v);
  if (hit) return hit;
  const rows = await sql`SELECT raw_json FROM rubric_versions WHERE version = ${v}`;
  if (!rows.length) throw new Error(`Rubric ${v} is not loaded`);
  const raw = rows[0].raw_json;
  const rubric: Rubric = {
    version: raw.version,
    config: raw.config,
    gates: raw.gates,
    criteria: raw.criteria,
    facts_keys: raw.facts_keys,
    answer_options: raw.answer_options,
  };
  cache.set(v, rubric);
  return rubric;
}

export async function currentRubricVersion(): Promise<string> {
  const rows = await sql`SELECT value FROM app_state WHERE key = 'rubric_version'`;
  if (rows.length) return rows[0].value as string;
  const r = await sql`SELECT version FROM rubric_versions ORDER BY loaded_at DESC LIMIT 1`;
  if (!r.length) throw new Error("No rubric loaded");
  return r[0].version;
}

export function allChecks(r: Rubric) {
  return r.criteria.flatMap((c) => c.checks.map((k) => ({ ...k, criterion_id: c.id })));
}
