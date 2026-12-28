import { useMemo, useState } from 'react';
import { CheckCircle2, Download, Search, Trash2, Wrench } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CoherentDashboardPayload } from '../../shared/types.ts';
import { formatFileLabel, formatNumber } from '../lib/format.ts';

interface CleaningViewProps {
  data: CoherentDashboardPayload;
}

export function CleaningView({ data }: CleaningViewProps) {
  const [search, setSearch] = useState('');
  const [fileFilter, setFileFilter] = useState<string>('all');

  const chartData = data.files.map((f) => ({
    name: f.filename.replace('.csv', ''),
    Kept: f.keptRows,
    Removed: f.removedRows,
  }));

  const filteredRejections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.rejectionSamples.filter((row) => {
      if (fileFilter !== 'all' && row.file !== fileFilter) return false;
      if (!q) return true;
      return (
        row.rule.toLowerCase().includes(q) ||
        row.reason.toLowerCase().includes(q) ||
        row.file.toLowerCase().includes(q)
      );
    });
  }, [data.rejectionSamples, search, fileFilter]);

  const totalFixed = data.cleaningRules
    .filter((r) => r.outcome === 'fixed')
    .reduce((acc, r) => acc + r.affectedRows, 0);

  return (
    <div className="vc-page-enter space-y-6">
      {/* Top summary */}
      <section className="dh-panel p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0f766e]">
            Nothing Silently Dropped
          </p>
          <h2 className="mt-1.5 text-2xl font-bold text-[#0c1f24]">
            What we fixed, what we removed, and why
          </h2>
          <p className="mt-1 text-sm text-[#244048] max-w-2xl">
            Every row that needed fixing or could not be trusted is counted below with a plain reason.
          </p>
        </div>
        <a
          href="/api/export/summary-csv"
          className="dh-btn-gold px-5 py-2.5 text-sm font-semibold inline-flex items-center gap-2 shrink-0"
        >
          <Download className="h-4 w-4" />
          Download summary CSV
        </a>
      </section>

      {/* Big 3 numbers */}
      <section className="vc-stagger grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="dh-panel-soft p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#566f76]">Rows kept</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-[#0f766e]">
            {formatNumber(data.totalRowsKept)}
          </p>
          <p className="mt-1 text-xs text-[#244048]">Clean records connected across all four files.</p>
        </div>
        <div className="dh-panel-soft p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#566f76]">Values tidied</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-[#0f4c81]">
            {formatNumber(totalFixed)}
          </p>
          <p className="mt-1 text-xs text-[#244048]">Dates trimmed, drug names simplified, lab units converted.</p>
        </div>
        <div className="dh-panel-soft p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#566f76]">Rows removed</p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-[#0c1f24]">
            {formatNumber(data.totalRowsRemoved)}
          </p>
          <p className="mt-1 text-xs text-[#244048]">Repeats, unknown people, impossible dates, and bad units.</p>
        </div>
      </section>

      {/* Chart + Rules Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start">
        <section className="dh-panel p-6 sm:p-7">
          <h3 className="text-lg font-bold text-[#0c1f24]">Every rule applied</h3>
          <p className="text-sm text-[#566f76] mt-0.5 mb-5">
            Exact counts for each cleaning decision so you can double-check the math.
          </p>

          <div className="space-y-3.5">
            {data.cleaningRules.map((rule) => {
              const isFixed = rule.outcome === 'fixed';
              return (
                <div
                  key={rule.id}
                  className="rounded-2xl border border-[#0b6e75]/12 bg-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:border-[#0d9488]/30 transition-colors"
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`mt-0.5 h-9 w-9 rounded-full grid place-items-center shrink-0 ${
                        isFixed ? 'bg-[#e3f4f2] text-[#0f766e]' : 'bg-[#e8f1fa] text-[#0f4c81]'
                      }`}
                    >
                      {isFixed ? <Wrench className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                    </span>
                    <div>
                      <p className="text-sm font-bold text-[#0c1f24]">{rule.title}</p>
                      <p className="text-xs text-[#566f76] mt-0.5">
                        {formatFileLabel(rule.file)} · {isFixed ? 'Automatically cleaned' : 'Safely removed'}
                      </p>
                      <p className="text-sm text-[#244048] mt-2">{rule.explanation}</p>
                      <p className="text-xs text-[#0f4c81] mt-1.5 font-medium">
                        Why it matters: {rule.whyItMatters}
                      </p>
                    </div>
                  </div>
                  <div className="sm:text-right shrink-0 pl-12 sm:pl-0">
                    <p className="text-2xl font-bold tabular-nums text-[#0c1f24]">
                      {formatNumber(rule.affectedRows)}
                    </p>
                    <p className="text-[11px] text-[#566f76]">rows affected</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="dh-panel p-6 sm:p-7 xl:sticky xl:top-24">
          <h3 className="text-lg font-bold text-[#0c1f24]">Kept vs. removed by file</h3>
          <p className="text-sm text-[#566f76] mt-0.5 mb-5">
            Visual check across all four clinical files.
          </p>
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(11,110,117,0.12)" vertical={false} />
                <XAxis
                  dataKey="name"
                  interval={0}
                  tick={{ fill: '#244048', fontSize: 11 }}
                  axisLine={{ stroke: 'rgba(11,110,117,0.18)' }}
                  tickLine={false}
                />
                <YAxis
                  width={50}
                  tick={{ fill: '#566f76', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) =>
                    v >= 1_000_000
                      ? `${(v / 1_000_000).toFixed(1)}M`
                      : v >= 1_000
                        ? `${Math.round(v / 1_000)}K`
                        : String(v)
                  }
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '14px',
                    border: '1px solid rgba(11,110,117,0.16)',
                    fontSize: '13px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Kept" fill="#0d9488" radius={[8, 8, 0, 0]} animationDuration={600} />
                <Bar dataKey="Removed" fill="#0f4c81" radius={[8, 8, 0, 0]} animationDuration={600} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-4 rounded-2xl bg-[#f3f9f9] border border-[#0b6e75]/10 p-4 flex items-start gap-2.5">
            <CheckCircle2 className="h-4 w-4 text-[#0d9488] shrink-0 mt-0.5" />
            <p className="text-xs text-[#244048]">
              Removed records are never mixed into research answers. Personal details inside the log are replaced with made-up references.
            </p>
          </div>
        </section>
      </div>

      {/* Searchable Log of Sample Removed Rows */}
      <section className="dh-panel p-6 sm:p-7">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-4">
          <div>
            <h3 className="text-lg font-bold text-[#0c1f24]">Examples of removed rows</h3>
            <p className="text-sm text-[#566f76]">
              Showing up to {data.rejectionSamples.length} sample entries with masked IDs so no personal details appear.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-4 w-4 text-[#566f76] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search reason..."
                className="dh-input pl-9 pr-3 py-2 text-sm w-48"
              />
            </div>
            <select
              value={fileFilter}
              onChange={(e) => setFileFilter(e.target.value)}
              className="dh-input px-3 py-2 text-sm"
            >
              <option value="all">All files</option>
              <option value="patients">patients.csv</option>
              <option value="conditions">conditions.csv</option>
              <option value="medications">medications.csv</option>
              <option value="observations">observations.csv</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[#0b6e75]/14 bg-white">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#f2f8f8] border-b border-[#0b6e75]/12 text-xs text-[#0c1f24]">
                <th className="px-4 py-3 font-semibold">File</th>
                <th className="px-4 py-3 font-semibold">Row</th>
                <th className="px-4 py-3 font-semibold">Issue</th>
                <th className="px-4 py-3 font-semibold">Masked Ref</th>
                <th className="px-4 py-3 font-semibold">Why it was removed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0b6e75]/10">
              {filteredRejections.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-[#566f76] text-sm">
                    No removed rows matched your filter.
                  </td>
                </tr>
              ) : (
                filteredRejections.map((row) => (
                  <tr key={row.id} className="hover:bg-[#f6fbfb]">
                    <td className="px-4 py-3 font-medium text-[#0c1f24] whitespace-nowrap">
                      {row.file}.csv
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[#566f76]">#{row.rowNumber}</td>
                    <td className="px-4 py-3 font-semibold text-[#0f4c81] whitespace-nowrap">
                      {row.rule}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#566f76] whitespace-nowrap">
                      {row.maskedRef}
                    </td>
                    <td className="px-4 py-3 text-[#244048]">{row.reason}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
