import { sessionToken } from "@/lib/auth";

export async function POST(req: Request) {
  const f = await req.formData();
  const pw = String(f.get("password") ?? "");
  const next = String(f.get("next") ?? "/");
  const url = new URL(next.startsWith("/") ? next : "/", req.url);
  if (!process.env.APP_PASSWORD || pw !== process.env.APP_PASSWORD) {
    return Response.redirect(new URL(`/login?error=1&next=${encodeURIComponent(next)}`, req.url), 303);
  }
  const res = Response.redirect(url, 303);
  const h = new Headers(res.headers);
  h.append("set-cookie", `aic_session=${await sessionToken()}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}`);
  return new Response(null, { status: 303, headers: h });
}
