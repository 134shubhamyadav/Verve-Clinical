# Verve Clinical — 3-Minute Demo Script

1. **Home (30 sec)**
   - Point out the friendly sample-data banner (or the live `coherent-clinical-data-csv` badge after running the CLI).
   - Read the main research question and big answer card aloud: adults 18+ when starting metformin, with Type 2 diabetes (`44054006`), who had an HbA1c (`4548-4`) above `5.7%` on a later calendar day.
   - Show that the step-by-step funnel matches and that shifting every person’s dates keeps the exact same count.

2. **Add Your Data (30 sec)**
   - Show the four CSV cards (`patients.csv`, `conditions.csv`, `medications.csv`, `observations.csv`) and the privacy-hidden 5-row preview where names, SSNs, and IDs are masked.
   - Highlight the reusable one-command loader (`npm run pipeline -- --data ./coherent-clinical-data-csv`) — no IDs or answers are hardcoded.

3. **Cleaning Summary (30 sec)**
   - Walk through the plain-English rules: timestamps trimmed to calendar dates, long prescription strings simplified to `"metformin"`, IFCC `mmol/mol` converted to `%`, and repeats/unknown patients/impossible dates/blank labs removed with exact counts.
   - Click **Download summary CSV** to prove only safe aggregate totals export (never individual patient rows).

4. **Privacy & Safety (40 sec)**
   - Show the stripped fields, made-up IDs, and the **Before vs. After Date Shifting** table proving timelines stay accurate while real dates are hidden.
   - Read the plain-English two-question subtraction attack example and show the automated **Ready-to-Share Safety Checklist**.

5. **Ask a Question & Test Mistakes (50 sec)**
   - Toggle **Original calendar dates** vs. **Shifted private dates** on the featured question.
   - Click **Try too-narrow query** in the builder to watch the platform refuse a count smaller than 10.
   - Open **Test Mistakes** and expand the 5 live tests: wrong lab unit (`bottles` blocked, `53 mmol/mol` converted), impossible date (`2024-02-30`), unknown patient, narrow single-out query, and messy drug name.

6. **About & Notes (20 sec)**
   - Mention limits honestly (pseudonymization is not full anonymity, no individual exports) and walk through the **Honest AI Log** showing real bugs caught and fixed.
