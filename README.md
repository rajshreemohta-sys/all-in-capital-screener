# All In Capital: screening desk

Live: https://all-in-capital-screener-six.vercel.app (open link; set `REQUIRE_PASSWORD=true` in Vercel env to put it behind the `APP_PASSWORD` gate).

Code: https://github.com/rajshreemohta-sys/all-in-capital-screener

The app reads each inbound application (deck + form), answers the fund's locked rubric check by check with quoted evidence, **computes every score, gate and suggested outcome in code**, and drafts the first email. A person clicks every outcome.

## How a run works

| Step | Who | What |
|---|---|---|
| 1. Ingest | code | Deck PDF + form PDF → text (`unpdf`), saved `pending`. Founder gets a `FND-` id. |
| 2. Extract (call A) | Gemini | Run once on the form and once on the deck, so code can compare sources. `claims[]` + `facts{}`; unknown = null. Emails, phones and LinkedIn URLs are stripped first. |
| 3. Web research | Gemini + Google Search | Facts about the company and founders as `web` claims with URL and date. Redirect links resolved to the real page. |
| 4. Code gates | code | 1 completeness, 3 freshness, 7 deal fit, 8 round sanity, 9 consistency (form vs deck), 10 commitment, 11 concentration, 13 unit economics, 4 injection (regex half). Thresholds read from `rubric_v1.json` `config` in Neon. |
| 5. Checks (call B) | Gemini | Prompt v2 as written: claims (stale ones removed), rubric checks for the company type, 18 portfolio companies, top 3 memo sections (never the same company), relevant corrections. |
| 5b. Portfolio second check | Gemini | Separate small call: rates every portfolio company (the 18 described + the full live list of 64 names) none / adjacent / direct. Can only add a flag. |
| 6. Verify + score | code | Every yes/no needs a usable claim and a **verbatim** quote, else `not_found`. Applicability (deeptech, 8b regulated, criterion 9 deferral) decided by code. Criterion, group, overall, confidence, outcome exactly as the rubric's formulas. |
| 7. Save | code | Status `scored` or `needs_attention` + reason; model failures go back to `queued`. Never lost. |

Cache: same input hash + prompt version + rubric version (+ web/conflict prompt and pipeline version) → stored result reused. That is what makes "same input twice → same output" hold even though Gemini at temperature 0 is not perfectly deterministic.

## Screens

- **Inbox** `/` · status, flagged gates, founder / business / overall, suggested call, decision. "Score next 5 now".
- **Detail** `/applications/APP-…` · 13 gates with evidence, every criterion and check (answer, quote, source, why code downgraded it), missing list, case for / against, questions for the call, thesis drift note, similar past deals, corrections applied, claims, facts (form vs deck), run trace, cost. Buttons Take the call / Hold / Pass for now (one-line reason; a disagreement becomes a correction); "Correct this criterion score" (reason required).
- **Email** (on Detail after Take the call) · call C draft → edit → send to `OWNER_EMAIL` only → simulate reply (interested / not interested / counter / ambiguous / free text) → call D → book a Tuesday/Thursday afternoon slot from `riya_slots` and send the confirmation (with .ics), on a click.
- **Partner view** `/partner` · every outcome, every disagreement, the correction memory.
- **Cost** `/cost` · every call in INR; totals by application, day, week, month; daily limit status.

## Production behaviour

- Queue: new applications are `pending`; `/api/cron` claims 5 (`FOR UPDATE SKIP LOCKED`) and scores them in parallel. Rows stuck in `processing` > 6 min are re-queued.
- Retries: every model call 4 tries, waits 1 s / 2 s / 4 s + jitter, on 429, 5xx, timeouts, bad JSON. After 4 failed tries the application goes back to `queued` (2 min back-off); after 3 such rounds it becomes `needs_attention` with the error.
- Daily limit `DAILY_LIMIT_INR` (default 500): checked before every model call; when passed, scoring pauses, pending work is marked queued with the reason, and Inbox + Cost show an alert. Resumes at midnight IST.
- Tracing: every step and model call is written to `trace_events` (shown on Detail) with prompt and rubric version; mirrored to Langfuse when keys are set.
- Privacy: contact details are redacted before any prompt, and a guard blocks any call whose payload still contains an email, phone, or a known founder contact (the call is logged as `blocked`, nothing is sent).

## Run it

```bash
npm install
npx tsx --env-file=.env.local scripts/seed.ts          # schema, rubric v1, prompts v2, portfolio, memos, corrections, slots, 10 apps
npm run dev
```

```bash
APP_URL=https://all-in-capital-screener-six.vercel.app npx tsx --env-file=.env.local scripts/test-harness.ts
```

```bash
npx tsx --env-file=.env.local scripts/backtest.ts      # writes reports/backtest.md
```

Reports: [reports/test-results.md](reports/test-results.md), [reports/backtest.md](reports/backtest.md), [reports/design-comparison.md](reports/design-comparison.md).
