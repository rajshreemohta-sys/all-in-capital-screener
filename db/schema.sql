-- All In Capital screener schema. Idempotent: safe to run more than once.

-- Rubric, loaded exactly as written in seed_data/rubric_v1.json.
CREATE TABLE IF NOT EXISTS rubric_versions (
  version      text PRIMARY KEY,
  raw_json     jsonb NOT NULL,          -- the file, byte-for-byte as parsed JSON
  raw_text     text NOT NULL,           -- the file text exactly as written
  note         text,
  loaded_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS rubric_config (
  version text REFERENCES rubric_versions(version),
  key     text,
  value   jsonb NOT NULL,
  PRIMARY KEY (version, key)
);
CREATE TABLE IF NOT EXISTS rubric_gates (
  version  text REFERENCES rubric_versions(version),
  id       int,
  key      text NOT NULL,
  method   text NOT NULL,
  test     text NOT NULL,
  statuses jsonb NOT NULL,
  PRIMARY KEY (version, id)
);
CREATE TABLE IF NOT EXISTS rubric_criteria (
  version        text REFERENCES rubric_versions(version),
  id             int,
  key            text NOT NULL,
  grp            text NOT NULL,
  only_if        text,
  if_not_present text,
  note           text,
  PRIMARY KEY (version, id)
);
CREATE TABLE IF NOT EXISTS rubric_checks (
  version      text REFERENCES rubric_versions(version),
  id           text,
  criterion_id int NOT NULL,
  question     text NOT NULL,
  points       int NOT NULL,
  applies_to   text,
  sort         int NOT NULL,
  PRIMARY KEY (version, id)
);

-- Prompts, stored as written in seed_data/scoring_prompt_v2.txt.
CREATE TABLE IF NOT EXISTS prompt_versions (
  version   text PRIMARY KEY,
  raw_text  text NOT NULL,
  loaded_at timestamptz NOT NULL DEFAULT now()
);

-- Fund knowledge.
CREATE TABLE IF NOT EXISTS portfolio (
  id          serial PRIMARY KEY,
  name        text UNIQUE NOT NULL,
  category    text,
  description text NOT NULL,
  source_url  text NOT NULL
);
CREATE TABLE IF NOT EXISTS memos (
  id       int PRIMARY KEY,
  company  text NOT NULL,
  sector   text,
  stage    text,
  source   text,
  decision text NOT NULL
);
CREATE TABLE IF NOT EXISTS memo_sections (
  memo_id int REFERENCES memos(id),
  section text NOT NULL,
  body    text NOT NULL,
  PRIMARY KEY (memo_id, section)
);
CREATE TABLE IF NOT EXISTS corrections (
  id              text PRIMARY KEY,          -- COR-L1-03 (seed) or COR-<n> (human)
  created_at      timestamptz NOT NULL DEFAULT now(),
  source          text NOT NULL,             -- seed_loop1 | human_outcome | human_criterion
  application_id  text,
  company         text,
  sector          text,
  criterion_id    int,
  system_value    text,
  human_value     text,
  reason          text NOT NULL,
  summary         text
);

-- Applications.
CREATE TABLE IF NOT EXISTS applications (
  id               text PRIMARY KEY,          -- APP-0001
  founder_id       text NOT NULL,             -- FND-0001; the only founder handle sent to a model
  company          text NOT NULL,
  origin           text NOT NULL DEFAULT 'inbound',  -- inbound | seed | test | backtest_loop1 | backtest_memo
  status           text NOT NULL DEFAULT 'pending',  -- pending | processing | queued | scored | needs_attention
  status_reason    text,
  deck_text        text,
  form_text        text,
  screening_replies text,
  input_hash       text NOT NULL,
  skip_web         boolean NOT NULL DEFAULT false,
  exclude_portfolio text,                     -- backtest only: the company itself
  attempts         int NOT NULL DEFAULT 0,
  next_attempt_at  timestamptz,
  locked_at        timestamptz,
  latest_run_id    text,
  received_at      timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS applications_status_idx ON applications(status, next_attempt_at);

-- Contact details live here only. Never selected into any model payload.
CREATE TABLE IF NOT EXISTS founders (
  id             text PRIMARY KEY,           -- FND-0001-1
  founder_id     text NOT NULL,              -- application-level founder handle
  application_id text REFERENCES applications(id),
  name           text NOT NULL,
  role           text,
  email          text,                       -- dummy data
  phone          text                        -- dummy data
);

CREATE TABLE IF NOT EXISTS runs (
  id              text PRIMARY KEY,           -- RUN-<ulid>
  application_id  text REFERENCES applications(id),
  cache_key       text NOT NULL,
  prompt_version  text NOT NULL,
  rubric_version  text NOT NULL,
  model           text NOT NULL,
  status          text NOT NULL,              -- running | done | failed
  reused_from     text,                       -- run id when served from cache
  error           text,
  facts           jsonb,
  claims          jsonb,
  gates           jsonb,
  checks          jsonb,
  gemini_b        jsonb,
  scores          jsonb,
  outcome         jsonb,
  trace_id        text,
  started_at      timestamptz NOT NULL DEFAULT now(),
  finished_at     timestamptz
);
CREATE INDEX IF NOT EXISTS runs_cache_idx ON runs(cache_key) WHERE status = 'done';

-- Every human click.
CREATE TABLE IF NOT EXISTS decisions (
  id              serial PRIMARY KEY,
  application_id  text REFERENCES applications(id),
  run_id          text,
  suggested       text,
  outcome         text NOT NULL,              -- take_call | hold | pass_for_now
  reason          text NOT NULL,
  decided_by      text NOT NULL DEFAULT 'Riya',
  correction_id   text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS criterion_overrides (
  id              serial PRIMARY KEY,
  application_id  text REFERENCES applications(id),
  run_id          text,
  criterion_id    int NOT NULL,
  system_score    numeric,
  human_score     numeric NOT NULL,
  reason          text NOT NULL,
  decided_by      text NOT NULL DEFAULT 'Riya',
  correction_id   text,
  created_at      timestamptz NOT NULL DEFAULT now()
);

-- Email loop.
CREATE TABLE IF NOT EXISTS emails (
  id              serial PRIMARY KEY,
  application_id  text REFERENCES applications(id),
  kind            text NOT NULL,              -- first | confirmation
  subject         text NOT NULL,
  draft_body      text,
  final_body      text,
  to_email        text,                        -- always OWNER_EMAIL when sent
  status          text NOT NULL DEFAULT 'draft',  -- draft | sent | failed
  provider_id     text,
  offered_slot_ids int[],
  error           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  sent_at         timestamptz
);
CREATE TABLE IF NOT EXISTS replies (
  id              serial PRIMARY KEY,
  application_id  text REFERENCES applications(id),
  text            text NOT NULL,
  label           text,
  proposed_time   text,
  quote           text,
  state           text NOT NULL DEFAULT 'classified', -- classified | needs_human | booked | closed
  resolution      text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS riya_slots (
  id              serial PRIMARY KEY,
  starts_at       timestamptz UNIQUE NOT NULL,
  ends_at         timestamptz NOT NULL,
  booked_application_id text,
  booked_at       timestamptz
);

-- Operations.
CREATE TABLE IF NOT EXISTS model_calls (
  id              serial PRIMARY KEY,
  application_id  text,
  run_id          text,
  call            text NOT NULL,              -- A_form | A_deck | web | B | C | D
  model           text NOT NULL,
  gateway         text NOT NULL,              -- portkey | direct
  prompt_version  text,
  rubric_version  text,
  attempt         int NOT NULL,
  status          text NOT NULL,              -- ok | error | blocked
  http_status     int,
  input_tokens    int,
  output_tokens   int,
  cost_inr        numeric(12,4) NOT NULL DEFAULT 0,
  latency_ms      int,
  contact_scan    text NOT NULL,              -- clean | blocked
  request_text    text,                       -- the exact redacted prompt sent
  error           text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS model_calls_created_idx ON model_calls(created_at);
CREATE TABLE IF NOT EXISTS trace_events (
  id              serial PRIMARY KEY,
  trace_id        text NOT NULL,
  application_id  text,
  run_id          text,
  name            text NOT NULL,
  kind            text NOT NULL,              -- span | generation | event
  status          text NOT NULL DEFAULT 'ok',
  input           jsonb,
  output          jsonb,
  metadata        jsonb,
  started_at      timestamptz NOT NULL DEFAULT now(),
  ended_at        timestamptz
);
CREATE INDEX IF NOT EXISTS trace_events_trace_idx ON trace_events(trace_id);
CREATE TABLE IF NOT EXISTS app_state (
  key   text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS backtest_results (
  id          serial PRIMARY KEY,
  kind        text NOT NULL,                 -- loop1 | memo
  ref         text NOT NULL,                 -- L1-03 / memo-2
  application_id text,
  expected    text,
  human_reason text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE SEQUENCE IF NOT EXISTS app_seq START 1;
CREATE SEQUENCE IF NOT EXISTS correction_seq START 1;

-- Full list rendered on the live portfolio page (names + categories only). Used by the second-opinion conflict check.
CREATE TABLE IF NOT EXISTS portfolio_live (
  name     text PRIMARY KEY,
  fund     text,
  category text,
  source_url text NOT NULL
);
