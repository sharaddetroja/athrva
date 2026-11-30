import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  UserPlus,
  CalendarCheck,
  AlertCircle,
  Receipt,
  Stethoscope,
  MapPin,
  Database,
  Download,
  Upload,
  CheckCircle2,
  X,
  Menu,
} from 'lucide-react';
import { api, getStorageMode } from './api/client';
import { currentMonthISO, formatINR, todayISO } from './utils/format';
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
  const [storageMode, setStorageMode] = useState('sqlite');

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
    getStorageMode().then(setStorageMode);
  }, []);

  useEffect(() => {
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
  }, [refreshKey]);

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
        <div className="p-5 border-b border-emerald-900/90">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-800 border border-emerald-700 flex items-center justify-center shadow-inner shrink-0">
                <Stethoscope className="w-5 h-5 text-emerald-200" />
              </div>
              <div>
                <h1 className="text-lg font-extrabold tracking-tight text-white leading-tight">
                  Atharva Homeopathy
                </h1>
                <p className="text-[11px] font-medium text-emerald-200/90 mt-0.5">
                  Dr. Kishan Vasaniya
                  <br />
                  Dr. Nandini Vasaniya
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="p-1 rounded-lg hover:bg-emerald-900 text-emerald-200 md:hidden cursor-pointer"
              aria-label="Close navigation"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <p className="text-[11px] text-emerald-200/75 flex items-start gap-1.5 mt-3 pt-3 border-t border-emerald-900/70 leading-snug">
            <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-300" />
            <span>2nd Floor, Capital Market, Morbi, Gujarat, India</span>
          </p>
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

        {/* Sidebar Footer: Lifetime Storage & Backup */}
        <div className="p-3.5 border-t border-emerald-900/90">
          <button
            type="button"
            onClick={() => setShowBackupModal(true)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-emerald-900/90 hover:bg-emerald-800 border border-emerald-700/70 text-xs font-semibold text-emerald-100 transition cursor-pointer"
            title="All data is stored permanently in local database. Click to backup or restore."
          >
            <Database className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            <span>Saved Locally • Backup</span>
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

          <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-full font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>Lifetime Local Save Active</span>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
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
              {storageMode === 'sqlite' ? (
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
                  Running in browser-storage mode (static hosting). Every visit, payment, and
                  expense is saved permanently in this browser&apos;s local storage across closes
                  and restarts. Download a JSON backup anytime to move data between devices.
                </p>
              )}
              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Download Backup (.json)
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
