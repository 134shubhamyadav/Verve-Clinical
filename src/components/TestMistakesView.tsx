import { useEffect, useState } from 'react';
import { ChevronDown, RefreshCw, ShieldAlert, ShieldCheck, Wrench } from 'lucide-react';
import type { BadInputTestResult } from '../../shared/types.ts';

export function TestMistakesView() {
  const [tests, setTests] = useState<BadInputTestResult[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadTests = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/tests/bad-inputs');
      const json = (await res.json()) as { tests?: BadInputTestResult[]; error?: string };
      if (!res.ok || !json.tests) {
        setErrorMsg(json.error ?? 'Could not run safety checks.');
        return;
      }
      setTests(json.tests);
      setOpenId(json.tests[0]?.id ?? null);
    } catch {
      setErrorMsg('Unable to reach the server right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTests();
  }, []);

  const badgeForOutcome = (outcome: BadInputTestResult['whatHappened']) => {
    switch (outcome) {
      case 'fixed':
        return { label: 'Cleaned automatically', color: 'text-[#0f766e]', bg: 'bg-[#e3f4f2]', Icon: Wrench };
      case 'refused':
        return { label: 'Refused for privacy', color: 'text-[#0f4c81]', bg: 'bg-[#e7f1fa]', Icon: ShieldCheck };
      case 'blocked':
      default:
        return { label: 'Blocked & logged', color: 'text-[#b42318]', bg: 'bg-[#fef2f2]', Icon: ShieldAlert };
    }
  };

  return (
    <div className="vc-page-enter space-y-6">
      <section className="dh-panel p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0f766e]">
            Try Breaking It
          </p>
          <h2 className="mt-1.5 text-2xl font-bold text-[#0c1f24]">
            Five bad inputs tested live against our rules
          </h2>
          <p className="mt-1 text-sm text-[#244048] max-w-2xl">
            Every test runs through the exact same cleaner and privacy guard that handle your real files. Click any test to compare before and after.
          </p>
        </div>
        <button
          type="button"
          onClick={loadTests}
          disabled={loading}
          className="dh-btn-blue px-4 py-2.5 text-sm font-semibold inline-flex items-center gap-2 shrink-0 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Run all tests again
        </button>
      </section>

      {errorMsg && (
        <div className="dh-panel-soft p-5 text-sm text-[#b42318] border-[#b42318]/25">
          {errorMsg}
        </div>
      )}

      {loading && tests.length === 0 ? (
        <div className="dh-panel p-8 text-center text-sm text-[#566f76]">
          Running live safety tests...
        </div>
      ) : (
        <section className="vc-stagger space-y-4">
          {tests.map((test) => {
            const isOpen = openId === test.id;
            const meta = badgeForOutcome(test.whatHappened);
            const Icon = meta.Icon;
            return (
              <div key={test.id} className="dh-panel-soft overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenId(isOpen ? null : test.id)}
                  className="w-full p-5 sm:p-6 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#f6fbfb]/60"
                >
                  <div className="flex items-start gap-3.5">
                    <span className={`h-10 w-10 rounded-2xl grid place-items-center shrink-0 ${meta.bg} ${meta.color}`}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-base font-bold text-[#0c1f24]">{test.title}</p>
                      <p className="text-sm text-[#566f76] mt-0.5">Input: {test.whatWasSent}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 pl-13 sm:pl-0 shrink-0">
                    <span className={`text-xs font-semibold ${meta.color}`}>{meta.label}</span>
                    <ChevronDown
                      className={`h-4 w-4 text-[#566f76] transition-transform duration-300 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </button>

                <div className="vc-accordion" data-open={isOpen}>
                  <div className="vc-accordion-inner">
                    <div className="px-5 sm:px-6 pb-6 pt-2 border-t border-[#0b6e75]/10 space-y-4">
                      <div>
                        <p className="text-sm font-bold text-[#0c1f24]">{test.headline}</p>
                        <p className="text-sm text-[#244048] mt-1">{test.plainExplanation}</p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="rounded-2xl bg-[#f7f9fa] border border-[#0b6e75]/12 p-4">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#566f76]">
                            What went in
                          </p>
                          <dl className="mt-2 space-y-1.5 text-xs">
                            {Object.entries(test.beforeExample).map(([k, v]) => (
                              <div key={k} className="flex justify-between gap-3">
                                <dt className="font-mono text-[#566f76]">{k}</dt>
                                <dd className="font-medium text-[#0c1f24] text-right">
                                  {v === null ? '—' : String(v)}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </div>

                        <div className="rounded-2xl bg-[#f0f9f8] border border-[#0d9488]/20 p-4">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0f766e]">
                            What came out
                          </p>
                          {test.afterExample ? (
                            <dl className="mt-2 space-y-1.5 text-xs">
                              {Object.entries(test.afterExample).map(([k, v]) => (
                                <div key={k} className="flex justify-between gap-3">
                                  <dt className="font-mono text-[#0f766e]">{k}</dt>
                                  <dd className="font-semibold text-[#0c1f24] text-right">
                                    {v === null ? '—' : String(v)}
                                  </dd>
                                </div>
                              ))}
                            </dl>
                          ) : (
                            <p className="mt-2 text-xs font-medium text-[#244048]">
                              Safely removed from the clean store and recorded in the cleaning report.
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
