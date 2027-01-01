import React, { useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Save,
  Moon,
  Sun,
  CheckCircle2,
  CloudUpload,
  CloudDownload,
  Download,
  Upload,
  ExternalLink,
  Trash2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  formatDateTimeBN,
  getDhakaTodayISO,
  parseNumericInput,
  toBanglaDigits,
  toEnglishDigits,
} from '../utils/format';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { AmountInput } from '../components/AmountInput';

export const SettingsPage: React.FC = () => {
  const {
    customers,
    powerAccounts,
    bills,
    settings,
    isOnline,
    isSyncing,
    pendingSyncCount,
    syncError,
    syncNow,
    pullFromSheets,
    resetAndRebuildSheet,
    exportSnapshot,
    restoreFromBackup,
    clearLocalDatabase,
    updateSettings,
    toggleTheme,
    confirm,
    showToast,
    user,
  } = useApp();

  const restoreInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const [isDirty, setIsDirty] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const lastSettingsSigRef = useRef<string>('');

  const [form, setForm] = useState(() => ({
    shopName: settings.shopName,
    ownerName: settings.ownerName,
    shopMobile: settings.shopMobile,
    shopAddress: settings.shopAddress,
    defaultOfficeName: settings.defaultOfficeName,
    defaultServiceCharge: String(settings.defaultServiceCharge),
    autoSyncOnOnline: settings.autoSyncOnOnline,
    saveImagesToDrive: settings.saveImagesToDrive,
    allowedOwnerEmail: settings.allowedOwnerEmail || '',
    receiptFooterNote: settings.receiptFooterNote,
  }));

  useEffect(() => {
    if (isDirty) return;
    const sig = JSON.stringify({
      updatedAt: settings.updatedAt || '',
      shopName: settings.shopName,
      ownerName: settings.ownerName,
      shopMobile: settings.shopMobile,
      shopAddress: settings.shopAddress,
      defaultOfficeName: settings.defaultOfficeName,
      defaultServiceCharge: settings.defaultServiceCharge,
      autoSyncOnOnline: settings.autoSyncOnOnline,
      saveImagesToDrive: settings.saveImagesToDrive,
      allowedOwnerEmail: settings.allowedOwnerEmail || '',
      receiptFooterNote: settings.receiptFooterNote,
    });
    if (sig === lastSettingsSigRef.current) return;
    lastSettingsSigRef.current = sig;
    setForm({
      shopName: settings.shopName,
      ownerName: settings.ownerName,
      shopMobile: settings.shopMobile,
      shopAddress: settings.shopAddress,
      defaultOfficeName: settings.defaultOfficeName,
      defaultServiceCharge: String(settings.defaultServiceCharge),
      autoSyncOnOnline: settings.autoSyncOnOnline,
      saveImagesToDrive: settings.saveImagesToDrive,
      allowedOwnerEmail: settings.allowedOwnerEmail || '',
      receiptFooterNote: settings.receiptFooterNote,
    });
  }, [settings, isDirty]);

  const updateField = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setIsDirty(true);
    setJustSaved(false);
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings({
      shopName: form.shopName.trim() || 'পল্লী বাজার বিল সেবা',
      ownerName: form.ownerName.trim(),
      shopMobile: toEnglishDigits(form.shopMobile.trim()),
      shopAddress: form.shopAddress.trim(),
      defaultOfficeName: form.defaultOfficeName.trim() || 'পল্লী বিদ্যুৎ সমিতি',
      defaultServiceCharge: Math.max(0, parseNumericInput(form.defaultServiceCharge)),
      autoSyncOnOnline: form.autoSyncOnOnline,
      saveImagesToDrive: form.saveImagesToDrive,
      allowedOwnerEmail: form.allowedOwnerEmail.trim(),
      receiptFooterNote: form.receiptFooterNote.trim(),
    });
    setIsDirty(false);
    setJustSaved(true);
  };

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
    const custMap = new Map(customers.map((c) => [c.id, c]));
    const accMap = new Map(powerAccounts.map((a) => [a.id, a]));

    const custRows = customers.map((c) => ({
      'কোড': c.customerCode,
      'গ্রাহকের নাম': c.name,
      'মোবাইল নম্বর': c.mobile,
      'SMS অ্যাকাউন্ট': c.smsAccountNumber,
      'মিটার নম্বর': c.meterNumber,
      'গ্রাহক নম্বর': c.consumerNumber,
      'গ্রাম/ঠিকানা': c.village || c.address,
      'অফিসের নাম': c.officeName,
      'স্ট্যাটাস': c.status === 'archived' ? 'আর্কাইভকৃত' : 'সক্রিয়',
    }));

    const accRows = powerAccounts.map((a) => ({
      'গ্রাহকের নাম': custMap.get(a.customerId)?.name || '',
      'বিবরণ': a.label || 'মিটার',
      'SMS অ্যাকাউন্ট': a.smsAccountNumber,
      'মিটার নম্বর': a.meterNumber,
      'অফিসের নাম': a.officeName,
      'সক্রিয়': a.isActive ? 'হ্যাঁ' : 'না',
    }));

    const billRows = bills.map((b) => {
      const c = custMap.get(b.customerId);
      const a = accMap.get(b.powerAccountId);
      return {
        'বিল কোড': b.billCode,
        'গ্রাহকের নাম': c?.name || '',
        'মোবাইল নম্বর': c?.mobile || '',
        'SMS অ্যাকাউন্ট': a?.smsAccountNumber || c?.smsAccountNumber || '',
        'বিলের মাস': b.monthYear,
        'মূল বিল': b.billAmount,
        'বিলম্ব মাশুল': b.lateFee,
        'সার্ভিস চার্জ': b.serviceCharge,
        'মোট টাকা': b.totalPayable,
        'শেষ তারিখ': b.dueDate,
        'অফিস স্ট্যাটাস': b.officeStatus === 'paid' ? 'অফিসে পরিশোধিত' : 'অফিসে বাকি',
        'পরিশোধের তারিখ': b.officePaidDate || '',
        'পরিশোধ মাধ্যম': b.officePaymentMethod || '',
        'TrxID': b.officeTransactionId || '',
        'মন্তব্য': b.comment || '',
      };
    });

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(custRows), 'গ্রাহক তালিকা');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(accRows), 'মিটার তালিকা');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(billRows), 'মাসিক বিল');
    XLSX.writeFile(wb, `palli-bazar-bangla-${getDhakaTodayISO()}.xlsx`);
    showToast('বাংলায় Excel ব্যাকআপ ডাউনলোড হয়েছে।');
  };

  const handleRebuildBanglaSheet = async () => {
    const ok = await confirm({
      title: 'পুরোনো শিট মুছে বাংলায় নতুন শিট তৈরি করবেন?',
      message:
        'আপনার Google Sheet-এর পুরোনো সব ইংরেজি ও অপ্রয়োজনীয় ট্যাব (যেমন Collections, OfficePayments, Expenses) মুছে ফেলে শুধু ৪টি পরিষ্কার বাংলা ট্যাব (গ্রাহক তালিকা, মিটার তালিকা, মাসিক বিল, সেটিংস) তৈরি করা হবে এবং বর্তমান ডেটা সেখানে বাংলায় সাজিয়ে দেওয়া হবে।',
      confirmLabel: 'হ্যাঁ, বাংলায় নতুন করুন',
      danger: true,
    });
    if (ok) await resetAndRebuildSheet();
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const ok = await confirm({
        title: 'ব্যাকআপ থেকে রিস্টোর করবেন?',
        message: `এই ফাইলটি থেকে তথ্য রিস্টোর করলে বর্তমান স্থানীয় ডেটা প্রতিস্থাপিত হবে (${parsed.customers?.length || 0} জন গ্রাহক, ${parsed.bills?.length || 0}টি বিল)।`,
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
        'আপনার Google Sheets-এর তথ্য নিরাপদ থাকবে, তবে সিঙ্ক না হওয়া কোনো রেকর্ড থাকলে তা হারিয়ে যাবে।',
      confirmLabel: 'ক্যাশ মুছুন',
      danger: true,
    });
    if (ok) await clearLocalDatabase();
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <form onSubmit={handleSave} className="space-y-5">
        {/* Appearance & App Install */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold">থিম ও অ্যাপ ইনস্টল</h2>
            <p className="text-xs text-slate-500">লাইট / ডার্ক মোড অথবা মোবাইলে অ্যাপ ইনস্টল করুন।</p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold dark:border-slate-700"
            >
              {settings.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              <span>{settings.theme === 'dark' ? 'লাইট মোড' : 'ডার্ক মোড'}</span>
            </button>
            <PWAInstallButton compact />
          </div>
        </div>

        {/* Shop Info */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <h2 className="text-base font-bold">দোকান ও রসিদের তথ্য</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-xs font-semibold">
              দোকানের নাম
              <input
                value={form.shopName}
                onChange={(e) => updateField('shopName', e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label className="block text-xs font-semibold">
              মালিকের নাম
              <input
                value={form.ownerName}
                onChange={(e) => updateField('ownerName', e.target.value)}
                placeholder="আপনার নাম"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label className="block text-xs font-semibold">
              দোকানের মোবাইল নম্বর
              <input
                type="tel"
                inputMode="tel"
                value={form.shopMobile}
                onChange={(e) => updateField('shopMobile', e.target.value)}
                placeholder="01XXXXXXXXX"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <div className="block text-xs font-semibold">
              <span className="mb-1 block">ডিফল্ট সার্ভিস চার্জ (টাকা)</span>
              <AmountInput
                value={form.defaultServiceCharge}
                onChange={(val) => updateField('defaultServiceCharge', val)}
                step={5}
                min={0}
                quickPresets={[10, 15, 20, 30]}
                ariaLabel="ডিফল্ট সার্ভিস চার্জ"
              />
            </div>
            <label className="block sm:col-span-2 text-xs font-semibold">
              পল্লী বিদ্যুৎ অফিসের নাম
              <input
                value={form.defaultOfficeName}
                onChange={(e) => updateField('defaultOfficeName', e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label className="block sm:col-span-2 text-xs font-semibold">
              WhatsApp রসিদের নিচের বার্তা
              <input
                value={form.receiptFooterNote}
                onChange={(e) => updateField('receiptFooterNote', e.target.value)}
                placeholder="যেমন: ধন্যবাদ, আবার আসবেন!"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-3 dark:border-slate-800">
            <label className="flex items-center gap-3 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={form.autoSyncOnOnline}
                onChange={(e) => updateField('autoSyncOnOnline', e.target.checked)}
                className="h-4 w-4 accent-emerald-700"
              />
              <span>ইন্টারনেট এলে স্বয়ংক্রিয়ভাবে Google Sheets-এ সিঙ্ক করুন</span>
            </label>
            <label className="flex items-center gap-3 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={form.saveImagesToDrive}
                onChange={(e) => updateField('saveImagesToDrive', e.target.checked)}
                className="h-4 w-4 accent-emerald-700"
              />
              <span>বিলের ছবি Google Drive-এ সংরক্ষণ করুন</span>
            </label>
            <label className="block text-xs font-semibold pt-1">
              মালিকের ইমেইল লক (ঐচ্ছিক)
              <input
                type="email"
                value={form.allowedOwnerEmail}
                onChange={(e) => updateField('allowedOwnerEmail', e.target.value)}
                placeholder={user?.email || 'owner@gmail.com'}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            {justSaved && !isDirty && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                <span>সংরক্ষিত হয়েছে</span>
              </span>
            )}
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-6 py-2.5 text-sm font-bold text-white hover:bg-emerald-800"
            >
              <Save className="h-4 w-4" />
              <span>সেটিংস সেভ করুন</span>
            </button>
          </div>
        </div>
      </form>

      {/* Google Sheets Sync & Backup */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">Google Sheets সিঙ্ক ও ব্যাকআপ</h2>
            <p className="text-xs text-slate-500">
              পেন্ডিং: {toBanglaDigits(pendingSyncCount)}টি · শেষ সিঙ্ক:{' '}
              {settings.lastFullSyncAt ? formatDateTimeBN(settings.lastFullSyncAt) : 'এখনো হয়নি'}
            </p>
          </div>
          {settings.spreadsheetId && (
            <a
              href={`https://docs.google.com/spreadsheets/d/${settings.spreadsheetId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600/30 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              <span>Sheet খুলুন</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>

        {syncError && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{syncError}</span>
          </div>
        )}

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={isSyncing || !isOnline}
            onClick={() => syncNow(false)}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <CloudUpload className="h-4 w-4" />
            <span>{isSyncing ? 'সিঙ্ক হচ্ছে...' : 'এখনই সিঙ্ক করুন'}</span>
          </button>
          <button
            type="button"
            disabled={isSyncing || !isOnline}
            onClick={pullFromSheets}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <CloudDownload className="h-4 w-4" />
            <span>Sheets থেকে আনুন</span>
          </button>
          <button
            type="button"
            disabled={isSyncing || !isOnline}
            onClick={handleRebuildBanglaSheet}
            className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>পুরোনো শিট মুছে বাংলায় নতুন শিট তৈরি</span>
          </button>
        </div>

        <div className="border-t border-slate-100 pt-4 dark:border-slate-800 space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <button
              type="button"
              onClick={handleDownloadJSON}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
            >
              <Download className="h-4 w-4 text-emerald-700" />
              <span>JSON ব্যাকআপ</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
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
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800"
            >
              <Upload className="h-4 w-4 text-amber-700" />
              <span>JSON রিস্টোর</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleClearLocal}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>ডিভাইসের স্থানীয় ক্যাশ পরিষ্কার করুন</span>
          </button>
        </div>
      </div>
    </div>
  );
};
