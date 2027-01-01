import React from 'react';
import { FileSpreadsheet, ShieldCheck, ScanLine, WifiOff, Moon, Sun, Zap } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PWAInstallButton } from './PWAInstallButton';

export const SignedOutLanding: React.FC = () => {
  const { handleLogin, isLoggingIn, authNotice, settings, toggleTheme, pendingSyncCount } = useApp();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex flex-col">
      {/* Clean top bar */}
      <header className="w-full border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-sm">
              <Zap className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
              পল্লী বাজার বিল সেবা
            </span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="থিম পরিবর্তন করুন"
            >
              {settings.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main connect area */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center px-4 py-10 sm:px-6">
        <div className="grid w-full grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7 space-y-6">
            <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              Palli Bazar Bill Seba · শুধু পল্লী বিদ্যুৎ
            </p>
            <h1 className="text-3xl font-bold leading-tight tracking-tight text-slate-900 dark:text-white sm:text-4xl lg:text-[42px] text-balance">
              বিদ্যুৎ বিলের সহজ ও নির্ভরযোগ্য হিসাব
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
              আপনার টেলিকম দোকানের সকল পল্লী বিদ্যুৎ গ্রাহকের তালিকা, মাসিক বিল, আংশিক টাকা সংগ্রহ,
              বকেয়া ও অগ্রিম হিসাব, AI বিল স্ক্যান এবং প্রিন্ট রসিদ পরিচালনা করুন সম্পূর্ণ নিরাপদে আপনার নিজস্ব
              Google Sheets এবং Google Drive-এ।
            </p>

            <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
              <div className="flex items-start gap-3">
                <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">ব্যক্তিগত Google Sheets ডেটাবেজ</h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    তথ্য আপনার নিজস্ব ব্যক্তিগত Google অ্যাকাউন্টেই সংরক্ষিত থাকে।
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <ScanLine className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">AI বিল স্ক্যান ও লোকাল OCR</h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    ছবি তুলেই SMS অ্যাকাউন্ট, মিটার নম্বর, বিল ও শেষ তারিখ বসিয়ে নিন।
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">অফলাইনেও সম্পূর্ণ সচল</h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    নেট না থাকলে ডিভাইসে সংরক্ষণ হয়, নেট এলেই স্বয়ংক্রিয় সিঙ্ক হয়।
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">মালিকের জন্য সুরক্ষিত প্রবেশাধিকার</h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    কেবলমাত্র আপনার অনুমোদিত Google অ্যাকাউন্ট দিয়েই প্রবেশ করা যাবে।
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                দোকানের হিসাব শুরু করুন
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                সংযুক্ত হলে এই অ্যাপটি আপনার অনুমতি সাপেক্ষে <strong>Google Sheets</strong>-এ হিসাব সংরক্ষণ
                এবং ঐচ্ছিকভাবে <strong>Google Drive</strong>-এ বিলের ছবি রাখার সুবিধা চালু করবে।
              </p>

              {authNotice && (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
                  {authNotice}
                </div>
              )}

              {pendingSyncCount > 0 && (
                <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/50 dark:text-sky-200">
                  এই ডিভাইসে {pendingSyncCount}টি রেকর্ড সিঙ্কের অপেক্ষায় রয়েছে। সাইন ইন করলেই সিঙ্ক হবে।
                </div>
              )}

              <div className="mt-6 flex flex-col items-center">
                <button
                  type="button"
                  onClick={handleLogin}
                  disabled={isLoggingIn}
                  className="gsi-material-button"
                >
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" style={{ display: 'block' }}>
                        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                        <path fill="none" d="M0 0h48v48H0z" />
                      </svg>
                    </div>
                    <span>{isLoggingIn ? 'লগইন হচ্ছে...' : 'Google অ্যাকাউন্টে লগইন করুন'}</span>
                  </div>
                </button>
              </div>

              <p className="mt-5 text-center text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                আপনার Google Sheet কখনো পাবলিক করা হয় না। আমরা কেবল এই অ্যাপের তৈরি করা ফাইলগুলোই ব্যবহার করি।
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
