export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next = "/" } = await searchParams;
  return (
    <main className="page" style={{ maxWidth: 520, paddingTop: 80 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.svg" alt="All In Capital" width={100} height={51} />
      <section className="card" style={{ marginTop: 24 }}>
        <h1 style={{ fontSize: "var(--text-xl)", marginBottom: 8 }}>Screening desk</h1>
        <p className="small muted">For the All In Capital team. Founder applications are shared with us in confidence.</p>
        <form method="post" action="/api/login">
          <input type="hidden" name="next" value={next} />
          <label className="field"><span>Team password</span><input type="password" name="password" autoFocus required /></label>
          {error && <p className="error">That password did not work.</p>}
          <button className="btn btn-primary" type="submit">Enter</button>
        </form>
      </section>
    </main>
  );
}
