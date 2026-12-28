import { AlertTriangle, CalendarClock, CheckCircle2, EyeOff, LockKeyhole, ShieldCheck } from 'lucide-react';
import type { CoherentDashboardPayload } from '../../shared/types.ts';
import { formatNumber } from '../lib/format.ts';

interface PrivacySafetyViewProps {
  data: CoherentDashboardPayload;
}

export function PrivacySafetyView({ data }: PrivacySafetyViewProps) {
  const { privacy, researchAnswer } = data;
  const proof = privacy.dateShiftProof;

  return (
    <div className="vc-page-enter space-y-6">
      {/* Intro */}
      <section className="dh-panel p-6 sm:p-7">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0f766e]">
          Privacy & Safety
        </p>
        <h2 className="mt-1.5 text-2xl font-bold text-[#0c1f24]">
          How people stay private while answers stay accurate
        </h2>
        <p className="mt-1.5 text-sm text-[#244048] max-w-3xl">
          Every person’s real identity is stripped out as soon as the files are read. Researchers only ever see group counts — never names, addresses, ID numbers, or single-person rows.
        </p>
      </section>

      {/* 3 Core Protections */}
      <section className="vc-stagger grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="dh-panel-soft p-5 sm:p-6">
          <span className="h-10 w-10 rounded-2xl bg-[#e3f4f2] text-[#0f766e] grid place-items-center">
            <EyeOff className="h-5 w-5" />
          </span>
          <h3 className="mt-4 text-base font-bold text-[#0c1f24]">Real details stripped out</h3>
          <p className="mt-1.5 text-sm text-[#244048]">
            Names, SSNs, driver’s licenses, passport numbers, street addresses, and exact birth dates are removed before answers are calculated.
          </p>
          <ul className="mt-3 space-y-1.5 text-xs text-[#566f76]">
            {privacy.hiddenFields.map((field) => (
              <li key={field} className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-[#0d9488]" />
                {field}
              </li>
            ))}
          </ul>
        </div>

        <div className="dh-panel-soft p-5 sm:p-6">
          <span className="h-10 w-10 rounded-2xl bg-[#e7f1fa] text-[#0f4c81] grid place-items-center">
            <LockKeyhole className="h-5 w-5" />
          </span>
          <h3 className="mt-4 text-base font-bold text-[#0c1f24]">Made-up patient IDs</h3>
          <p className="mt-1.5 text-sm text-[#244048]">
            Every real ID is swapped for a consistent made-up code (like <span className="font-mono text-[#0f4c81]">PT-A1B2C3</span>) so the four files still connect without revealing who anyone is.
          </p>
          <div className="mt-4 rounded-xl bg-[#f4f9fa] border border-[#0b6e75]/10 px-3.5 py-2.5 text-xs text-[#244048]">
            {privacy.leakCheckPassed
              ? `Leak check passed — ${formatNumber(privacy.leakTokensChecked)} sample names, IDs, and SSNs checked, none found in outputs.`
              : 'Warning: leak check flagged a value — please review before sharing.'}
          </div>
        </div>

        <div className="dh-panel-soft p-5 sm:p-6">
          <span className="h-10 w-10 rounded-2xl bg-[#e3f4f2] text-[#0f766e] grid place-items-center">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <h3 className="mt-4 text-base font-bold text-[#0c1f24]">No groups smaller than {privacy.minimumGroupSize}</h3>
          <p className="mt-1.5 text-sm text-[#244048]">
            Any question that matches fewer than {privacy.minimumGroupSize} people is automatically refused so nobody can be singled out in a small count.
          </p>
          <div className="mt-4 rounded-xl bg-[#f4f9fa] border border-[#0b6e75]/10 px-3.5 py-2.5 text-xs text-[#244048]">
            Important note: replacing IDs hides direct identity, not every possible clue — that is why small-group blocking and date shifting both work together.
          </div>
        </div>
      </section>

      {/* Date Shifting Proof Section */}
      <section className="dh-panel p-6 sm:p-7">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="h-10 w-10 rounded-2xl bg-[#e7f1fa] text-[#0f4c81] grid place-items-center shrink-0">
              <CalendarClock className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-lg font-bold text-[#0c1f24]">
                Bonus: Date shifting keeps the exact same answer
              </h3>
              <p className="text-sm text-[#244048] mt-1 max-w-2xl">
                {proof.methodSummary}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 rounded-2xl bg-gradient-to-r from-[#eff8f7] to-[#e9f2f9] border border-[#0d9488]/20 px-5 py-3.5 shrink-0">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#566f76]">
                Original dates
              </p>
              <p className="text-2xl font-bold tabular-nums text-[#0f4c81]">
                {researchAnswer.suppressed ? '< 10' : formatNumber(proof.originalQuestionCount)}
              </p>
            </div>
            <span className="text-[#566f76] font-bold text-lg">=</span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#566f76]">
                Shifted dates
              </p>
              <p className="text-2xl font-bold tabular-nums text-[#0d9488]">
                {researchAnswer.suppressed ? '< 10' : formatNumber(proof.shiftedQuestionCount)}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 overflow-x-auto rounded-2xl border border-[#0b6e75]/14 bg-white">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#f2f8f8] border-b border-[#0b6e75]/12 text-xs text-[#0c1f24]">
                <th className="px-4 py-3 font-semibold">Made-up ID</th>
                <th className="px-4 py-3 font-semibold">Days moved</th>
                <th className="px-4 py-3 font-semibold">Birth year (masked)</th>
                <th className="px-4 py-3 font-semibold">Shifted birth year</th>
                <th className="px-4 py-3 font-semibold">First metformin day</th>
                <th className="px-4 py-3 font-semibold">Shifted metformin day</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0b6e75]/10">
              {proof.sampleShifts.map((row) => (
                <tr key={row.fakeId} className="hover:bg-[#f6fbfb]">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-[#0f4c81]">
                    {row.fakeId}
                  </td>
                  <td className="px-4 py-3 tabular-nums font-medium text-[#0f766e]">
                    {row.shiftDays > 0 ? `+${row.shiftDays} days` : `${row.shiftDays} days`}
                  </td>
                  <td className="px-4 py-3 text-[#566f76]">{row.originalBirthExample}</td>
                  <td className="px-4 py-3 text-[#0c1f24]">{row.shiftedBirthExample}</td>
                  <td className="px-4 py-3 text-[#566f76]">{row.originalFirstMedExample ?? '—'}</td>
                  <td className="px-4 py-3 font-medium text-[#0c1f24]">
                    {row.shiftedFirstMedExample ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Combined Query Risk + Ready-to-Share Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="dh-panel p-6 sm:p-7">
          <div className="flex items-start gap-3">
            <span className="h-10 w-10 rounded-2xl bg-[#e7f1fa] text-[#0f4c81] grid place-items-center shrink-0">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-lg font-bold text-[#0c1f24]">
                Can someone trick the system with two questions?
              </h3>
              <p className="mt-2 text-sm text-[#244048] leading-relaxed">
                {privacy.combinedQueryRiskNote}
              </p>
            </div>
          </div>
          <div className="mt-5 rounded-2xl bg-[#f4f9fa] border border-[#0b6e75]/12 p-4 space-y-2 text-xs text-[#244048]">
            {(() => {
              const diabetesStep = researchAnswer.funnel.find((f) => f.step === '2');
              const baseCount = !diabetesStep?.suppressed && diabetesStep?.count ? diabetesStep.count : null;
              return (
                <>
                  <p className="font-semibold text-[#0c1f24]">How subtraction reveals one person:</p>
                  <p>
                    Question A: “People with diabetes” →{' '}
                    <strong className="tabular-nums">{baseCount !== null ? formatNumber(baseCount) : 'N'}</strong>
                  </p>
                  <p>
                    Question B: “People with diabetes, excluding one narrow age slice” →{' '}
                    <strong className="tabular-nums">{baseCount !== null ? formatNumber(baseCount - 1) : 'N − 1'}</strong>
                  </p>
                  <p className="text-[#0f4c81] font-medium">
                    Subtracting A minus B reveals 1 person even though neither question showed a number under {privacy.minimumGroupSize} — which is why our live differencing guard blocks overlapping queries isolating fewer than {privacy.minimumGroupSize} people.
                  </p>
                </>
              );
            })()}
          </div>
        </section>

        <section className="dh-panel p-6 sm:p-7">
          <h3 className="text-lg font-bold text-[#0c1f24]">Ready-to-Share Safety Checklist</h3>
          <p className="text-sm text-[#566f76] mt-0.5 mb-4">
            Our built-in safety check runs automatically every time the data is refreshed.
          </p>
          <ul className="space-y-3">
            {privacy.readinessChecks.map((check) => (
              <li
                key={check.id}
                className="flex items-start gap-3 rounded-2xl bg-white border border-[#0b6e75]/12 p-3.5"
              >
                <CheckCircle2
                  className={`h-5 w-5 shrink-0 mt-0.5 ${
                    check.passed ? 'text-[#0d9488]' : 'text-[#b42318]'
                  }`}
                />
                <div>
                  <p className="text-sm font-bold text-[#0c1f24]">{check.label}</p>
                  <p className="text-xs text-[#566f76] mt-0.5">{check.summary}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
