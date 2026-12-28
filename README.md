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
   Open `http://localhost:3000`. The site loads the real dataset automatically if `runtime_data/coherent_snapshot.json`, `data/coherent_snapshot.json.gz`, `coherent-clinical-data-csv/`, or the four root CSV files are present; otherwise it falls back to 120 clearly labeled sample patients.

## Load any matching dataset with one command

Do **not** commit or upload the raw CSV files (they are listed in `.gitignore`).

1. Place the four Coherent CSV files (`patients.csv`, `conditions.csv`, `medications.csv`, `observations.csv`) in a folder.
2. Run the reusable folder cleaner:
   ```bash
   npm run pipeline -- --data ./coherent-clinical-data-csv
   ```
   (Or `--data .` if the four CSVs are in the project root.)
3. Refresh the website — every count, chart, cleaning rule, privacy proof, sensitivity check, and question automatically uses the newly generated `runtime_data/coherent_snapshot.json`.

> **Data note for Vercel deployment:** Raw `*.csv` files are never committed. For live serverless hosting, `data/coherent_snapshot.json.gz` (2.34 MB) holds only the **derived, de-identified** cohort (made-up `PT-` IDs only — zero names, SSNs, addresses, or original UUIDs) and aggregate statistics.

## Run automated tests

```bash
npm run lint
npm test
npm run build
```

## What’s inside (6 pages)
- **Home:** Main research question answer (`66`), **Why 66, not 70?** decision-impact sensitivity card (proving 4 patients with same-day-only HbA1c readings are properly excluded), step-by-step funnel chart, and summary board.
- **Cleaning Summary:** Plain-English counts of every fix and removal, kept-vs-removed chart with compact `K`/`M` axis labels, searchable masked removal log, and privacy-safe summary CSV download.
- **Privacy & Safety:** Stripped fields, made-up IDs, before/after date-shifting proof (`66` = `66`), small-group protection (`< 10` refused), combined-query subtraction risk explanation, and Ready-to-Share Safety Checklist.
- **Ask a Question:** Featured official question (Original vs. Shifted date toggle), one-click presets (*Main question*, *Hypertension + Lisinopril*, *Too-narrow `< 10`*, and **live 2-step Differencing attack block**), and an interactive counts-only question builder with **per-session differencing-attack protection**.
- **Test Mistakes:** Interactive **Break It Yourself** live input sandbox (test any date, HbA1c value/unit, or drug label directly against the real cleaning functions) plus five pre-built live bad-input tests.
- **About & Notes:** Readable one-page summary covering design choices, limits, what was left out, and the honest AI log.

See [ONE_PAGE_SUMMARY.md](ONE_PAGE_SUMMARY.md) for the concise project write-up and [DEMO_SCRIPT.md](DEMO_SCRIPT.md) for a 3-minute walkthrough script.

## Honest engineering limits & security notes
- **Synthetic demo only (no auth/RBAC):** This platform runs exclusively on synthetic MITRE Coherent data. Before connecting any real clinical data, add authenticated user accounts, role-based access control, TLS, and legal/compliance review.
- **Session & rate-limit storage:** Differencing-attack query history uses **server-issued HMAC-signed `HttpOnly` cookies** (`vc_sess`) — client-supplied session headers are ignored — and per-IP sliding-window rate limits. Across multiple serverless instances, move session history and rate limits to a shared store (e.g., Redis or PostgreSQL).
- **Pseudonymization ≠ anonymization:** Replacing IDs and shifting dates reduces direct exposure, but deterministic transforms can still link across releases if secrets are mishandled.
- **No browser file upload UI:** Intentionally omitted from the public explorer; reusable ingestion runs via `npm run pipeline -- --data <folder>`.
