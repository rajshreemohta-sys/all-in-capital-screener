# Backtest

Generated 2026-11-25T14:36:54.794Z · rubric v1 · prompt v2 · model gemini-3.8-flash. No web research (historical records). Corrections from the same company are never sent; the memo of the same company is never sent; for memo companies now in the portfolio, that company is removed from the portfolio list before the conflict check.

## Summary

| Set | Rows | Strict rubric: Go/No-go decided | Agreement on decided | Hold (reported separately) | Score-only view agreement (all rows) |
|---|---|---|---|---|---|
| (a) Loop 1 export | 40 | 0 | 0/0 = **n/a** | 40 | 21/40 = **53%** |
| (b) 12 deal memos, decision removed | 12 | 0 | 0/0 = **n/a** | 12 | 6/12 = **50%** |

Reference: the old Loop 1 system agreed with Riya's final call on 28/40 = 70% rows (it was overturned 12 times).

**How to read this.** "Strict rubric" is exactly what the dashboard suggests: any flagged gate means Hold. "Score-only view" applies the take_call rule (both group scores ≥ 7, no criterion < 4) and ignores gates, to show whether the *scores* point the same way as the humans. Hold is not counted as agreement or disagreement.

Most common gates behind a Hold: Loop 1 — completeness (40), commitment_and_cofounders (40), portfolio_conflict (29), concentration (7), deal_fit (5), sector_scope (5), unit_economics_floor (3); memos — completeness (12), commitment_and_cofounders (12), portfolio_conflict (11), concentration (4), sector_scope (2), regulatory_exposure (1).

## (a) Loop 1 rows

| Row | Company | Human | System (strict) | Score-only | Founder | Business | Flagged gates | Human's reason |
|---|---|---|---|---|---|---|---|---|
| L1-01 | Cartwheel Foods | Go | Hold | No-go | 2.0 | 2.0 | completeness, portfolio_conflict, commitment_and_cofounders, concentration |  |
| L1-02 | TollTrack | Go | Hold | No-go | 2.8 | 1.7 | completeness, portfolio_conflict, commitment_and_cofounders |  |
| L1-03 | Ghar Ghar Beauty | No-go | Hold | No-go | 2.0 | 1.6 | completeness, portfolio_conflict, deal_fit, commitment_and_cofounders, concentration | Repeat rate not tracked; a missing number should drag the score, not be skipped. |
| L1-04 | Loomstack | No-go | Hold | No-go | 2.0 | 1.3 | completeness, portfolio_conflict, deal_fit, commitment_and_cofounders |  |
| L1-05 | Marut Dynamics | Go | Hold | No-go | 2.0 | 0.9 | completeness, commitment_and_cofounders | A technical team with a long regulatory path is fine at this stage; the score undervalued the founders. |
| L1-06 | PeerPay Rural | Go | Hold | No-go | 2.0 | 1.3 | completeness, portfolio_conflict, commitment_and_cofounders |  |
| L1-07 | Brewline | Go | Hold | No-go | 2.0 | 2.4 | completeness, portfolio_conflict, commitment_and_cofounders |  |
| L1-08 | Notely Calls | No-go | Hold | No-go | 2.0 | 0.9 | completeness, portfolio_conflict, deal_fit, commitment_and_cofounders | Overlaps with MeetRecord in our portfolio; nothing in the application mentioned it. |
| L1-09 | Dhaaga Direct | Go | Hold | No-go | 2.8 | 1.3 | completeness, sector_scope, portfolio_conflict, commitment_and_cofounders |  |
| L1-10 | Scholara | No-go | Hold | No-go | 1.0 | 0.4 | completeness, commitment_and_cofounders, concentration | Score leaned on the founders' pedigree; the business evidence is thin. |
| L1-11 | Sabzi Setu | No-go | Hold | No-go | 2.0 | 2.1 | completeness, sector_scope, portfolio_conflict, commitment_and_cofounders, unit_economics_floor |  |
| L1-12 | Vahan Vault | No-go | Hold | No-go | 2.0 | 1.3 | completeness, portfolio_conflict, commitment_and_cofounders |  |
| L1-13 | Nirmaan Tech | No-go | Hold | No-go | 2.0 | 0.0 | completeness, commitment_and_cofounders |  |
| L1-14 | Atta Direct | Go | Hold | No-go | 2.8 | 2.4 | completeness, portfolio_conflict, commitment_and_cofounders |  |
| L1-15 | ClaimEasy | No-go | Hold | No-go | 2.0 | 0.9 | completeness, commitment_and_cofounders, concentration |  |
| L1-16 | Khet Kosh | Go | Hold | No-go | 2.5 | 2.0 | completeness, portfolio_conflict, commitment_and_cofounders | Founders own the credit risk and did the field work first; the sector label matters less. |
| L1-17 | Rangmanch Live | No-go | Hold | No-go | 2.8 | 0.9 | completeness, commitment_and_cofounders |  |
| L1-18 | TruMargin | Go | Hold | No-go | 2.8 | 1.7 | completeness, sector_scope, portfolio_conflict, commitment_and_cofounders |  |
| L1-19 | Udhaar Express | No-go | Hold | No-go | 1.0 | 1.7 | completeness, portfolio_conflict, commitment_and_cofounders, concentration | Founder treats defaults as the NBFC's problem; a lending founder has to own the risk. |
| L1-20 | Hawa Labs | No-go | Hold | No-go | 0.0 | 0.6 | completeness, commitment_and_cofounders | Pure technology bet with no revenue path; we are leaning towards businesses with real repeat. |
| L1-21 | Pickme Pantry | No-go | Hold | No-go | 2.0 | 2.3 | completeness, portfolio_conflict, commitment_and_cofounders, unit_economics_floor |  |
| L1-22 | Samarth Kirana | Go | Hold | No-go | 2.5 | 0.4 | completeness, sector_scope, portfolio_conflict, commitment_and_cofounders | Small-town retail with strong repeat; fits what we are actually backing now. |
| L1-23 | Tarazu Pay | Go | Hold | No-go | 2.0 | 1.3 | completeness, commitment_and_cofounders |  |
| L1-24 | Moda Muse | No-go | Hold | No-go | 2.0 | 2.0 | completeness, portfolio_conflict, commitment_and_cofounders, concentration |  |
| L1-25 | Sehat Sathi | Go | Hold | No-go | 2.0 | 1.7 | completeness, commitment_and_cofounders |  |
| L1-26 | Cryo Chain | No-go | Hold | No-go | 1.8 | 0.9 | completeness, portfolio_conflict, commitment_and_cofounders |  |
| L1-27 | Riwaaz Rentals | Go | Hold | No-go | 2.8 | 2.1 | completeness, portfolio_conflict, commitment_and_cofounders |  |
| L1-28 | Shagun Gifts | Go | Hold | No-go | 2.8 | 2.6 | completeness, portfolio_conflict, commitment_and_cofounders |  |
| L1-29 | DenseBox | No-go | Hold | No-go | 2.0 | 3.1 | completeness, deal_fit, commitment_and_cofounders, unit_economics_floor | Capital-intensive model that needs density we cannot help build. |
| L1-30 | Hundi Hub | Go | Hold | No-go | 1.8 | 1.7 | completeness, portfolio_conflict, commitment_and_cofounders | Founder-led platform with real repeat, even though the deck looks plain. |
| L1-31 | FrameFox | No-go | Hold | No-go | 1.0 | 0.9 | completeness, commitment_and_cofounders |  |
| L1-32 | Cheema Cabs | Go | Hold | No-go | 3.5 | 0.9 | completeness, portfolio_conflict, commitment_and_cofounders |  |
| L1-33 | Learnwell Plus | No-go | Hold | No-go | 2.0 | 0.0 | completeness, portfolio_conflict, deal_fit, commitment_and_cofounders | Founder got defensive when pushed on retention. |
| L1-34 | Gaonwala Pay | Go | Hold | No-go | 2.0 | 1.3 | completeness, portfolio_conflict, commitment_and_cofounders |  |
| L1-35 | Vrksh Packaging | No-go | Hold | No-go | 1.0 | 1.7 | completeness, commitment_and_cofounders |  |
| L1-36 | ChainRupee | No-go | Hold | No-go | 2.0 | 2.3 | completeness, portfolio_conflict, commitment_and_cofounders, concentration | Outside what we back; the business depends on a regulatory change going our way. |
| L1-37 | Anaaj Anytime | Go | Hold | No-go | 2.8 | 1.3 | completeness, sector_scope, portfolio_conflict, commitment_and_cofounders |  |
| L1-38 | SparkSensei | No-go | Hold | No-go | 1.0 | 1.7 | completeness, portfolio_conflict, commitment_and_cofounders |  |
| L1-39 | Bolt Bazaar | Go | Hold | No-go | 1.0 | 1.3 | completeness, portfolio_conflict, commitment_and_cofounders |  |
| L1-40 | Aeroflex Robotics | No-go | Hold | No-go | 2.8 | 0.9 | completeness, portfolio_conflict, commitment_and_cofounders |  |

### Disagreements (strict rubric, Go/No-go only)

None.


### Disagreements (score-only view)

- **L1-01 Cartwheel Foods**: humans **Go**, scores say **No-go** (founder 2.0, business 2.0; weakest: why_now 0, team 0, owns_the_risk 0). Human's reason: memo decision undefined.
- **L1-02 TollTrack**: humans **Go**, scores say **No-go** (founder 2.8, business 1.7; weakest: why_now 0, team 0, owns_the_risk 0). Human's reason: memo decision undefined.
- **L1-05 Marut Dynamics**: humans **Go**, scores say **No-go** (founder 2.0, business 0.9; weakest: why_now 0, team 0, customer_and_distribution 0). Human's reason: A technical team with a long regulatory path is fine at this stage; the score undervalued the founders..
- **L1-06 PeerPay Rural**: humans **Go**, scores say **No-go** (founder 2.0, business 1.3; weakest: why_now 0, team 0, owns_the_risk 0). Human's reason: memo decision undefined.
- **L1-07 Brewline**: humans **Go**, scores say **No-go** (founder 2.0, business 2.4; weakest: why_now 0, team 0, customer_and_distribution 0). Human's reason: memo decision undefined.
- **L1-09 Dhaaga Direct**: humans **Go**, scores say **No-go** (founder 2.8, business 1.3; weakest: why_now 0, team 0, owns_the_risk 0). Human's reason: memo decision undefined.
- **L1-14 Atta Direct**: humans **Go**, scores say **No-go** (founder 2.8, business 2.4; weakest: why_now 0, team 0, customer_and_distribution 0). Human's reason: memo decision undefined.
- **L1-16 Khet Kosh**: humans **Go**, scores say **No-go** (founder 2.5, business 2.0; weakest: why_now 0, team 0, unit_economics 0). Human's reason: Founders own the credit risk and did the field work first; the sector label matters less..
- **L1-18 TruMargin**: humans **Go**, scores say **No-go** (founder 2.8, business 1.7; weakest: why_now 0, team 0, owns_the_risk 0). Human's reason: memo decision undefined.
- **L1-22 Samarth Kirana**: humans **Go**, scores say **No-go** (founder 2.5, business 0.4; weakest: why_now 0, team 0, proof_for_stage 0). Human's reason: Small-town retail with strong repeat; fits what we are actually backing now..
- **L1-23 Tarazu Pay**: humans **Go**, scores say **No-go** (founder 2.0, business 1.3; weakest: why_now 0, team 0, owns_the_risk 0). Human's reason: memo decision undefined.
- **L1-25 Sehat Sathi**: humans **Go**, scores say **No-go** (founder 2.0, business 1.7; weakest: why_now 0, team 0, customer_and_distribution 0). Human's reason: memo decision undefined.
- **L1-27 Riwaaz Rentals**: humans **Go**, scores say **No-go** (founder 2.8, business 2.1; weakest: why_now 0, team 0, customer_and_distribution 0). Human's reason: memo decision undefined.
- **L1-28 Shagun Gifts**: humans **Go**, scores say **No-go** (founder 2.8, business 2.6; weakest: why_now 0, team 0, owns_the_risk 0). Human's reason: memo decision undefined.
- **L1-30 Hundi Hub**: humans **Go**, scores say **No-go** (founder 1.8, business 1.7; weakest: why_now 0, team 0, owns_the_risk 0). Human's reason: Founder-led platform with real repeat, even though the deck looks plain..
- **L1-32 Cheema Cabs**: humans **Go**, scores say **No-go** (founder 3.5, business 0.9; weakest: why_now 0, team 0, customer_and_distribution 0). Human's reason: memo decision undefined.
- **L1-34 Gaonwala Pay**: humans **Go**, scores say **No-go** (founder 2.0, business 1.3; weakest: why_now 0, team 0, owns_the_risk 0). Human's reason: memo decision undefined.
- **L1-37 Anaaj Anytime**: humans **Go**, scores say **No-go** (founder 2.8, business 1.3; weakest: why_now 0, team 0, owns_the_risk 0). Human's reason: memo decision undefined.
- **L1-39 Bolt Bazaar**: humans **Go**, scores say **No-go** (founder 1.0, business 1.3; weakest: why_now 0, founder_market_fit 0, team 0). Human's reason: memo decision undefined.

## (b) Deal memos (Why we invested / passed removed)

| Row | Company | Human | System (strict) | Score-only | Founder | Business | Flagged gates | Human's reason |
|---|---|---|---|---|---|---|---|---|
| Memo 1 | The ePlane Company | Go | Hold | No-go | 2.8 | 0.0 | completeness, commitment_and_cofounders | INVESTED |
| Memo 2 | Petalry | No-go | Hold | No-go | 2.8 | 1.6 | completeness, portfolio_conflict, commitment_and_cofounders, concentration | PASSED |
| Memo 3 | Unbox Robotics | Go | Hold | No-go | 4.3 | 0.9 | completeness, portfolio_conflict, commitment_and_cofounders | INVESTED |
| Memo 4 | HopBox | No-go | Hold | No-go | 3.5 | 0.0 | completeness, portfolio_conflict, commitment_and_cofounders | PASSED |
| Memo 5 | Wint Wealth | Go | Hold | No-go | 4.0 | 0.9 | completeness, portfolio_conflict, commitment_and_cofounders | INVESTED |
| Memo 6 | CampusCredit | No-go | Hold | No-go | 1.0 | 1.3 | completeness, portfolio_conflict, commitment_and_cofounders, concentration | PASSED |
| Memo 7 | Giva | Go | Hold | No-go | 1.8 | 0.3 | completeness, portfolio_conflict, commitment_and_cofounders | INVESTED |
| Memo 8 | AeroDrop | No-go | Hold | No-go | 1.0 | 0.0 | completeness, portfolio_conflict, commitment_and_cofounders, regulatory_exposure | PASSED |
| Memo 9 | SuperK | Go | Hold | No-go | 5.0 | 0.4 | completeness, portfolio_conflict, commitment_and_cofounders | INVESTED |
| Memo 10 | Coinlane | No-go | Hold | No-go | 3.8 | 0.9 | completeness, sector_scope, portfolio_conflict, commitment_and_cofounders, concentration | PASSED |
| Memo 11 | Jai Kisan | Go | Hold | No-go | 4.3 | 0.9 | completeness, sector_scope, portfolio_conflict, commitment_and_cofounders | INVESTED |
| Memo 12 | Prepnest | No-go | Hold | No-go | 3.0 | 0.0 | completeness, portfolio_conflict, commitment_and_cofounders, concentration | PASSED |

### Disagreements (strict rubric, Go/No-go only)

None.


### Disagreements (score-only view)

- **Memo 1 The ePlane Company**: humans **Go**, scores say **No-go** (founder 2.8, business 0.0; weakest: why_now 0, ability_to_build 0, proof_for_stage 0). Human's reason: memo decision INVESTED.
- **Memo 3 Unbox Robotics**: humans **Go**, scores say **No-go** (founder 4.3, business 0.9; weakest: why_now 0, path_to_market_and_fit 0, unit_economics 0). Human's reason: memo decision INVESTED.
- **Memo 5 Wint Wealth**: humans **Go**, scores say **No-go** (founder 4.0, business 0.9; weakest: why_now 0, team 0, proof_for_stage 0). Human's reason: memo decision INVESTED.
- **Memo 7 Giva**: humans **Go**, scores say **No-go** (founder 1.8, business 0.3; weakest: why_now 0, founder_market_fit 0, team 0). Human's reason: memo decision INVESTED.
- **Memo 9 SuperK**: humans **Go**, scores say **No-go** (founder 5.0, business 0.4; weakest: why_now 0, proof_for_stage 0, path_to_market_and_fit 0). Human's reason: memo decision INVESTED.
- **Memo 11 Jai Kisan**: humans **Go**, scores say **No-go** (founder 4.3, business 0.9; weakest: why_now 0, team 0, proof_for_stage 0). Human's reason: memo decision INVESTED.

## What this backtest does and does not show

- **Strict rubric: 52 of 52 rows are Hold**, so there is no Go/No-go agreement rate to report. Every row trips gate 1 (completeness: no ask, no time commitment) and gate 10 (no ownership split), because the Loop 1 export and the memos are short summaries, not applications. The system is doing what the rubric says: missing facts are named, not filled in.
- **Score-only view never says Go** (Loop 1: 21 No-go agreed, 19 Go missed; memos: 6 passes agreed, 6 investments missed). On a one-paragraph summary most checks are honestly `not_found`, so group scores sit well below 7. This is a measure of the input, not of judgement: it cannot tell us whether the system would have picked Atta Direct or Jai Kisan from a real deck.
- **Portfolio conflict flagged on 29/40 Loop 1 rows** with the earlier conflict prompt. Many are false alarms (by design the check prefers a false alarm to a miss, per Kushal), but at this rate it will train Riya to ignore the flag. Tune before relying on it.
- **Who was wrong?** On this data, neither side can be judged: the system had too little to go on. The 12 human overturns in Loop 1 (missing repeat, pedigree, MeetRecord overlap, NBFC risk, regulatory bet, defensiveness) are now loaded as corrections and shape the case for / against and questions; they never change a score.
- **To get a real agreement rate:** re-run on the original decks and forms for these 52 companies (the pipeline accepts them unchanged), and agree the target in writing with Kushal before looking at the result.
