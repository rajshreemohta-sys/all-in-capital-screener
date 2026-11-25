/** Shared-password gate for the dashboard (founder data is confidential). */
export async function sessionToken() {
  const data = new TextEncoder().encode(`aic-screener:${process.env.APP_PASSWORD ?? ""}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
