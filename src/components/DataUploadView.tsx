import { useState, type ChangeEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  RefreshCw,
  RotateCcw,
  Terminal,
  Upload,
} from 'lucide-react';
import type { CoherentDashboardPayload, CoherentSlot } from '../../shared/types.ts';
import { formatBytes, formatFileLabel, formatNumber } from '../lib/format.ts';

interface DataUploadViewProps {
  data: CoherentDashboardPayload;
  busySlot: CoherentSlot | null;
  isBusy: boolean;
  onUploadFile: (slot: CoherentSlot, file: File) => Promise<void>;
  onRerun: () => Promise<void>;
  onResetSample: () => Promise<void>;
}

const CLI_COMMAND = 'npm run pipeline -- --data ./coherent-clinical-data-csv';

export function DataUploadView({
  data,
  busySlot,
  isBusy,
  onUploadFile,
  onRerun,
  onResetSample,
}: DataUploadViewProps) {
  const [previewSlot, setPreviewSlot] = useState<CoherentSlot>('patients');
  const [copied, setCopied] = useState(false);

  const activeFile = data.files.find((f) => f.slot === previewSlot) ?? data.files[0];

  const handleFileChange = async (slot: CoherentSlot, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await onUploadFile(slot, file);
  };

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(CLI_COMMAND);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be blocked in restricted contexts
    }
  };

  return (
    <div className="vc-page-enter space-y-6">
      {/* Intro & Actions */}
      <section className="dh-panel p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#0f766e]">
            Your Source Files
          </p>
          <h2 className="mt-1.5 text-2xl font-bold text-[#0c1f24]">
            Add or replace the four clinical CSV files
          </h2>
          <p className="mt-1 text-sm text-[#244048] max-w-2xl">
            Every file connects safely by patient ID. Upload smaller CSVs directly below, or process the full 340 MB folder from one command when you’re ready.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isBusy}
            onClick={onRerun}
            className="dh-btn-blue px-4 py-2.5 text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${isBusy && !busySlot ? 'animate-spin' : ''}`} />
            Re-check files
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onResetSample}
            className="dh-btn-ghost px-4 py-2.5 text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60"
          >
            <RotateCcw className="h-4 w-4" />
            Use sample preview
          </button>
        </div>
      </section>

      {/* Four File Cards */}
      <section className="vc-stagger grid grid-cols-1 md:grid-cols-2 gap-5">
        {data.files.map((file) => {
          const uploadingThis = busySlot === file.slot;
          const isSample = file.status === 'sample';
          return (
            <div key={file.slot} className="dh-panel-soft p-5 sm:p-6 flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="h-10 w-10 rounded-2xl bg-[#e4f3f2] text-[#0f766e] grid place-items-center shrink-0">
                      <FileSpreadsheet className="h-5 w-5" />
                    </span>
                    <div>
                      <h3 className="text-base font-bold text-[#0c1f24]">{file.filename}</h3>
                      <p className="text-xs text-[#566f76]">{formatFileLabel(file.slot)}</p>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold inline-flex items-center gap-1 ${
                      isSample ? 'text-[#1565a8]' : 'text-[#0f766e]'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {isSample ? 'Sample preview' : 'Uploaded'}
                  </span>
                </div>

                <p className="mt-3 text-sm text-[#244048]">{file.description}</p>

                <div className="mt-4 grid grid-cols-3 gap-2.5 rounded-2xl bg-[#f4f9fa] border border-[#0b6e75]/10 p-3">
                  <div>
                    <p className="text-[11px] text-[#566f76]">Rows read</p>
                    <p className="text-sm font-bold tabular-nums text-[#0c1f24]">
                      {formatNumber(file.rowCount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#566f76]">Kept</p>
                    <p className="text-sm font-bold tabular-nums text-[#0f766e]">
                      {formatNumber(file.keptRows)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#566f76]">File size</p>
                    <p className="text-sm font-bold tabular-nums text-[#0c1f24]">
                      {formatBytes(file.sizeBytes)}
                    </p>
                  </div>
                </div>
                <p className="mt-2.5 text-xs text-[#566f76]">
                  Connects using column <span className="font-mono font-semibold text-[#0f4c81]">{file.expectedJoinColumn}</span> · {formatNumber(file.removedRows)} removed
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-[#0b6e75]/10">
                <label
                  className={`dh-btn-gold px-4 py-2 text-sm font-semibold inline-flex items-center gap-2 cursor-pointer ${
                    isBusy ? 'opacity-60 pointer-events-none' : ''
                  }`}
                >
                  <Upload className="h-4 w-4" />
                  {uploadingThis ? 'Processing...' : 'Replace CSV'}
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    disabled={isBusy}
                    onChange={(e) => handleFileChange(file.slot, e)}
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setPreviewSlot(file.slot)}
                  className="dh-btn-ghost px-3.5 py-2 text-sm font-medium"
                >
                  Preview rows
                </button>

                <a
                  href={`/api/download-sample/${file.slot}`}
                  className="ml-auto text-xs font-semibold text-[#0f4c81] hover:text-[#0d9488] inline-flex items-center gap-1"
                >
                  <Download className="h-3.5 w-3.5" />
                  Sample CSV
                </a>
              </div>
            </div>
          );
        })}
      </section>

      {/* One-Command Folder Loader */}
      <section className="dh-panel p-6 sm:p-7">
        <div className="flex items-start gap-3">
          <span className="h-10 w-10 rounded-2xl bg-[#e7f1fa] text-[#0f4c81] grid place-items-center shrink-0">
            <Terminal className="h-5 w-5" />
          </span>
          <div className="flex-1 min-w-0">
            <h3 className="text-lg font-bold text-[#0c1f24]">
              Ready for the full 340 MB folder?
            </h3>
            <p className="text-sm text-[#244048] mt-1">
              Because <span className="font-medium">observations.csv</span> has nearly 1.5 million rows, it’s fastest to point the cleaner directly at your unzipped folder. No patient IDs or answers are stored in the code — you can run it on any folder with the same four files.
            </p>
            <div className="mt-4 flex flex-col sm:flex-row sm:items-center gap-2.5">
              <code className="flex-1 rounded-2xl bg-[#0c1f24] text-[#d5f3ef] px-4 py-3 text-xs sm:text-sm font-mono overflow-x-auto">
                {CLI_COMMAND}
              </code>
              <button
                type="button"
                onClick={handleCopyCommand}
                className="dh-btn-ghost px-4 py-2.5 text-sm font-semibold inline-flex items-center justify-center gap-2 shrink-0"
              >
                {copied ? <Check className="h-4 w-4 text-[#0d9488]" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="text-xs text-[#566f76] mt-2.5">
              After it finishes, refresh this page and every chart, count, and question will use your real data folder automatically. Raw data files are ignored by Git so you never accidentally upload them.
            </p>
          </div>
        </div>
      </section>

      {/* Safe Preview Table */}
      <section className="dh-panel p-6 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <div>
            <h3 className="text-lg font-bold text-[#0c1f24]">
              Safe preview — first 5 rows
            </h3>
            <p className="text-sm text-[#566f76]">
              Names, SSNs, addresses, and real IDs are automatically hidden before anything is shown on screen.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {data.files.map((f) => (
              <button
                key={f.slot}
                type="button"
                onClick={() => setPreviewSlot(f.slot)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                  previewSlot === f.slot
                    ? 'bg-[#0f4c81] text-white shadow-sm'
                    : 'bg-[#f0f7f7] text-[#244048] hover:bg-[#e1f0ef]'
                }`}
              >
                {f.filename}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[#0b6e75]/14 bg-white">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#f2f8f8] border-b border-[#0b6e75]/12">
                {activeFile.columns.map((col) => (
                  <th
                    key={col}
                    className="px-3.5 py-2.5 font-semibold text-[#0c1f24] whitespace-nowrap"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#0b6e75]/10">
              {activeFile.previewRows.map((row, rIdx) => (
                <tr key={`${activeFile.slot}-${rIdx}`} className="hover:bg-[#f6fbfb]">
                  {activeFile.columns.map((col) => {
                    const val = row[col];
                    const isHidden = val === '[hidden]';
                    return (
                      <td
                        key={col}
                        className={`px-3.5 py-2.5 whitespace-nowrap ${
                          isHidden
                            ? 'text-[#566f76] italic'
                            : col.toLowerCase() === 'id' || col.toLowerCase() === 'patient'
                              ? 'font-mono text-[#0f4c81] font-medium'
                              : 'text-[#244048]'
                        }`}
                      >
                        {val === null || val === undefined || val === '' ? '—' : String(val)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
