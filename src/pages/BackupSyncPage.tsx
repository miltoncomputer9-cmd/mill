import React, { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CloudUpload,
  CloudDownload,
  Download,
  Upload,
  ExternalLink,
  Trash2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatDateTimeBN, getDhakaTodayISO, toBanglaDigits } from '../utils/format';

export const BackupSyncPage: React.FC = () => {
  const {
    customers,
    powerAccounts,
    bills,
    collections,
    officePayments,
    expenses,
    settings,
    isOnline,
    isSyncing,
    pendingSyncCount,
    syncError,
    syncNow,
    pullFromSheets,
    exportSnapshot,
    restoreFromBackup,
    clearLocalDatabase,
    confirm,
    showToast,
  } = useApp();

  const restoreInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const handleDownloadJSON = () => {
    const snap = exportSnapshot();
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `palli-bazar-backup-${getDhakaTodayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('JSON ব্যাকআপ ফাইল ডাউনলোড হয়েছে।');
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(customers), 'Customers');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(powerAccounts), 'PowerAccounts');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(bills), 'Bills');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(collections), 'Collections');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(officePayments), 'OfficePayments');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(expenses), 'Expenses');
    XLSX.writeFile(wb, `palli-bazar-all-data-${getDhakaTodayISO()}.xlsx`);
    showToast('সম্পূর্ণ Excel ব্যাকআপ ডাউনলোড হয়েছে।');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const ok = await confirm({
        title: 'ব্যাকআপ থেকে রিস্টোর করবেন?',
        message: `এই ফাইলটি থেকে তথ্য রিস্টোর করলে ডিভাইসের বর্তমান স্থানীয় ডেটা প্রতিস্থাপিত হবে। (${parsed.customers?.length || 0} জন গ্রাহক, ${parsed.bills?.length || 0}টি বিল)।`,
        confirmLabel: 'রিস্টোর করুন',
        danger: true,
      });
      if (!ok) return;
      setBusy(true);
      await restoreFromBackup(parsed);
    } catch {
      showToast('ব্যাকআপ ফাইলটি সঠিক JSON ফরম্যাটে নেই।', 'error');
    } finally {
      setBusy(false);
      if (restoreInputRef.current) restoreInputRef.current.value = '';
    }
  };

  const handleClearLocal = async () => {
    const ok = await confirm({
      title: 'ডিভাইসের স্থানীয় ক্যাশ মুছবেন?',
      message:
        'আপনার Google Sheets-এর তথ্য নিরাপদ থাকবে, তবে এই ডিভাইসের সিঙ্ক না হওয়া কোনো রেকর্ড থাকলে তা হারিয়ে যাবে। আপনি কি নিশ্চিত?',
      confirmLabel: 'ক্যাশ মুছুন',
      danger: true,
    });
    if (ok) await clearLocalDatabase();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Google Sheets Sync Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Google Sheets ডেটাবেজ সিঙ্ক</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              প্রতিটি রেকর্ডের Unique UUID থাকায় একাধিকবার সিঙ্ক করলেও ডুপ্লিকেট তৈরি হয় না।
            </p>
          </div>
          {settings.spreadsheetId && (
            <a
              href={`https://docs.google.com/spreadsheets/d/${settings.spreadsheetId}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600/30 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              <span>ব্যক্তিগত Sheet খুলুন</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-sm">
          <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/60">
            <div className="text-xs text-slate-500">ইন্টারনেট</div>
            <div className={`mt-1 font-bold ${isOnline ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700'}`}>
              {isOnline ? 'অনলাইন' : 'অফলাইন'}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/60">
            <div className="text-xs text-slate-500">পেন্ডিং রেকর্ড</div>
            <div className="mt-1 font-bold tabular-nums">{toBanglaDigits(pendingSyncCount)}টি</div>
          </div>
          <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/60">
            <div className="text-xs text-slate-500">মোট গ্রাহক / বিল</div>
            <div className="mt-1 font-bold tabular-nums">
              {toBanglaDigits(customers.length)} / {toBanglaDigits(bills.length)}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/60">
            <div className="text-xs text-slate-500">শেষ সিঙ্ক</div>
            <div className="mt-1 text-xs font-semibold">
              {settings.lastFullSyncAt ? formatDateTimeBN(settings.lastFullSyncAt) : 'এখনো হয়নি'}
            </div>
          </div>
        </div>

        {syncError && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{syncError}</span>
          </div>
        )}

        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            disabled={isSyncing || !isOnline}
            onClick={() => syncNow(false)}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <CloudUpload className="h-4 w-4" />
            <span>{isSyncing ? 'সিঙ্ক হচ্ছে...' : 'এখনই Google Sheets-এ সিঙ্ক করুন'}</span>
          </button>
          <button
            type="button"
            disabled={isSyncing || !isOnline}
            onClick={pullFromSheets}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <CloudDownload className="h-4 w-4" />
            <span>Sheets থেকে তথ্য আনুন</span>
          </button>
        </div>

        <p className="text-xs text-slate-500 flex items-center gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          <span>Google Sheet সর্বদা ব্যক্তিগত (Private) থাকে — কখনোই পাবলিক এডিটেবল করা হয় না।</span>
        </p>
      </div>

      {/* Offline Backup / Restore */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <h2 className="text-lg font-bold">স্থানীয় ব্যাকআপ ও রিস্টোর</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={handleDownloadJSON}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
          >
            <Download className="h-4 w-4 text-emerald-700" />
            <span>JSON ব্যাকআপ</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
          >
            <Download className="h-4 w-4 text-sky-700" />
            <span>Excel ব্যাকআপ</span>
          </button>
          <input
            ref={restoreInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={handleRestoreFile}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => restoreInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800"
          >
            <Upload className="h-4 w-4 text-amber-700" />
            <span>JSON রিস্টোর</span>
          </button>
        </div>

        <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={handleClearLocal}
            className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400"
          >
            <Trash2 className="h-4 w-4" />
            <span>এই ডিভাইসের স্থানীয় ক্যাশ পরিষ্কার করুন</span>
          </button>
        </div>
      </div>
    </div>
  );
};
