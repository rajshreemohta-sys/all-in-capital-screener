export type Answer = "yes" | "no" | "not_found" | "n/a";

export interface RubricCheck {
  id: string;
  question: string;
  points: number;
  applies_to?: string;
}
export interface RubricCriterion {
  id: number;
  key: string;
  group: "founder" | "business";
  only_if?: string;
  if_not_present?: string;
  note?: string;
  checks: RubricCheck[];
}
export interface RubricGate {
  id: number;
  key: string;
  method: string;
  test: string;
  statuses: string[];
}
export interface RubricConfig {
  stale_months: number;
  cofounder_exit_months: number;
  ask_min_usd: number;
  ask_max_usd: number;
  usd_inr_rate: number;
  dilution_min_pct: number;
  dilution_max_pct: number;
  concentration_pct: number;
  gross_margin_floor_pct: number;
  numeric_tolerance_pct: number;
  take_call_group_min: number;
  take_call_criterion_floor: number;
  hold_if_not_found_share: number;
  hold_criteria: number[];
  max_words_per_note: number;
  [k: string]: unknown;
}
export interface Rubric {
  version: string;
  config: RubricConfig;
  gates: RubricGate[];
  criteria: RubricCriterion[];
  facts_keys: string[];
  answer_options: string[];
}

export interface Claim {
  id: string;
  text: string;
  source_type: "deck" | "form" | "web";
  source_ref: string;
  source_date: string | null;
  excluded?: string | null; // reason this claim may not support any check
  url?: string | null;
}

export interface FactValue {
  value: unknown;
  claim_id: string | null;
}
export type Facts = Record<string, FactValue>;

export interface GateResult {
  id: number;
  key: string;
  method: string;
  status: "clear" | "flag" | "insufficient_info";
  reason: string;
  evidence?: { claim_id?: string | null; quote?: string | null; detail?: string }[];
}

export interface CheckResult {
  criterion_id: number;
  check_id: string;
  question: string;
  points: number;
  answer: Answer;
  model_answer: string | null;
  claim_id: string | null;
  quote: string | null;
  source: string | null;
  downgraded: string | null; // why code changed the model's answer
}

export interface CriterionScore {
  id: number;
  key: string;
  group: "founder" | "business";
  status: "scored" | "defer_to_call" | "not_applicable";
  score: number | null;
  yes_points: number;
  applicable_points: number;
  confidence: "high" | "medium" | "low" | null;
  answered_share: number | null;
  not_found_share: number | null;
}

export interface Scores {
  criteria: CriterionScore[];
  founder: number | null;
  business: number | null;
  overall: number | null;
  missing: { check_id: string; criterion_id: number; question: string; points: number }[];
}

export interface Outcome {
  suggested_call: "take_call" | "hold" | "pass_for_now";
  reasons: string[];
  what_would_change_view: { check_id: string; question: string; points: number; answer: Answer }[];
  deeptech_second_call: boolean;
}
