import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let _sql: NeonQueryFunction<false, false> | null = null;

/** Tagged-template SQL client for Neon (HTTP driver, works on Vercel functions). */
export function sql(strings: TemplateStringsArray, ...values: unknown[]) {
  if (!_sql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    _sql = neon(url);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return _sql(strings, ...values) as Promise<any[]>;
}

/** Plain parameterised query ($1, $2 ...). */
export async function query(text: string, params: unknown[] = []) {
  if (!_sql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    _sql = neon(url);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (await _sql.query(text, params)) as any[];
}
