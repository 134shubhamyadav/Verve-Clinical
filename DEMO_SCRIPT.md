# Verve Clinical — 3-Minute Demo Script

1. **Home (35 sec)**
   - Read the main research question and big answer card aloud: adults 18+ when starting metformin, with Type 2 diabetes (`44054006`), who had an HbA1c (`4548-4`) above `5.7%` on a later calendar day → **`66`**.
   - Highlight the **Why 66, not 70?** decision-impact card proving **4 patients** with same-day-only elevated HbA1c readings are properly excluded by the strict `>` calendar-day rule.
   - Show the step-by-step funnel (`3,539` → `382` → `215` → `215` → `66`).

2. **Cleaning Summary (30 sec)**
   - Walk through the plain-English rules across all `1,891,032` rows: timestamps trimmed to calendar dates (`1,851,619`), prescription names simplified (`371,210`), and repeated rows removed (`10,992`) with exact counts.
   - Click **Download summary CSV** to prove only safe aggregate totals export (never individual patient rows).

3. **Privacy & Safety (35 sec)**
   - Show the stripped fields, made-up `PT-` IDs, leak check (`0` leaked across `291` sample tokens), and the **Before vs. After Date Shifting** table (`66` original = `66` shifted).
   - Point out the automated **Ready-to-Share Safety Checklist**.

4. **Ask a Question — Live Differencing-Attack Demo (45 sec)**
   - Toggle **Original calendar dates** vs. **Shifted private dates** (still `66`).
   - Click **Hypertension + Lisinopril** to prove the explorer answers new research questions live.
   - Click **Too-narrow (<10)** to show small-group refusal.
   - Click **Test differencing block** to watch the **live per-session differencing-attack guard** run `Diabetes, ages 0–90` (`135`) followed by `Diabetes, ages 0–88` (difference `< 10`) and **block the second query automatically**.

5. **Test Mistakes — Live Sandbox (25 sec)**
   - Type a bad input directly into **Break it yourself** (e.g. `2024-02-30`, `53 mmol/mol`, or `7.2 bottles`) to prove the real cleaner functions respond live.
   - Expand the 5 pre-built bad-input test cards.

6. **About & Notes (10 sec)**
   - Mention limits honestly (pseudonymization is not full anonymity, no individual exports) and point to the **Honest AI Log** showing real bugs caught and fixed.
