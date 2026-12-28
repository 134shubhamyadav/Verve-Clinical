# Verve Clinical — One-Page Summary
**Dumroo Hackathon 2026 · Problem 3 · Mini Clinical Data Platform**

## What it does
Verve Clinical turns four raw synthetic clinical CSV files (`patients.csv`, `conditions.csv`, `medications.csv`, `observations.csv`) into one clean, private summary website. Researchers can explore the main question and run their own **counts-only** questions without ever seeing names, addresses, ID numbers, or individual patient rows.

## Main research question answered
> *"How many patients aged 18 or over when they started metformin, with type 2 diabetes, had at least one HbA1c above 5.7% after their first metformin date?"*

- **Type 2 diabetes:** SNOMED code `44054006` (`Diabetes`), counted from any date.
- **First metformin date:** earliest `START` calendar date across any metformin row (after normalizing full names/strengths to generic `"metformin"`).
- **Age rule:** exact calendar age on the first metformin date must be 18 or older.
- **HbA1c rule:** LOINC code `4548-4`, normalized to `%` (`mmol/mol` converted using `(value * 0.09148) + 2.152`), strictly above `5.7%`, on a **strictly later calendar day** than the first metformin date.
- **Dates:** calendar dates kept exactly as written (`YYYY-MM-DD`) so time zones cannot shift day boundaries.

## Design choices
- **Reusable folder pipeline:** Zero patient IDs or answers are hardcoded. Run `npm run pipeline -- --data ./coherent-clinical-data-csv` on any folder using the same 4-file layout.
- **Streaming for large files:** Streams each CSV line by line so `observations.csv` (~1.48 million rows) can be cleaned smoothly without loading the entire file into memory at once.
- **Nothing silently dropped:** Every repeated row, unknown patient, impossible date (e.g., Feb 30), blank lab value, or unsupported unit is counted by rule with a plain-English reason and masked reference.
- **Privacy by default:** Replaces `Id`/`PATIENT` with stable made-up IDs (`PT-...` via server-side HMAC-SHA256), removes personal fields, runs a post-run leak check, and refuses any group count under `10`.
- **Bonus — date shifting:** Moves every date for the same patient by the exact same deterministic offset (`±1 to ±180` days) across all four files and proves the main research question gives the exact same answer.
- **Bonus — ready-to-share safety checklist:** Automatically verifies file completeness, zero identifier leakage, small-group protection, date-shift consistency, and full removal accounting on every run.

## Limits & what we left out
- **No individual row exports:** Row-by-row patient views and downloads were intentionally excluded so personal patterns are not casually exposed.
- **Sample preview until data is added:** The repo does **not** include the 340 MB dataset. Until you point the command at `coherent-clinical-data-csv`, the website runs on 120 clearly labeled synthetic sample patients with deliberate defects so every screen works out of the box.
- **Pseudonymization is not full legal anonymity:** Replacing IDs hides direct identifiers, not every indirect clue. Production hospital deployments still require login/access controls, query monitoring, noise/rounding, and compliance review.
- **Combined-question risk (differencing attacks):** Even when single questions refuse counts under 10, someone could ask two slightly different questions and subtract the results (e.g., all diabetes patients minus all diabetes patients except age 90+) to isolate one person. A production defense adds per-user query budgets, consistent rounding or differential privacy noise, automatic blocking of overlapping narrow diffs, and query audit logs.

## Honest AI log
| What AI was used for | What went wrong | What we changed or rejected |
| --- | --- | --- |
| Designing the website layout and styling | The first draft felt too close to a reference page’s colors and phrasing. | Replaced colors with an original green-and-blue clinical palette and rewrote all screens in plain English. |
| Writing upload handlers and safety checks | An early upload handler lacked an early `return` on invalid extensions, and a readiness check referenced a renamed leak-check field (`leakTokensChecked` instead of `checkedCount`). | Fixed both bugs, switched uploads to disk-backed CSV-only storage, and added automated tests. |
| Matching the official 4-file schema | Initial prototype guessed custom file names/columns before the official Problem 3 brief was pasted. | Rebuilt the engine to match MITRE Coherent `patients.csv`, `conditions.csv`, `medications.csv`, and `observations.csv` exactly with line-by-line streaming. |
| Reviewing privacy wording | Early copy risked implying made-up IDs guarantee full anonymity. | Added explicit caveats, combined-query subtraction examples, and consistent `< 10` suppression. |

*Data attribution: Built for the Coherent Data Set (MITRE, CC BY 4.0) synthetic records. Never use real patient data.*
