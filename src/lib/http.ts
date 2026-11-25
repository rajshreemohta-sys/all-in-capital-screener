export function ok(data: unknown, status = 200) {
  return Response.json(data, { status });
}
export function fail(e: unknown, status = 400) {
  return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status });
}
