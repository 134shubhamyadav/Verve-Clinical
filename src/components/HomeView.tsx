import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  HelpCircle,
  LockKeyhole,
  Scale,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CoherentDashboardPayload, SensitivityAnalysis } from '../../shared/types.ts';
import { formatDateTime, formatNumber } from '../lib/format.ts';

interface HomeViewProps {
  data: CoherentDashboardPayload;
  onNavigate: (page: string) => void;
}

export function HomeView({ data, onNavigate }: HomeViewProps) {
  const { researchAnswer, privacy } = data;
  const [sensitivity, setSensitivity] = useState<SensitivityAnalysis | null>(null);

  useEffect(() => {
    fetch('/api/sensitivity')
      .then((r) => (r.ok ? r.json() : null))
      .then((json: SensitivityAnalysis | null) => {
        if (json) setSensitivity(json);
      })
      .catch(() => {});
  }, [data.lastRunId]);

  const displayAnswer = researchAnswer.suppressed
    ? '< 10'
    : formatNumber(researchAnswer.finalCount);

  const funnelChartData = researchAnswer.funnel.map((step) => ({
    name: `Step ${step.step}`,
    fullLabel: step.label,
    count: step.count ?? 0,
    suppressed: step.suppressed,
  }));

  const journeySteps = [
    {
      num: '1',
      title: 'Load the four files',
      desc: 'Connect people, diagnoses, medicines, and lab results from one folder.',
      page: 'cleaning',
      action: 'See loaded totals',
      done: data.files.every((f) => f.rowCount > 0),
    },
    {
      num: '2',
      title: 'Clean up mistakes',
      desc: `Fixed mixed date styles, long drug names, and lab units. Removed ${formatNumber(data.totalRowsRemoved)} bad or repeated rows with clear reasons.`,
      page: 'cleaning',
      action: 'See cleaning report',
      done: true,
    },
    {
      num: '3',
      title: 'Protect every person',
      desc: 'Replaced real names, addresses, and IDs with made-up IDs and shifted each person’s dates together.',
      page: 'privacy',
      action: 'Check privacy proof',
      done: privacy.leakCheckPassed && privacy.dateShiftProof.answersMatch,
    },
    {
      num: '4',
      title: 'Answer research questions',
      desc: 'Share counts only, and automatically hide any answer with fewer than 10 people.',
      page: 'ask',
      action: 'Ask a question',
      done: true,
    },
  ];

  const boardRows = [
    {
      icon: FileSpreadsheet,
      label: 'Rows read',
      value: formatNumber(data.totalRowsRead),
    },
    {
      icon: CheckCircle2,
      label: 'Rows kept',
      value: formatNumber(data.totalRowsKept),
    },
    {
      icon: ClipboardCheck,
      label: 'Rows removed',
      value: formatNumber(data.totalRowsRemoved),
    },
    {
      icon: ShieldCheck,
      label: 'Clean people',
      value: formatNumber(data.cleanPatientCount),
    },
    {
      icon: LockKeyhole,
      label: 'Personal leaks',
      value: privacy.leakCheckPassed ? 'None found' : 'Needs review',
    },
    {
      icon: CalendarClock,
      label: 'After shifting dates',
      value: privacy.dateShiftProof.answersMatch ? 'Same answer' : 'Check dates',
    },
  ];

  return (
    <div className="vc-page-enter space-y-6">
      {data.isSampleData && (
        <div className="dh-panel-soft border-[#1565a8]/25 bg-gradient-to-r from-[#eef7fb] to-[#edf8f5] px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1565a8]/12 text-[#0f4c81]">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-[#0c1f24]">
                Showing a small sample preview — ready for your real files
              </p>
              <p className="text-sm text-[#244048] mt-0.5">
                Explore the full site right now with realistic sample records. Whenever you drop in the{' '}
                <span className="font-medium text-[#0f4c81]">coherent-clinical-data-csv</span> folder, every number updates automatically.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('cleaning')}
            className="dh-btn-blue shrink-0 px-4 py-2 text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            View summary
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
        <div className="space-y-6">
          {/* Hero Answer Card */}
          <section className="dh-panel p-6 sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0f766e]">
              Main Research Question
            </p>
            <h2 className="mt-3 text-2xl sm:text-3xl font-bold text-[#0c1f24] leading-tight">
              {researchAnswer.questionText}
            </h2>

            <div className="mt-6 grid grid-cols-1 md:grid-cols-[auto_minmax(0,1fr)] gap-6 items-center rounded-[20px] bg-gradient-to-br from-[#eff8f7] via-[#f4f9fb] to-[#e4f2f8] border border-[#0d9488]/15 p-5 sm:p-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#566f76]">
                  Matching people
                </p>
                <p className="mt-1 text-5xl sm:text-6xl font-bold tabular-nums dh-gradient-text leading-none">
                  {displayAnswer}
                </p>
                <p className="mt-2 text-xs text-[#244048]">
                  {researchAnswer.suppressed
                    ? 'Hidden because fewer than 10 people matched.'
                    : data.isSampleData
                      ? 'From the sample preview dataset'
                      : `From ${data.dataFolderLabel}`}
                </p>
              </div>

              <div className="space-y-2.5 text-sm text-[#244048] border-t md:border-t-0 md:border-l border-[#0b6e75]/15 pt-4 md:pt-0 md:pl-6">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0d9488] mt-0.5" />
                  <span>
                    <strong className="text-[#0c1f24]">Type 2 diabetes</strong> counted from any date in a person’s history.
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0d9488] mt-0.5" />
                  <span>
                    <strong className="text-[#0c1f24]">First metformin day</strong> is the earliest start date, aged 18 or older.
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0d9488] mt-0.5" />
                  <span>
                    <strong className="text-[#0c1f24]">HbA1c above 5.7%</strong> counts only on a later calendar day than that start date.
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[#0f4c81] mt-0.5" />
                  <span>
                    <strong className="text-[#0c1f24]">Date-shift check:</strong>{' '}
                    {privacy.dateShiftProof.answersMatch
                      ? `Still ${displayAnswer} even after every person’s dates were shifted.`
                      : 'Needs review — shifted count differs.'}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('ask')}
                className="dh-btn-gold px-5 py-2.5 text-sm font-semibold inline-flex items-center gap-2"
              >
                <HelpCircle className="h-4 w-4" />
                Ask your own question
              </button>
              <button
                type="button"
                onClick={() => onNavigate('tests')}
                className="dh-btn-ghost px-5 py-2.5 text-sm font-semibold inline-flex items-center gap-2"
              >
                See how mistakes are caught
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </section>

          {/* Decision Impact / Sensitivity Analysis */}
          {sensitivity && !researchAnswer.suppressed && (
            <section className="dh-panel p-6 sm:p-7">
              <div className="flex items-start gap-3 mb-4">
                <span className="h-10 w-10 rounded-2xl bg-[#e7f1fa] text-[#0f4c81] grid place-items-center shrink-0">
                  <Scale className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-lg font-bold text-[#0c1f24]">
                    Why {formatNumber(sensitivity.strictLaterCount)}, not {formatNumber(sensitivity.sameDayIncludedCount)}?
                  </h3>
                  <p className="text-sm text-[#566f76] mt-0.5">
                    Live sensitivity proof showing how strict date and age rules protect the exact research answer.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-2xl bg-[#eff8f7] border border-[#0d9488]/20 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0f766e]">
                    Strictly later day (&gt;)
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-[#0c1f24]">
                    {formatNumber(sensitivity.strictLaterCount)}
                  </p>
                  <p className="text-xs text-[#244048] mt-1">
                    Official answer using calendar dates as written.
                  </p>
                </div>
                <div className="rounded-2xl bg-[#f4f9fa] border border-[#0b6e75]/12 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0f4c81]">
                    If same-day included (&gt;=)
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-[#0c1f24]">
                    {formatNumber(sensitivity.sameDayIncludedCount)}
                  </p>
                  <p className="text-xs text-[#244048] mt-1">
                    {formatNumber(sensitivity.sameDayDifference)} people had HbA1c on the exact same day and are properly excluded.
                  </p>
                </div>
                <div className="rounded-2xl bg-[#f4f9fa] border border-[#0b6e75]/12 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0f4c81]">
                    Under-18 check
                  </p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-[#0c1f24]">
                    {formatNumber(sensitivity.under18Excluded)}
                  </p>
                  <p className="text-xs text-[#244048] mt-1">
                    Excluded for age &lt; 18 at first dose ({formatNumber(sensitivity.allAgesCount)} across all ages).
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* How the Answer Was Built Chart */}
          <section className="dh-panel p-6 sm:p-7">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 mb-5">
              <div>
                <h3 className="text-lg font-bold text-[#0c1f24]">
                  Step-by-step count breakdown
                </h3>
                <p className="text-sm text-[#566f76] mt-0.5">
                  How the total group narrows down for the main research question.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('cleaning')}
                className="text-sm font-semibold text-[#0f4c81] hover:text-[#0d9488] transition-colors inline-flex items-center gap-1"
              >
                View cleaning rules
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={funnelChartData}
                  margin={{ top: 10, right: 16, left: -12, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(11,110,117,0.12)" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: '#244048', fontSize: 12, fontWeight: 500 }}
                    axisLine={{ stroke: 'rgba(11,110,117,0.18)' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#566f76', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(13,148,136,0.06)' }}
                    contentStyle={{
                      borderRadius: '14px',
                      border: '1px solid rgba(11,110,117,0.16)',
                      boxShadow: '0 12px 28px rgba(15,76,129,0.1)',
                      fontSize: '13px',
                    }}
                    formatter={(value: unknown, _name: unknown, item: { payload?: { suppressed?: boolean; fullLabel?: string } }) => [
                      item.payload?.suppressed ? 'Hidden (< 10 people)' : formatNumber(Number(value)),
                      item.payload?.fullLabel ?? 'People',
                    ]}
                  />
                  <Bar dataKey="count" radius={[10, 10, 0, 0]} animationDuration={650}>
                    {funnelChartData.map((entry, idx) => (
                      <Cell
                        key={entry.name}
                        fill={
                          idx === funnelChartData.length - 1
                            ? '#0d9488'
                            : idx % 2 === 0
                              ? '#0f4c81'
                              : '#1565a8'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {researchAnswer.funnel.map((step) => (
                <div
                  key={step.step}
                  className="rounded-2xl bg-[#f4f9fa] border border-[#0b6e75]/12 px-3.5 py-3"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0f4c81]">
                    Step {step.step}
                  </p>
                  <p className="mt-1 text-xl font-bold tabular-nums text-[#0c1f24]">
                    {step.suppressed ? '< 10' : formatNumber(step.count)}
                  </p>
                  <p className="mt-0.5 text-xs text-[#566f76] leading-snug">{step.label}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Vertical Journey Timeline */}
          <section className="dh-panel p-6 sm:p-7">
            <h3 className="text-lg font-bold text-[#0c1f24]">How this platform works</h3>
            <p className="text-sm text-[#566f76] mt-0.5 mb-6">
              Four plain steps turn messy clinical records into safe, trustworthy answers.
            </p>
            <ol className="dh-stepper space-y-5">
              {journeySteps.map((step) => (
                <li key={step.num} className="flex items-start gap-4">
                  <div className={`dh-step-node ${step.done ? 'dh-step-done' : 'dh-step-idle'}`}>
                    {step.done ? <CheckCircle2 className="h-4 w-4" /> : step.num}
                  </div>
                  <div className="flex-1 min-w-0 pt-0.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-[#0b6e75]/10 last:border-b-0">
                    <div>
                      <p className="text-base font-bold text-[#0c1f24]">{step.title}</p>
                      <p className="text-sm text-[#244048] mt-0.5">{step.desc}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(step.page)}
                      className="text-sm font-semibold text-[#0f766e] hover:text-[#0f4c81] transition-colors inline-flex items-center gap-1 shrink-0"
                    >
                      {step.action}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        {/* Sticky Right Summary Board */}
        <aside className="xl:sticky xl:top-24 space-y-4">
          <div className="dh-board p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0f766e]">
              At a glance
            </p>
            <h3 className="mt-1 text-lg font-bold text-[#0c1f24]">Current Dataset Summary</h3>
            <p className="text-xs text-[#566f76] mt-1">
              Last refreshed {formatDateTime(data.lastRunAt)}
            </p>

            <ul className="mt-4 space-y-2.5">
              {boardRows.map((row) => {
                const Icon = row.icon;
                return (
                  <li key={row.label} className="dh-board-row">
                    <span className="dh-board-icon">
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="text-sm text-[#244048] flex-1 min-w-0 truncate">
                      {row.label}
                    </span>
                    <span className="text-sm font-bold tabular-nums text-[#0c1f24]">
                      {row.value}
                    </span>
                  </li>
                );
              })}
            </ul>

            <div className="mt-5 pt-4 border-t border-[#0b6e75]/12 space-y-2">
              <button
                type="button"
                onClick={() => onNavigate('ask')}
                className="dh-btn-blue w-full py-2.5 text-sm font-semibold"
              >
                Ask a research question
              </button>
              <a
                href="/api/export/summary-csv"
                className="dh-btn-ghost w-full py-2.5 text-sm font-semibold flex items-center justify-center"
              >
                Download summary CSV
              </a>
              <p className="text-[11px] text-[#566f76] text-center pt-1">
                Downloads only safe totals — never individual patient rows.
              </p>
            </div>
          </div>

          <div className="dh-panel-soft p-5">
            <p className="text-sm font-bold text-[#0c1f24]">Safety checklist</p>
            <ul className="mt-3 space-y-2.5">
              {privacy.readinessChecks.map((check) => (
                <li key={check.id} className="flex items-start gap-2 text-xs text-[#244048]">
                  <CheckCircle2
                    className={`h-4 w-4 shrink-0 mt-0.5 ${
                      check.passed ? 'text-[#0d9488]' : 'text-[#b42318]'
                    }`}
                  />
                  <span>{check.label}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
