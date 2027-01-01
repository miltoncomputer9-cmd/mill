import React, { useState } from 'react';
import {
  LayoutDashboard,
  Users,
  ScanLine,
  FileText,
  Settings,
  Menu,
  X,
  Sun,
  Moon,
  RefreshCw,
  LogOut,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { PageId } from '../types';
import { useApp } from '../context/AppContext';
import { toBanglaDigits } from '../utils/format';
import { PWAInstallButton } from './PWAInstallButton';

interface NavItem {
  id: PageId;
  label: string;
  shortLabel?: string;
  icon: React.FC<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'হোম', shortLabel: 'হোম', icon: LayoutDashboard },
  { id: 'scan-bill', label: 'বিল স্ক্যান', shortLabel: 'স্ক্যান', icon: ScanLine },
  { id: 'customers', label: 'গ্রাহক', shortLabel: 'গ্রাহক', icon: Users },
  { id: 'monthly-bills', label: 'সব বিল', shortLabel: 'বিল', icon: FileText },
  { id: 'settings', label: 'সেটিংস', shortLabel: 'সেটিংস', icon: Settings },
];

const MOBILE_BOTTOM_IDS: PageId[] = [
  'dashboard',
  'scan-bill',
  'customers',
  'monthly-bills',
  'settings',
];

const PAGE_TITLES: Partial<Record<PageId, string>> = {
  'new-customer': 'নতুন গ্রাহক যোগ',
  'backup-sync': 'ব্যাকআপ ও সিঙ্ক',
};

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    activePage,
    setActivePage,
    settings,
    toggleTheme,
    isOnline,
    isSyncing,
    pendingSyncCount,
    syncNow,
    user,
    handleLogout,
    confirm,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const currentTitle =
    NAV_ITEMS.find((n) => n.id === activePage)?.label ||
    PAGE_TITLES[activePage] ||
    settings.shopName ||
    'পল্লী বাজার বিল সেবা';

  const handleNavClick = (id: PageId) => {
    setActivePage(id);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const onLogoutClick = async () => {
    const ok = await confirm({
      title: 'সাইন আউট করবেন?',
      message:
        pendingSyncCount > 0
          ? `আপনার ডিভাইসে ${toBanglaDigits(pendingSyncCount)}টি সিঙ্ক না হওয়া রেকর্ড রয়েছে। সেগুলো ডিভাইসে সুরক্ষিত থাকবে। তবুও সাইন আউট করতে চান?`
          : 'আপনি কি আপনার Google অ্যাকাউন্ট থেকে সাইন আউট করতে চান?',
      confirmLabel: 'সাইন আউট',
      danger: false,
    });
    if (ok) await handleLogout();
  };

  return (
    <div className="min-h-screen bg-[#f4f6f8] text-slate-900 dark:bg-[#0b1120] dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900 sticky top-0 h-screen">
        <div className="flex items-center gap-3 border-b border-slate-200/80 px-5 py-4 dark:border-slate-800">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-emerald-800 text-white shadow-sm">
            <Zap className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-[15px] font-bold text-slate-900 dark:text-white">
              {settings.shopName || 'পল্লী বাজার বিল সেবা'}
            </div>
            <div className="truncate text-xs text-slate-500 dark:text-slate-400">
              পল্লী বিদ্যুৎ বিল খাতা
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              activePage === item.id ||
              (activePage === 'new-customer' && item.id === 'customers') ||
              (activePage === 'backup-sync' && item.id === 'settings');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-emerald-700 text-white font-semibold shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-white' : 'text-slate-400 dark:text-slate-500'}`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200/80 p-3 dark:border-slate-800">
          {user && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-slate-800 dark:text-slate-200">
                  {user.displayName || 'দোকানের মালিক'}
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={onLogoutClick}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400 transition"
                title="সাইন আউট"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[82vw] flex-col bg-white dark:bg-slate-900 shadow-2xl h-full">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-emerald-800 text-white">
                  <Zap className="h-4 w-4" />
                </div>
                <span className="font-bold text-slate-900 dark:text-white truncate">
                  {settings.shopName || 'পল্লী বাজার বিল সেবা'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="মেনু বন্ধ করুন"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-medium transition ${
                      active
                        ? 'bg-emerald-700 text-white font-semibold'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-slate-200 p-4 dark:border-slate-800">
              {user && (
                <button
                  type="button"
                  onClick={onLogoutClick}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <LogOut className="h-4 w-4" />
                  <span>সাইন আউট</span>
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top bar */}
        <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200/90 bg-white/90 px-4 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-700 lg:hidden dark:border-slate-700 dark:text-slate-200"
              aria-label="মেনু খুলুন"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-base sm:text-lg font-bold text-slate-900 dark:text-white whitespace-nowrap">
              {currentTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap mr-1 ${
                isOnline
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {isOnline ? 'অনলাইন' : 'অফলাইন'}
              {pendingSyncCount > 0 && (
                <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                  · {toBanglaDigits(pendingSyncCount)} বাকি
                </span>
              )}
            </span>

            <PWAInstallButton compact />

            <button
              type="button"
              onClick={() => syncNow(false)}
              disabled={isSyncing || !isOnline}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
              title="Google Sheets সিঙ্ক করুন"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">{isSyncing ? 'সিঙ্ক...' : 'সিঙ্ক'}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              aria-label="থিম পরিবর্তন করুন"
            >
              {settings.theme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </header>

        {/* Page body */}
        <main className="flex-1 px-4 py-5 pb-24 sm:px-6 lg:py-6 lg:pb-10 max-w-6xl w-full mx-auto">
          {!isOnline && (
            <div className="no-print mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>অফলাইন মোড — তথ্য ডিভাইসে সেভ হচ্ছে, নেট এলে অটো সিঙ্ক হবে।</span>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="no-print fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 lg:hidden"
        aria-label="মোবাইল নেভিগেশন"
      >
        <div className="grid grid-cols-5">
          {MOBILE_BOTTOM_IDS.map((id) => {
            const item = NAV_ITEMS.find((n) => n.id === id)!;
            const Icon = item.icon;
            const active =
              activePage === id ||
              (activePage === 'new-customer' && id === 'customers') ||
              (activePage === 'backup-sync' && id === 'settings');
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleNavClick(id)}
                className={`relative flex min-h-[58px] flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium transition ${
                  active
                    ? 'text-emerald-700 font-bold dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {active && (
                  <span className="absolute top-0 h-0.5 w-8 rounded-b-full bg-emerald-700 dark:bg-emerald-400" />
                )}
                <Icon className="h-5 w-5" />
                <span className="truncate">{item.shortLabel || item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
