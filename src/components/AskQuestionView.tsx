import { useMemo, useState, type FormEvent } from 'react';
import { CalendarClock, CheckCircle2, LockKeyhole, MessageSquare, RotateCcw, Search, Send, ShieldAlert, ShieldCheck } from 'lucide-react';
import type {
  ChatQueryResponse,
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
  const [sessionCount, setSessionCount] = useState(0);

  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatQueryResponse[]>([]);

  const EXAMPLE_QUESTIONS = [
    'How many patients aged 18 or over when they started metformin, with type 2 diabetes, had at least one HbA1c above 5.7% after their first metformin date?',
    'How many hypertension patients on lisinopril have systolic BP above 140 after starting?',
    'How many patients with type 2 diabetes aged 88 to 95 have HbA1c above 14.5%?',
    'List patient names and SSNs with diabetes',
  ];

  const sessionId = useMemo(() => {
    const key = 'verve_query_session_id';
    try {
      const existing = window.sessionStorage.getItem(key);
      if (existing) return existing;
      const created = `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      window.sessionStorage.setItem(key, created);
      return created;
    } catch {
      return 'browser-session';
    }
  }, []);

  const activeLab = queryOptions.labs.find((l) => l.value === labCode);

  const runSearch = async (payload: CustomQueryRequest) => {
    setIsRunning(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-session-id': sessionId },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as CustomQueryResponse & { error?: string };
      if (!res.ok) {
        setErrorMsg(json.error ?? 'Could not run your question.');
        setResult(null);
        return;
      }
      setResult(json);
      if (typeof json.sessionQueryCount === 'number') setSessionCount(json.sessionQueryCount);
    } catch {
      setErrorMsg('Unable to reach the server. Please try again.');
    } finally {
      setIsRunning(false);
    }
  };

  const resetSessionHistory = async () => {
    try {
      await fetch('/api/query/reset-history', {
        method: 'POST',
        headers: { 'x-session-id': sessionId },
      });
      setSessionCount(0);
      setResult(null);
      setErrorMsg(null);
    } catch {
      setErrorMsg('Could not reset session history.');
    }
  };

  const askChatbot = async (rawText: string) => {
    const question = rawText.trim();
    if (question.length < 3) return;
    setChatBusy(true);
    setChatInput('');
    try {
      const res = await fetch('/api/chat-query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-session-id': sessionId },
        body: JSON.stringify({ question }),
      });
      const json = (await res.json()) as ChatQueryResponse & { error?: string };
      if (!res.ok) {
        setErrorMsg(json.error ?? 'Could not answer that sentence.');
        return;
      }
      setChatMessages((prev) => [...prev, json]);
      if (typeof json.sessionQueryCount === 'number') setSessionCount(json.sessionQueryCount);
    } catch {
      setErrorMsg('Unable to reach the server. Please try again.');
    } finally {
      setChatBusy(false);
    }
  };

  const handleChatSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await askChatbot(chatInput);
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

  const applyPresetDifferencing = async () => {
    // Runs Ages 0–90 (135 people), then Ages 0–88 (diff = 6 < 10) so the live guard blocks it!
    setConditionCode('44054006');
    setMedicine('any');
    setLabCode('none');
    setAfterFirstMedOnly(false);
    setMinAge('0');
    setMaxAge('90');
    await fetch('/api/query/reset-history', { method: 'POST', headers: { 'x-session-id': sessionId } });
    await fetch('/api/query', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-session-id': sessionId },
      body: JSON.stringify({
        conditionCode: '44054006',
        medicine: 'any',
        labCode: 'none',
        labOperator: '>',
        labThreshold: null,
        afterFirstMedOnly: false,
        minAge: 0,
        maxAge: 90,
        useShiftedDates: false,
      }),
    });
    setMinAge('0');
    setMaxAge('88');
    await runSearch({
      conditionCode: '44054006',
      medicine: 'any',
      labCode: 'none',
      labOperator: '>',
      labThreshold: null,
      afterFirstMedOnly: false,
      minAge: 0,
      maxAge: 88,
      useShiftedDates: false,
    });
  };

  const applyPresetLisinopril = async () => {
    setConditionCode('59621000');
    setMedicine('lisinopril');
    setLabCode('8480-6');
    setLabOperator('>');
    setLabThreshold('140');
    setAfterFirstMedOnly(true);
    setMinAge('18');
    setMaxAge('120');
    await runSearch({
      conditionCode: '59621000',
      medicine: 'lisinopril',
      labCode: '8480-6',
      labOperator: '>',
      labThreshold: 140,
      afterFirstMedOnly: true,
      minAge: 18,
      maxAge: 120,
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

      {/* Plain-English Sentence Chatbot */}
      <section className="dh-panel p-6 sm:p-7 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="h-10 w-10 rounded-2xl bg-[#e3f4f2] text-[#0f766e] grid place-items-center shrink-0">
              <MessageSquare className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-lg font-bold text-[#0c1f24]">Ask in plain English</h3>
              <p className="text-sm text-[#566f76]">
                Type any research question as a normal sentence. Runs 100% locally — no external AI APIs, no hallucinated numbers, and the same privacy &amp; differencing guards apply.
              </p>
            </div>
          </div>
          {chatMessages.length > 0 && (
            <button
              type="button"
              onClick={() => setChatMessages([])}
              className="text-xs font-semibold text-[#566f76] hover:text-[#0c1f24] shrink-0"
            >
              Clear chat
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {EXAMPLE_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={chatBusy}
              onClick={() => void askChatbot(q)}
              className="rounded-full bg-[#f0f7f7] hover:bg-[#e1f0ef] border border-[#0b6e75]/14 px-3.5 py-1.5 text-xs font-medium text-[#244048] text-left transition-colors disabled:opacity-50"
            >
              {q.length > 68 ? `${q.slice(0, 68)}…` : q}
            </button>
          ))}
        </div>

        {chatMessages.length > 0 && (
          <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
            {chatMessages.map((msg, idx) => (
              <div key={`${idx}-${msg.question.slice(0, 12)}`} className="space-y-2">
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#0f4c81] text-white px-4 py-2.5 text-sm">
                    {msg.question}
                  </div>
                </div>
                <div className="flex justify-start">
                  <div
                    className={`max-w-[90%] rounded-2xl rounded-tl-sm px-4 py-3 text-sm border ${
                      msg.allowed
                        ? 'bg-[#eff8f7] border-[#0d9488]/25 text-[#0c1f24]'
                        : 'bg-[#fef2f2] border-[#b42318]/25 text-[#0c1f24]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {msg.allowed ? (
                        <CheckCircle2 className="h-4 w-4 text-[#0d9488] shrink-0 mt-0.5" />
                      ) : (
                        <ShieldAlert className="h-4 w-4 text-[#b42318] shrink-0 mt-0.5" />
                      )}
                      <div className="space-y-2">
                        <p className="font-medium">
                          {msg.allowed && msg.count !== null ? (
                            <>
                              <span className="text-xl font-bold tabular-nums text-[#0f766e] mr-2">
                                {formatNumber(msg.count)}
                              </span>
                              <span>{msg.reply}</span>
                            </>
                          ) : (
                            msg.reply
                          )}
                        </p>
                        {msg.understoodTags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            <span className="text-[11px] font-semibold text-[#566f76] self-center mr-0.5">
                              Understood:
                            </span>
                            {msg.understoodTags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded-full bg-white border border-[#0b6e75]/18 px-2.5 py-0.5 text-[11px] font-medium text-[#244048]"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleChatSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder="Ask a question, e.g. How many patients aged 18+ on metformin with diabetes have HbA1c above 5.7% after their first dose?"
            className="dh-input flex-1 px-4 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={chatBusy || chatInput.trim().length < 3}
            className="dh-btn-gold px-5 py-2.5 text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0 disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            {chatBusy ? 'Checking...' : 'Ask'}
          </button>
        </form>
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
                Main question
              </button>
              <span className="text-[#566f76]">·</span>
              <button
                type="button"
                onClick={applyPresetLisinopril}
                className="text-xs font-semibold text-[#0f766e] hover:text-[#0f4c81]"
              >
                Hypertension + Lisinopril
              </button>
              <span className="text-[#566f76]">·</span>
              <button
                type="button"
                onClick={applyPresetNarrow}
                className="text-xs font-semibold text-[#0f4c81] hover:text-[#0d9488]"
              >
                Too-narrow (&lt;10)
              </button>
              <span className="text-[#566f76]">·</span>
              <button
                type="button"
                onClick={applyPresetDifferencing}
                className="text-xs font-semibold text-[#b42318] hover:text-[#0f4c81]"
              >
                Test differencing block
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
              <div
                className={`rounded-2xl p-5 text-center border ${
                  result.blockedReason === 'differencing_risk'
                    ? 'bg-[#fef2f2] border-[#b42318]/25'
                    : 'bg-[#eef4fb] border-[#1565a8]/25'
                }`}
              >
                {result.blockedReason === 'differencing_risk' ? (
                  <ShieldAlert className="h-7 w-7 text-[#b42318] mx-auto" />
                ) : (
                  <LockKeyhole className="h-7 w-7 text-[#0f4c81] mx-auto" />
                )}
                <p
                  className={`mt-2 text-lg font-bold ${
                    result.blockedReason === 'differencing_risk' ? 'text-[#b42318]' : 'text-[#0f4c81]'
                  }`}
                >
                  {result.blockedReason === 'differencing_risk'
                    ? 'Differencing attack blocked'
                    : 'Hidden for privacy'}
                </p>
                <p className="mt-1 text-sm text-[#244048]">{result.message}</p>
              </div>
              <p className="text-xs text-[#566f76]">
                <strong className="text-[#0c1f24]">Attempted search:</strong> {result.description}
              </p>
            </div>
          )}

          <div className="mt-5 pt-4 border-t border-[#0b6e75]/12 space-y-2.5 text-xs text-[#566f76]">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-[#0d9488] shrink-0 mt-0.5" />
              <span>
                Live differencing guard active ({sessionCount} saved {sessionCount === 1 ? 'query' : 'queries'} in this session). Overlapping queries isolating &lt; {privacy.minimumGroupSize} people are blocked automatically.
              </span>
            </div>
            {sessionCount > 0 && (
              <button
                type="button"
                onClick={resetSessionHistory}
                className="text-xs font-semibold text-[#0f4c81] hover:text-[#0d9488] inline-flex items-center gap-1.5"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Clear session query history
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
