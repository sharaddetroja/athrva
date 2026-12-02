import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  UserPlus,
  CalendarCheck,
  AlertCircle,
  Receipt,
  MapPin,
  Database,
  Download,
  Upload,
  CheckCircle2,
  X,
  Menu,
  Cloud,
  Lock,
  AlertTriangle,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import { api, getBackendStatus, getSavedPin } from './api/client';
import { currentMonthISO, formatINR, todayISO } from './utils/format';
import { downloadFullClinicExcel, downloadFullClinicNotepad } from './utils/exportFiles';
import Dashboard from './pages/Dashboard';
import PatientRegister from './pages/PatientRegister';
import Followups from './pages/Followups';
import PendingPayments from './pages/PendingPayments';
import Expenses from './pages/Expenses';
import CollectPaymentModal from './components/CollectPaymentModal';
import FollowupVisitModal from './components/FollowupVisitModal';

export default function App() {
  const [activePage, setActivePage] = useState('dashboard');
  const [followupInitialTab, setFollowupInitialTab] = useState('dueToday');
  const [refreshKey, setRefreshKey] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [storageMode, setStorageMode] = useState('loading');
  const [pinRequired, setPinRequired] = useState(false);
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [checkingPin, setCheckingPin] = useState(false);

  // Badges for nav
  const [badges, setBadges] = useState({
    pendingCount: 0,
    dueFollowups: 0,
  });

  // Modals
  const [collectTarget, setCollectTarget] = useState(null);
  const [followupTarget, setFollowupTarget] = useState(null);
  const [showBackupModal, setShowBackupModal] = useState(false);

  // Toast
  const [toast, setToast] = useState('');

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  }, []);

  const triggerRefresh = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  useEffect(() => {
    getBackendStatus().then(async (st) => {
      setStorageMode(st.mode);
      if (st.pinRequired) {
        setPinRequired(true);
        const saved = getSavedPin();
        if (saved) {
          try {
            await api.verifyPin(saved);
            setPinUnlocked(true);
            triggerRefresh();
          } catch {
            setPinUnlocked(false);
          }
        }
      } else {
        setPinUnlocked(true);
      }
    });
  }, [triggerRefresh]);

  useEffect(() => {
    if (storageMode === 'loading' || storageMode === 'unconfigured') return;
    if (pinRequired && !pinUnlocked) return;
    api
      .getDashboard(currentMonthISO(), todayISO())
      .then((res) => {
        const cards = res.cards || {};
        setBadges({
          pendingCount: cards.totalPendingPatients || 0,
          dueFollowups: (cards.followupsDueToday || 0) + (cards.overdueFollowups || 0),
        });
      })
      .catch(() => {});
  }, [refreshKey, storageMode, pinRequired, pinUnlocked]);

  const handlePinSubmit = async (e) => {
    e.preventDefault();
    setPinError('');
    setCheckingPin(true);
    try {
      await api.verifyPin(pinInput);
      setPinUnlocked(true);
      setPinInput('');
      triggerRefresh();
    } catch (err) {
      setPinError(err.message);
    } finally {
      setCheckingPin(false);
    }
  };

  const handleMigrateBrowserToCloud = async () => {
    const count = api.getLocalBrowserBackupCount();
    if (!count) return;
    if (
      !window.confirm(
        `Import ${count} record(s) saved previously in this browser into your Cloud Database? This will replace any current cloud rows.`
      )
    ) {
      return;
    }
    try {
      const data = api.getLocalBrowserBackupData();
      const res = await api.restoreBackup(data);
      triggerRefresh();
      setShowBackupModal(false);
      showToast(`Imported ${res.counts.visits} visits & ${res.counts.expenses} expenses to Cloud!`);
    } catch (err) {
      alert(err.message);
    }
  };

  const handleNavigate = (page, opts = {}) => {
    if (page === 'followups' && opts.tab) {
      setFollowupInitialTab(opts.tab);
    }
    setActivePage(page);
    setMobileMenuOpen(false);
  };

  const handleDownloadBackup = async () => {
    try {
      const data = await api.downloadBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `atharva-homeopathy-backup-${todayISO()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup file downloaded.');
    } catch (err) {
      alert(err.message);
    }
  };

  const handleDownloadExcel = async () => {
    try {
      const data = await api.downloadBackup();
      downloadFullClinicExcel(data);
      showToast('Excel file (.xlsx) downloaded.');
    } catch (err) {
      alert(err.message);
    }
  };

  const handleDownloadNotepad = async () => {
    try {
      const data = await api.downloadBackup();
      downloadFullClinicNotepad(data);
      showToast('Notepad file (.txt) downloaded.');
    } catch (err) {
      alert(err.message);
    }
  };

  const handleRestoreFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (
      !window.confirm(
        'Restoring from a backup will replace current records with the backup file. Continue?'
      )
    ) {
      e.target.value = '';
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await api.restoreBackup(parsed);
      triggerRefresh();
      setShowBackupModal(false);
      showToast(`Restored ${res.counts.visits} visits & ${res.counts.expenses} expenses.`);
    } catch (err) {
      alert(`Restore failed: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  };

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'register', label: 'Patient Register', icon: UserPlus },
    {
      id: 'followups',
      label: 'Follow-ups',
      icon: CalendarCheck,
      badge: badges.dueFollowups,
      badgeTone: 'amber',
    },
    {
      id: 'pending',
      label: 'Pending Payments',
      icon: AlertCircle,
      badge: badges.pendingCount,
      badgeTone: 'rose',
    },
    { id: 'expenses', label: 'Daily Expenses', icon: Receipt },
  ];

  const activeNav = navItems.find((item) => item.id === activePage) || navItems[0];

  return (
    <div className="min-h-screen flex bg-[#F5F7F6]">
      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-slate-900/50 md:hidden"
        />
      )}

      {/* Left Vertical Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-68 bg-emerald-950 text-white flex flex-col shadow-xl transition-transform duration-200 md:sticky md:top-0 md:h-screen md:translate-x-0 md:shrink-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Clinic Brand Header */}
        <div className="p-4 border-b border-emerald-900/90">
          <div className="flex items-start justify-between gap-2">
            <div className="flex-1 bg-[#FAFAE8] rounded-xl p-2 shadow-sm border border-emerald-800/40 overflow-hidden">
              <img
                src="./atharva-logo.jpg"
                alt="Atharva Homoeopathy — the natural way to cure | Genetics and cancer research center"
                className="w-full h-auto object-contain rounded-lg"
              />
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="p-1 rounded-lg hover:bg-emerald-900 text-emerald-200 md:hidden cursor-pointer shrink-0"
              aria-label="Close navigation"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="mt-3 pt-2.5 border-t border-emerald-900/70 space-y-1">
            <p className="text-[11px] font-semibold text-emerald-100">
              Dr. Kishan Vasaniya • Dr. Nandini Vasaniya
            </p>
            <p className="text-[11px] text-emerald-200/75 flex items-start gap-1.5 leading-snug">
              <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-300" />
              <span>2nd Floor, Capital Market, Morbi, Gujarat, India</span>
            </p>
          </div>
        </div>

        {/* Vertical Navigation Links */}
        <nav className="flex-1 p-3.5 space-y-1.5 overflow-y-auto">
          <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-emerald-300/60">
            Clinic Menu
          </p>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold transition cursor-pointer ${
                  active
                    ? 'bg-white text-emerald-950 shadow-sm'
                    : 'text-emerald-100/90 hover:bg-emerald-900/80 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-4.5 h-4.5 shrink-0 ${
                      active ? 'text-emerald-700' : 'text-emerald-300'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold leading-none tabular-nums shrink-0 ${
                      active
                        ? item.badgeTone === 'rose'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-800'
                        : item.badgeTone === 'rose'
                        ? 'bg-rose-500 text-white'
                        : 'bg-amber-400 text-slate-950'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer: Lifetime Storage, Download & Backup */}
        <div className="p-3.5 border-t border-emerald-900/90">
          <button
            type="button"
            onClick={() => setShowBackupModal(true)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-emerald-900/90 hover:bg-emerald-800 border border-emerald-700/70 text-xs font-semibold text-emerald-100 transition cursor-pointer"
            title="Download Excel, Notepad, or Backup JSON"
          >
            <Download className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            <span>Download & Backup</span>
          </button>
        </div>
      </aside>

      {/* Right Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Top Bar */}
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="p-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 md:hidden cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 leading-tight">
                {activeNav.label}
              </h2>
              <p className="text-xs text-slate-500 hidden sm:block">
                Atharva Homeopathy • Morbi, Gujarat
              </p>
            </div>
          </div>

          <div
            className={`flex items-center gap-2 text-xs px-3 py-1.5 rounded-full font-semibold border ${
              storageMode === 'unconfigured'
                ? 'text-amber-800 bg-amber-50 border-amber-200'
                : 'text-emerald-800 bg-emerald-50 border-emerald-200'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                storageMode === 'unconfigured' ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
            />
            <span>
              {storageMode === 'postgres'
                ? 'Cloud Sync Active (Laptop & Mobile)'
                : storageMode === 'sqlite'
                ? 'Lifetime Local DB Active'
                : storageMode === 'unconfigured'
                ? 'Cloud Database Setup Required'
                : storageMode === 'browser'
                ? 'Browser Storage Active'
                : 'Connecting...'}
            </span>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
          {storageMode === 'unconfigured' ? (
            <div className="max-w-2xl mx-auto bg-white border border-amber-200 rounded-2xl shadow-sm p-6 sm:p-8 space-y-5">
              <div className="flex items-start gap-3">
                <div className="p-3 rounded-2xl bg-amber-100 text-amber-800 shrink-0">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900">
                    Connect Cloud Database for Laptop & Mobile Sync
                  </h3>
                  <p className="text-sm text-slate-600 mt-1">
                    Your backend API is live on Vercel, and now it just needs your free PostgreSQL
                    database connected so data appears across your laptop, mobile, and shared link.
                  </p>
                </div>
              </div>

              <ol className="space-y-3 text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-4 list-decimal list-inside">
                <li>
                  Open your project in <strong>Vercel Dashboard</strong> → click the{' '}
                  <strong>Storage</strong> tab → <strong>Create Database</strong> → choose{' '}
                  <strong>Neon (Serverless Postgres)</strong> (Free plan) and connect it to this
                  project.
                </li>
                <li>
                  Vercel automatically adds <code className="px-1.5 py-0.5 bg-white border rounded text-xs">DATABASE_URL</code>{' '}
                  to your Environment Variables. *(Optional: add{' '}
                  <code className="px-1.5 py-0.5 bg-white border rounded text-xs">CLINIC_PIN</code>{' '}
                  if you want a login PIN.)*
                </li>
                <li>
                  Go to <strong>Deployments</strong> in Vercel → click <strong>Redeploy</strong>.
                  Tables are created automatically on first load!
                </li>
              </ol>

              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold cursor-pointer"
                >
                  <Cloud className="w-4 h-4" />
                  I Connected Database — Reload App
                </button>
              </div>
            </div>
          ) : pinRequired && !pinUnlocked ? (
            <div className="max-w-sm mx-auto mt-10 bg-white border border-slate-200 rounded-2xl shadow-md p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-emerald-100 text-emerald-800">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Clinic Access PIN</h3>
                  <p className="text-xs text-slate-500">Enter PIN for Atharva Homeopathy</p>
                </div>
              </div>
              <form onSubmit={handlePinSubmit} className="space-y-3">
                <input
                  type="password"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Enter Clinic PIN"
                  autoFocus
                  required
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-emerald-600"
                />
                {pinError && (
                  <p className="text-xs font-semibold text-rose-600">{pinError}</p>
                )}
                <button
                  type="submit"
                  disabled={checkingPin}
                  className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold cursor-pointer disabled:opacity-60"
                >
                  {checkingPin ? 'Checking...' : 'Unlock Clinic'}
                </button>
              </form>
            </div>
          ) : storageMode === 'loading' ? (
            <div className="py-20 text-center text-sm text-slate-500">
              Connecting to Atharva Homeopathy database...
            </div>
          ) : (
            <>
              {activePage === 'dashboard' && (
                <Dashboard
                  onNavigate={handleNavigate}
                  onQuickFollowup={(patient) => setFollowupTarget(patient)}
                  refreshKey={refreshKey}
                />
              )}

              {activePage === 'register' && (
                <PatientRegister
                  onDataChanged={triggerRefresh}
                  onCollectPayment={(visit) => setCollectTarget(visit)}
                  refreshKey={refreshKey}
                />
              )}

              {activePage === 'followups' && (
                <Followups
                  initialTab={followupInitialTab}
                  onAddFollowupVisit={(patient) => setFollowupTarget(patient)}
                  onDataChanged={triggerRefresh}
                  refreshKey={refreshKey}
                />
              )}

              {activePage === 'pending' && (
                <PendingPayments
                  onCollectPayment={(visit) => setCollectTarget(visit)}
                  refreshKey={refreshKey}
                />
              )}

              {activePage === 'expenses' && (
                <Expenses onDataChanged={triggerRefresh} refreshKey={refreshKey} />
              )}
            </>
          )}
        </main>
      </div>

      {/* Collect Payment Modal */}
      {collectTarget && (
        <CollectPaymentModal
          visit={collectTarget}
          onClose={() => setCollectTarget(null)}
          onSuccess={(updatedVisit, collectedAmount) => {
            setCollectTarget(null);
            triggerRefresh();
            showToast(
              `Collected ${formatINR(collectedAmount)} from ${updatedVisit.patient_name}.`
            );
          }}
        />
      )}

      {/* Quick Follow-up Visit Modal */}
      {followupTarget && (
        <FollowupVisitModal
          patient={followupTarget}
          onClose={() => setFollowupTarget(null)}
          onSuccess={(visit) => {
            setFollowupTarget(null);
            triggerRefresh();
            showToast(`Follow-up visit saved for ${visit.patient_name}.`);
          }}
        />
      )}

      {/* Lifetime Storage & Backup Modal */}
      {showBackupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="w-5 h-5 text-emerald-700" />
                <h3 className="text-base font-bold text-slate-900">
                  Lifetime Data Storage & Backup
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowBackupModal(false)}
                className="p-1 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-sm text-slate-600">
              {storageMode === 'postgres' ? (
                <p>
                  Connected to your <strong>Cloud PostgreSQL Database</strong>. All visits,
                  follow-ups, pending payments, and expenses sync live across your laptop, mobile,
                  and shared clinic link.
                </p>
              ) : storageMode === 'sqlite' ? (
                <p>
                  Every visit, payment, and expense is saved immediately to your permanent local
                  SQLite database on disk (
                  <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded text-slate-800">
                    data/atharva-clinic.db
                  </code>
                  ). Closing the browser or restarting your computer will never erase your clinic
                  records.
                </p>
              ) : (
                <p>
                  Running in browser-storage mode. Download a JSON backup anytime to move data
                  between devices.
                </p>
              )}
              {storageMode === 'postgres' && api.getLocalBrowserBackupCount() > 0 && (
                <button
                  type="button"
                  onClick={handleMigrateBrowserToCloud}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-bold text-xs cursor-pointer"
                >
                  <Cloud className="w-4 h-4" />
                  Import {api.getLocalBrowserBackupCount()} Old Browser Record(s) to Cloud DB
                </button>
              )}
              <div className="space-y-2.5 pt-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Download Reports
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleDownloadExcel}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    Excel File (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadNotepad}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs cursor-pointer"
                  >
                    <FileText className="w-4 h-4" />
                    Notepad File (.txt)
                  </button>
                </div>

                <p className="text-xs font-bold uppercase tracking-wider text-slate-500 pt-2">
                  Database Backup & Restore
                </p>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    onClick={handleDownloadBackup}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-xs cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    Backup (.json)
                  </button>
                  <label className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs cursor-pointer">
                    <Upload className="w-4 h-4" />
                    Restore Backup
                    <input
                      type="file"
                      accept="application/json,.json"
                      onChange={handleRestoreFile}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-emerald-900 text-white text-sm font-semibold shadow-xl border border-emerald-700">
          <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
