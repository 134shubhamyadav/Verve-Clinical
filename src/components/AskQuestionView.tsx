import { useState, type FormEvent } from 'react';
import { CalendarClock, CheckCircle2, LockKeyhole, Search, ShieldCheck } from 'lucide-react';
import type {
  CoherentDashboardPayload,
  CustomQueryRequest,
  CustomQueryResponse,
} from '../../shared/types.ts';
import { formatNumber } from '../lib/format.ts';

interface AskQuestionViewProps {
  data: CoherentDashboardPayload;
}

export function AskQuestionView({ data }: AskQuestionViewProps) {
  const { researchAnswer, queryOptions, privacy } = data;
  const [useShiftedOfficial, setUseShiftedOfficial] = useState(false);

  const [conditionCode, setConditionCode] = useState('44054006');
  const [medicine, setMedicine] = useState('metformin');
  const [labCode, setLabCode] = useState('4548-4');
  const [labOperator, setLabOperator] = useState<CustomQueryRequest['labOperator']>('>');
  const [labThreshold, setLabThreshold] = useState('5.7');
  const [afterFirstMedOnly, setAfterFirstMedOnly] = useState(true);
  const [minAge, setMinAge] = useState('18');
  const [maxAge, setMaxAge] = useState('120');
  const [useShiftedDates, setUseShiftedDates] = useState(false);

  const [isRunning, setIsRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<CustomQueryResponse | null>(null);

  const activeLab = queryOptions.labs.find((l) => l.value === labCode);

  const runSearch = async (payload: CustomQueryRequest) => {
    setIsRunning(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as CustomQueryResponse & { error?: string };
      if (!res.ok) {
        setErrorMsg(json.error ?? 'Could not run your question.');
        setResult(null);
        return;
      }
      setResult(json);
    } catch {
      setErrorMsg('Unable to reach the server. Please try again.');
    } finally {
      setIsRunning(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsedMin = Number(minAge);
    const parsedMax = Number(maxAge);
    const parsedThreshold = labCode === 'none' ? null : Number(labThreshold);

    if (!Number.isFinite(parsedMin) || !Number.isFinite(parsedMax)) {
      setErrorMsg('Please enter valid numbers for age.');
      return;
    }
    if (labCode !== 'none' && (parsedThreshold === null || !Number.isFinite(parsedThreshold))) {
      setErrorMsg('Please enter a valid number for the lab value.');
      return;
    }

    await runSearch({
      conditionCode,
      medicine,
      labCode,
      labOperator,
      labThreshold: parsedThreshold,
      afterFirstMedOnly,
      minAge: Math.max(0, Math.min(125, Math.round(parsedMin))),
      maxAge: Math.max(0, Math.min(125, Math.round(parsedMax))),
      useShiftedDates,
    });
  };

  const applyPresetNarrow = async () => {
    setConditionCode('44054006');
    setMedicine('metformin');
    setLabCode('4548-4');
    setLabOperator('>');
    setLabThreshold('14.5');
    setAfterFirstMedOnly(true);
    setMinAge('88');
    setMaxAge('95');
    await runSearch({
      conditionCode: '44054006',
      medicine: 'metformin',
      labCode: '4548-4',
      labOperator: '>',
      labThreshold: 14.5,
      afterFirstMedOnly: true,
      minAge: 88,
      maxAge: 95,
      useShiftedDates,
    });
  };

  const applyPresetOfficial = async () => {
    setConditionCode('44054006');
    setMedicine('metformin');
    setLabCode('4548-4');
    setLabOperator('>');
    setLabThreshold('5.7');
    setAfterFirstMedOnly(true);
    setMinAge('18');
    setMaxAge('120');
    await runSearch({
      conditionCode: '44054006',
      medicine: 'metformin',
      labCode: '4548-4',
      labOperator: '>',
      labThreshold: 5.7,
      afterFirstMedOnly: true,
      minAge: 18,
      maxAge: 120,
      useShiftedDates,
    });
  };

  const officialCount = useShiftedOfficial
    ? researchAnswer.shiftedCount
    : researchAnswer.finalCount;

  return (
    <div className="vc-page-enter space-y-6">
      {/* Featured Official Question */}
      <section className="dh-panel p-6 sm:p-7">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
          <div className="flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0f766e]">
              Featured Research Question
            </p>
            <h2 className="mt-1.5 text-xl sm:text-2xl font-bold text-[#0c1f24]">
              {researchAnswer.questionText}
            </h2>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setUseShiftedOfficial(false)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
                  !useShiftedOfficial
                    ? 'bg-[#0f4c81] text-white'
                    : 'bg-[#f0f7f7] text-[#244048] hover:bg-[#e2f0ef]'
                }`}
              >
                Original calendar dates
              </button>
              <button
                type="button"
                onClick={() => setUseShiftedOfficial(true)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all inline-flex items-center gap-1.5 ${
                  useShiftedOfficial
                    ? 'bg-[#0d9488] text-white'
                    : 'bg-[#f0f7f7] text-[#244048] hover:bg-[#e2f0ef]'
                }`}
              >
                <CalendarClock className="h-3.5 w-3.5" />
                Shifted private dates
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-gradient-to-br from-[#eff8f7] to-[#e4f2f8] border border-[#0d9488]/20 px-6 py-4 text-center shrink-0 min-w-[170px]">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#566f76]">
              {useShiftedOfficial ? 'Shifted dates count' : 'Original dates count'}
            </p>
            <p className="mt-1 text-4xl font-bold tabular-nums dh-gradient-text">
              {researchAnswer.suppressed ? '< 10' : formatNumber(officialCount)}
            </p>
            <p className="mt-1 text-[11px] text-[#0f766e] font-semibold">
              {privacy.dateShiftProof.answersMatch
                ? 'Same answer both ways'
                : 'Counts differ — review'}
            </p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {researchAnswer.funnel.map((step) => (
            <div
              key={step.step}
              className="rounded-2xl bg-white border border-[#0b6e75]/12 p-3.5"
            >
              <p className="text-[11px] font-semibold text-[#0f4c81]">Step {step.step}</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-[#0c1f24]">
                {step.suppressed ? '< 10' : formatNumber(step.count)}
              </p>
              <p className="text-xs font-medium text-[#244048] mt-0.5">{step.label}</p>
              <p className="text-[11px] text-[#566f76] mt-1">{step.note}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Counts-Only Builder */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
        <form onSubmit={handleSubmit} className="dh-panel p-6 sm:p-7 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold text-[#0c1f24]">Build your own question</h3>
              <p className="text-sm text-[#566f76]">
                Only safe group counts are returned. Groups smaller than {privacy.minimumGroupSize} are always hidden.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={applyPresetOfficial}
                className="text-xs font-semibold text-[#0f766e] hover:text-[#0f4c81]"
              >
                Load main question
              </button>
              <span className="text-[#566f76]">·</span>
              <button
                type="button"
                onClick={applyPresetNarrow}
                className="text-xs font-semibold text-[#0f4c81] hover:text-[#0d9488]"
              >
                Try too-narrow query
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs font-semibold text-[#244048]">Health condition</span>
              <select
                value={conditionCode}
                onChange={(e) => setConditionCode(e.target.value)}
                className="dh-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
              >
                <option value="any">Any condition</option>
                {queryOptions.conditions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-[#244048]">Started medicine</span>
              <select
                value={medicine}
                onChange={(e) => setMedicine(e.target.value)}
                className="dh-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
              >
                <option value="any">Any medicine</option>
                {queryOptions.medicines.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-[#244048]">Lab test</span>
              <select
                value={labCode}
                onChange={(e) => setLabCode(e.target.value)}
                className="dh-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
              >
                <option value="none">No lab filter</option>
                {queryOptions.labs.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({opt.unit})
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-2.5">
              <label className="block">
                <span className="text-xs font-semibold text-[#244048]">Compare</span>
                <select
                  value={labOperator}
                  disabled={labCode === 'none'}
                  onChange={(e) => setLabOperator(e.target.value as CustomQueryRequest['labOperator'])}
                  className="dh-input mt-1.5 w-full px-2.5 py-2.5 text-sm disabled:opacity-50"
                >
                  <option value=">">&gt; above</option>
                  <option value=">=">&gt;= at least</option>
                  <option value="<">&lt; below</option>
                  <option value="<=">&lt;= at most</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-[#244048]">
                  Value {activeLab ? `(${activeLab.unit})` : ''}
                </span>
                <input
                  type="number"
                  step="0.1"
                  disabled={labCode === 'none'}
                  value={labThreshold}
                  onChange={(e) => setLabThreshold(e.target.value)}
                  className="dh-input mt-1.5 w-full px-3.5 py-2.5 text-sm disabled:opacity-50"
                />
              </label>
            </div>

            <label className="block">
              <span className="text-xs font-semibold text-[#244048]">Minimum age</span>
              <input
                type="number"
                min={0}
                max={125}
                value={minAge}
                onChange={(e) => setMinAge(e.target.value)}
                className="dh-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-[#244048]">Maximum age</span>
              <input
                type="number"
                min={0}
                max={125}
                value={maxAge}
                onChange={(e) => setMaxAge(e.target.value)}
                className="dh-input mt-1.5 w-full px-3.5 py-2.5 text-sm"
              />
            </label>
          </div>

          <div className="flex flex-col sm:flex-row gap-4 pt-1">
            <label className="flex items-center gap-2.5 text-sm text-[#244048] cursor-pointer">
              <input
                type="checkbox"
                checked={afterFirstMedOnly}
                onChange={(e) => setAfterFirstMedOnly(e.target.checked)}
                className="h-4 w-4 accent-[#0d9488]"
              />
              Lab test must be on a later day than first medicine date
            </label>

            <label className="flex items-center gap-2.5 text-sm text-[#244048] cursor-pointer">
              <input
                type="checkbox"
                checked={useShiftedDates}
                onChange={(e) => setUseShiftedDates(e.target.checked)}
                className="h-4 w-4 accent-[#0f4c81]"
              />
              Use shifted private dates
            </label>
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-[#fef2f2] border border-[#b42318]/25 px-4 py-3 text-sm text-[#b42318]">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={isRunning}
            className="dh-btn-gold px-6 py-2.5 text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60"
          >
            <Search className="h-4 w-4" />
            {isRunning ? 'Counting...' : 'Get safe count'}
          </button>
        </form>

        {/* Answer Panel */}
        <aside className="dh-board p-6 xl:sticky xl:top-24">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0f766e]">
            Your Answer
          </p>

          {!result ? (
            <div className="mt-4 rounded-2xl bg-[#f4f9fa] border border-[#0b6e75]/12 p-5 text-sm text-[#566f76]">
              Choose your filters and click <strong className="text-[#0c1f24]">Get safe count</strong>. Or try the <strong className="text-[#0f4c81]">too-narrow query</strong> link to watch our privacy guard refuse a group smaller than {privacy.minimumGroupSize}.
            </div>
          ) : result.allowed ? (
            <div className="mt-4 vc-panel-reveal space-y-4">
              <div className="rounded-2xl bg-gradient-to-br from-[#eff8f7] to-[#e4f2f8] border border-[#0d9488]/20 p-5 text-center">
                <CheckCircle2 className="h-6 w-6 text-[#0d9488] mx-auto" />
                <p className="mt-2 text-5xl font-bold tabular-nums dh-gradient-text">
                  {formatNumber(result.count)}
                </p>
                <p className="mt-1 text-sm font-medium text-[#244048]">people matched</p>
              </div>
              <p className="text-xs text-[#244048]">
                <strong className="text-[#0c1f24]">Filters:</strong> {result.description}
              </p>
              <p className="text-xs text-[#566f76]">
                Date mode: <strong className="text-[#0c1f24]">{result.dateMode === 'shifted' ? 'Shifted private dates' : 'Original calendar dates'}</strong>. No personal details or individual records are ever returned.
              </p>
            </div>
          ) : (
            <div className="mt-4 vc-panel-reveal space-y-4">
              <div className="rounded-2xl bg-[#eef4fb] border border-[#1565a8]/25 p-5 text-center">
                <LockKeyhole className="h-7 w-7 text-[#0f4c81] mx-auto" />
                <p className="mt-2 text-lg font-bold text-[#0f4c81]">Hidden for privacy</p>
                <p className="mt-1 text-sm text-[#244048]">{result.message}</p>
              </div>
              <p className="text-xs text-[#566f76]">
                <strong className="text-[#0c1f24]">Attempted search:</strong> {result.description}
              </p>
            </div>
          )}

          <div className="mt-5 pt-4 border-t border-[#0b6e75]/12 flex items-start gap-2.5 text-xs text-[#566f76]">
            <ShieldCheck className="h-4 w-4 text-[#0d9488] shrink-0 mt-0.5" />
            <span>
              Individual patient rows cannot be viewed or downloaded anywhere on this website.
            </span>
          </div>
        </aside>
      </div>
    </div>
  );
}
