import { useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  ClipboardList,
  FlaskConical,
  HelpCircle,
  Home,
  Menu,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type { CoherentDashboardPayload, CoherentSlot } from '../shared/types.ts';
import { AboutView } from './components/AboutView.tsx';
import { AskQuestionView } from './components/AskQuestionView.tsx';
import { CleaningView } from './components/CleaningView.tsx';
import { DataUploadView } from './components/DataUploadView.tsx';
import { HomeView } from './components/HomeView.tsx';
import { PrivacySafetyView } from './components/PrivacySafetyView.tsx';
import { TestMistakesView } from './components/TestMistakesView.tsx';

type PageId = 'home' | 'upload' | 'cleaning' | 'privacy' | 'ask' | 'tests' | 'about';

interface NavItem {
  id: PageId;
  label: string;
  subtitle: string;
  icon: typeof Home;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', subtitle: 'Overview & main answer', icon: Home },
  { id: 'upload', label: 'Add Your Data', subtitle: 'Load or swap the four CSV files', icon: Upload },
  { id: 'cleaning', label: 'Cleaning Summary', subtitle: 'What was fixed or removed', icon: ClipboardList },
  { id: 'privacy', label: 'Privacy & Safety', subtitle: 'Made-up IDs & shifted dates', icon: ShieldCheck },
  { id: 'ask', label: 'Ask a Question', subtitle: 'Safe counts-only explorer', icon: HelpCircle },
  { id: 'tests', label: 'Test Mistakes', subtitle: 'Five live bad-input checks', icon: FlaskConical },
  { id: 'about', label: 'About & Notes', subtitle: 'Limits, choices & AI log', icon: BookOpen },
];

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [data, setData] = useState<CoherentDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busySlot, setBusySlot] = useState<CoherentSlot | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const showToast = (kind: 'success' | 'error', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => setToast(null), 4200);
  };

  const fetchOverview = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/overview');
      const json = (await res.json()) as CoherentDashboardPayload & { error?: string };
      if (!res.ok) {
        showToast('error', json.error ?? 'Could not load your dataset summary.');
        return;
      }
      setData(json);
    } catch {
      showToast('error', 'Unable to connect to the server. Please refresh.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchOverview();
  }, []);

  const handleNavigate = (page: string) => {
    const valid = NAV_ITEMS.find((item) => item.id === page);
    if (valid) {
      setActivePage(valid.id);
      setMobileMenuOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleUploadFile = async (slot: CoherentSlot, file: File) => {
    setIsBusy(true);
    setBusySlot(slot);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(`/api/files/${slot}`, {
        method: 'POST',
        body: formData,
      });
      const json = (await res.json()) as CoherentDashboardPayload & { error?: string };
      if (!res.ok) {
        showToast('error', json.error ?? `Could not process ${file.name}.`);
        return;
      }
      setData(json);
      showToast('success', `${slot}.csv updated and cleaned successfully.`);
    } catch {
      showToast('error', `Upload failed for ${file.name}. Please try again.`);
    } finally {
      setBusySlot(null);
      setIsBusy(false);
    }
  };

  const handleRerun = async () => {
    setIsBusy(true);
    try {
      const res = await fetch('/api/pipeline/run', { method: 'POST' });
      const json = (await res.json()) as CoherentDashboardPayload & { error?: string };
      if (!res.ok) {
        showToast('error', json.error ?? 'Could not re-check the files.');
        return;
      }
      setData(json);
      showToast('success', 'All four files re-checked and updated.');
    } catch {
      showToast('error', 'Could not reach the server to re-check files.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleResetSample = async () => {
    setIsBusy(true);
    try {
      const res = await fetch('/api/sample/reset', { method: 'POST' });
      const json = (await res.json()) as CoherentDashboardPayload & { error?: string };
      if (!res.ok) {
        showToast('error', json.error ?? 'Could not restore the sample preview.');
        return;
      }
      setData(json);
      showToast('success', 'Sample preview restored.');
    } catch {
      showToast('error', 'Could not restore the sample preview.');
    } finally {
      setIsBusy(false);
    }
  };

  const currentNav = NAV_ITEMS.find((item) => item.id === activePage) ?? NAV_ITEMS[0];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="px-2 pb-5 mb-3 border-b border-[#0b6e75]/12 flex items-center gap-3">
        <span className="h-10 w-10 rounded-2xl bg-gradient-to-br from-[#0f4c81] via-[#0b7a80] to-[#109e78] text-white grid place-items-center shadow-sm shrink-0">
          <Activity className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="font-bold text-base text-[#0c1f24] leading-tight truncate">
            Verve Clinical
          </p>
          <p className="text-[11px] text-[#566f76] truncate">Safe clinical data explorer</p>
        </div>
      </div>

      <nav className="space-y-1.5 flex-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-full text-left text-sm font-semibold transition-all ${
                active
                  ? 'bg-gradient-to-r from-[#0f4c81] to-[#0d9488] text-white shadow-sm'
                  : 'text-[#244048] hover:bg-[#e8f4f3] hover:text-[#0c1f24]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="mt-4 pt-4 border-t border-[#0b6e75]/12 px-2">
        <p className="text-xs font-semibold text-[#0c1f24]">
          {data?.isSampleData ? 'Sample preview active' : 'Real folder connected'}
        </p>
        <p className="text-[11px] text-[#566f76] mt-0.5 leading-snug">
          {data?.isSampleData
            ? 'Ready for you to add coherent-clinical-data-csv anytime.'
            : data?.dataFolderLabel ?? 'Your uploaded files'}
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-[264px] shrink-0 p-4 sticky top-0 h-screen">
        <div className="dh-panel w-full p-4">{renderSidebarContent()}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="vc-backdrop-in fixed inset-0 bg-[#0c1f24]/35 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="vc-drawer-in relative w-[280px] max-w-[85vw] h-full bg-[#f8fbfb] p-4 shadow-2xl border-r border-[#0b6e75]/15">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-4 top-4 h-8 w-8 rounded-full bg-[#e6f3f2] text-[#0c1f24] grid place-items-center"
            >
              <X className="h-4 w-4" />
            </button>
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-30 px-4 sm:px-6 lg:px-8 pt-4">
          <div className="dh-panel rounded-[22px] px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden h-9 w-9 rounded-full bg-[#e8f4f3] text-[#0c1f24] grid place-items-center shrink-0"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-[#0c1f24] truncate">
                  {currentNav.label}
                </h1>
                <p className="text-xs text-[#566f76] truncate hidden sm:block">
                  {currentNav.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {activePage !== 'ask' && (
                <button
                  type="button"
                  onClick={() => handleNavigate('ask')}
                  className="dh-btn-gold px-4 sm:px-5 py-2 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
                >
                  <HelpCircle className="h-4 w-4" />
                  <span>Ask a Question</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Feedback Toast */}
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 max-w-sm vc-panel-reveal">
            <div
              className={`rounded-2xl px-4 py-3 text-sm font-medium shadow-xl border ${
                toast.kind === 'success'
                  ? 'bg-[#0c1f24] text-white border-[#0d9488]/40'
                  : 'bg-[#fef2f2] text-[#b42318] border-[#b42318]/25'
              }`}
            >
              {toast.text}
            </div>
          </div>
        )}

        {/* Active Page Body */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {loading || !data ? (
            <div className="dh-panel p-10 text-center space-y-2">
              <p className="text-base font-bold text-[#0c1f24]">Getting your dataset ready...</p>
              <p className="text-sm text-[#566f76]">
                Checking the four clinical files and making sure personal details stay hidden.
              </p>
            </div>
          ) : activePage === 'home' ? (
            <HomeView data={data} onNavigate={handleNavigate} />
          ) : activePage === 'upload' ? (
            <DataUploadView
              data={data}
              busySlot={busySlot}
              isBusy={isBusy}
              onUploadFile={handleUploadFile}
              onRerun={handleRerun}
              onResetSample={handleResetSample}
            />
          ) : activePage === 'cleaning' ? (
            <CleaningView data={data} />
          ) : activePage === 'privacy' ? (
            <PrivacySafetyView data={data} />
          ) : activePage === 'ask' ? (
            <AskQuestionView data={data} />
          ) : activePage === 'tests' ? (
            <TestMistakesView />
          ) : (
            <AboutView data={data} />
          )}
        </main>
      </div>
    </div>
  );
}
