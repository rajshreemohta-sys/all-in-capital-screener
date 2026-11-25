import { NextResponse, type NextRequest } from "next/server";
import { sessionToken } from "@/lib/auth";

/** Everything is behind the team password, except the login page and the cron (which checks CRON_SECRET). */
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // Local development without a password configured: no gate (production always sets APP_PASSWORD).
  if (!process.env.APP_PASSWORD && process.env.NODE_ENV === "development") return NextResponse.next();
  if (pathname === "/login" || pathname === "/api/login" || pathname === "/api/cron") return NextResponse.next();
  const header = req.headers.get("x-app-password");
  if (header && process.env.APP_PASSWORD && header === process.env.APP_PASSWORD) return NextResponse.next();
  const cookie = req.cookies.get("aic_session")?.value;
  if (cookie && cookie === (await sessionToken())) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?next=${encodeURIComponent(pathname)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|logo.svg|favicon-32x32.png).*)"],
};
