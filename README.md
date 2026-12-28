# Verve Clinical — Mini Clinical Data Platform

A clean, plain-English clinical data website built for **Dumroo Hackathon 2026 (Problem 3 · Healthcare)**. It turns the four synthetic MITRE Coherent CSV files into a private, counts-only research explorer — with zero patient IDs or answers hardcoded.

## Quick start

1. **Install packages:**
   ```bash
   npm install
   ```
2. **Optional environment setup:** Copy `.env.example` to `.env` and set a private `PSEUDONYM_SECRET` (never commit `.env`).
3. **Run the website:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`. Before you add the real dataset, the site automatically loads **120 clearly labeled sample patients** with deliberate mistakes so you can explore every page immediately.

## Load the real dataset with one command

Do **not** commit or upload the raw data folder (it is already listed in `.gitignore`).

1. Download and unzip the official **Coherent Data Set** so you have `coherent-clinical-data-csv/` containing:
   - `patients.csv`
   - `conditions.csv`
   - `medications.csv`
   - `observations.csv`
2. Run the reusable folder cleaner:
   ```bash
   npm run pipeline -- --data ./coherent-clinical-data-csv
   ```
   You can point `--data` at **any folder** with the same four CSV files and different patients.
3. Refresh the website — every count, chart, cleaning rule, privacy proof, and question automatically uses the newly generated `runtime_data/coherent_snapshot.json`.

## Run automated tests

```bash
npm test
```

## What’s inside
- **Home:** Main research question answer, step-by-step funnel chart, and summary board.
- **Add Your Data:** Upload/replace individual CSVs, download sample templates, preview masked rows, or copy the one-command folder loader.
- **Cleaning Summary:** Plain-English counts of every fix and removal, kept-vs-removed chart, searchable masked removal log, and privacy-safe summary CSV download.
- **Privacy & Safety:** Stripped fields, made-up IDs, before/after date-shifting proof, small-group protection (`< 10` refused), combined-query subtraction risk explanation, and Ready-to-Share Safety Checklist.
- **Ask a Question:** Featured official question (with Original vs. Shifted date toggle) plus an interactive counts-only question builder.
- **Test Mistakes:** Five live bad-input tests (wrong lab unit, impossible date, unknown patient, too-narrow query, messy drug label).
- **About & Notes:** Readable one-page summary covering design choices, limits, what was left out, and the honest AI log.

See `ONE_PAGE_SUMMARY.md` for the concise project write-up and `DEMO_SCRIPT.md` for a quick walkthrough script.
