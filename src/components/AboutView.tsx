import { BookOpen, CheckCircle2, Info, ShieldCheck, Sparkles } from 'lucide-react';
import { formatNumber } from '../lib/format.ts';
import type { CoherentDashboardPayload } from '../../shared/types.ts';

interface AboutViewProps {
  data: CoherentDashboardPayload;
}

export function AboutView({ data }: AboutViewProps) {
  const aiLogRows = [
    {
      usedFor: 'Planning the cleaner rules and website layout',
      wentWrong: 'The very first draft used a generic starter layout and colors that looked too close to a reference page.',
      changed: 'Redesigned from scratch with an original green-and-blue clinical palette and plain-English wording for regular visitors.',
    },
    {
      usedFor: 'Building the file upload and safety checks',
      wentWrong: 'An early upload handler was missing an early return after rejecting a bad file type, and a readiness check referenced a renamed field.',
      changed: 'Fixed both bugs, added strict CSV-only checks, and wrote automated tests to verify every rule.',
    },
    {
      usedFor: 'Matching the official healthcare challenge data',
      wentWrong: 'Initially assumed custom column names before reading the official four-file Coherent Data Set description.',
      changed: 'Rebuilt the cleaner to match patients.csv, conditions.csv, medications.csv, and observations.csv exactly — with a streaming line reader ready for 1.48 million lab rows.',
    },
    {
      usedFor: 'Checking privacy claims',
      wentWrong: 'Draft copy could have sounded like replacing IDs guarantees complete anonymity.',
      changed: 'Added an honest note explaining how made-up IDs differ from full anonymization, plus a clear example of two-question subtraction attacks.',
    },
  ];

  return (
    <div className="vc-page-enter space-y-6">
      {/* Intro */}
      <section className="dh-panel p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0f766e]">
          About & Notes
        </p>
        <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold text-[#0c1f24]">
          One-page summary: design choices, limits, and our AI log
        </h2>
        <p className="mt-2 text-sm text-[#244048] max-w-3xl leading-relaxed">
          Verve Clinical turns four raw synthetic patient spreadsheets into a clean, private summary website where researchers can ask safe group questions without ever seeing a real name, address, or individual patient row.
        </p>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Design & Bonus */}
        <section className="dh-panel p-6 sm:p-7 space-y-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-[#0f4c81]" />
            <h3 className="text-lg font-bold text-[#0c1f24]">How it was designed</h3>
          </div>
          <ul className="space-y-3 text-sm text-[#244048]">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-[#0d9488] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#0c1f24]">Works on any matching folder:</strong> No patient IDs or final numbers are typed into the code. Point one command at any folder with the same four CSV files.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-[#0d9488] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#0c1f24]">Handles large lab files smoothly:</strong> Streams rows one line at a time — currently loaded {formatNumber(data.files.find((f) => f.slot === 'observations')?.rowCount ?? 0)} rows from <span className="font-mono text-xs">observations.csv</span> without freezing.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-[#0d9488] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#0c1f24]">Calendar dates as written:</strong> Trims timestamps straight to YYYY-MM-DD so time-zone differences never shift a day boundary.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Sparkles className="h-4 w-4 text-[#0f4c81] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#0c1f24]">Bonus features included:</strong> Deterministic per-person date shifting that proves the research answer stays identical, plus an automatic Ready-to-Share Safety Checklist.
              </span>
            </li>
          </ul>
        </section>

        {/* Limits & What We Left Out */}
        <section className="dh-panel p-6 sm:p-7 space-y-4">
          <div className="flex items-center gap-2.5">
            <Info className="h-5 w-5 text-[#0f4c81]" />
            <h3 className="text-lg font-bold text-[#0c1f24]">Limits & what we left out</h3>
          </div>
          <ul className="space-y-3 text-sm text-[#244048]">
            <li className="flex items-start gap-2.5">
              <span className="h-2 w-2 rounded-full bg-[#1565a8] mt-2 shrink-0" />
              <span>
                <strong className="text-[#0c1f24]">Current dataset status:</strong> {data.isSampleData ? `Currently showing ${formatNumber(data.cleanPatientCount)} synthetic sample patients so you can explore every screen before loading a real folder.` : `Currently showing ${formatNumber(data.cleanPatientCount)} clean patients loaded from ${data.dataFolderLabel}.`}
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="h-2 w-2 rounded-full bg-[#1565a8] mt-2 shrink-0" />
              <span>
                <strong className="text-[#0c1f24]">No individual record downloads:</strong> We intentionally left out row-by-row patient exports and personal profile views to reduce accidental exposure.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="h-2 w-2 rounded-full bg-[#1565a8] mt-2 shrink-0" />
              <span>
                <strong className="text-[#0c1f24]">Not full legal compliance by itself:</strong> Hiding names and shifting dates lowers risk strongly, but real hospital use would also require user logins, query budgets, noise/rounding, and legal review.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="h-2 w-2 rounded-full bg-[#1565a8] mt-2 shrink-0" />
              <span>
                <strong className="text-[#0c1f24]">Combined-question risk:</strong> Asking two almost-identical questions and subtracting them can reveal a single person. We explain how we would defend against that on the Privacy &amp; Safety page.
              </span>
            </li>
          </ul>
        </section>
      </div>

      {/* Honest AI Log */}
      <section className="dh-panel p-6 sm:p-7">
        <div className="flex items-start gap-3 mb-5">
          <span className="h-10 w-10 rounded-2xl bg-[#e3f4f2] text-[#0f766e] grid place-items-center shrink-0">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-lg font-bold text-[#0c1f24]">Honest AI log</h3>
            <p className="text-sm text-[#566f76]">
              What AI helped build, what it got wrong along the way, and what we changed or rejected.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[#0b6e75]/14 bg-white">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#f2f8f8] border-b border-[#0b6e75]/12 text-xs text-[#0c1f24]">
                <th className="px-4 py-3 font-semibold">What AI was used for</th>
                <th className="px-4 py-3 font-semibold">What went wrong</th>
                <th className="px-4 py-3 font-semibold">What we changed or rejected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0b6e75]/10">
              {aiLogRows.map((row) => (
                <tr key={row.usedFor} className="hover:bg-[#f6fbfb] align-top">
                  <td className="px-4 py-3.5 font-semibold text-[#0c1f24]">{row.usedFor}</td>
                  <td className="px-4 py-3.5 text-[#566f76]">{row.wentWrong}</td>
                  <td className="px-4 py-3.5 text-[#244048]">{row.changed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-xs text-[#566f76]">
          Data attribution: Designed for the Coherent Data Set (MITRE, CC BY 4.0) synthetic clinical records. No real patient data is used anywhere.
        </p>
      </section>
    </div>
  );
}
