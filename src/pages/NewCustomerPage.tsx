import React, { useMemo, useState } from 'react';
import { ScanLine, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getDhakaTodayISO, toBanglaDigits } from '../utils/format';

export const NewCustomerPage: React.FC = () => {
  const {
    settings,
    addCustomer,
    findDuplicateCustomers,
    setActivePage,
    setSelectedCustomerId,
    showToast,
  } = useApp();

  const [form, setForm] = useState({
    name: '',
    mobile: '',
    altMobile: '',
    smsAccountNumber: '',
    meterNumber: '',
    consumerNumber: '',
    village: '',
    address: '',
    officeName: settings.defaultOfficeName || 'পল্লী বিদ্যুৎ সমিতি',
    registrationDate: getDhakaTodayISO(),
    note: '',
    status: 'active' as 'active' | 'inactive',
  });
  const [saving, setSaving] = useState(false);

  const duplicates = useMemo(
    () => findDuplicateCustomers(form.smsAccountNumber, form.meterNumber),
    [findDuplicateCustomers, form.smsAccountNumber, form.meterNumber]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      showToast('গ্রাহকের নাম লিখুন।', 'error');
      return;
    }
    if (!form.smsAccountNumber.trim() && !form.meterNumber.trim()) {
      showToast('অন্তত বিল/SMS অ্যাকাউন্ট নম্বর অথবা মিটার নম্বর দিন।', 'error');
      return;
    }
    setSaving(true);
    try {
      const cust = await addCustomer(form);
      setSelectedCustomerId(cust.id);
      setActivePage('customers');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">নতুন গ্রাহক নিবন্ধন</h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            গ্রাহকের নাম, মোবাইল ও পল্লী বিদ্যুৎ অ্যাকাউন্টের তথ্য দিন। চাইলে বিল স্ক্যান করেও অটো-ফিল করতে পারেন।
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActivePage('scan-bill')}
          className="inline-flex items-center gap-2 rounded-lg border border-emerald-600/30 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 whitespace-nowrap"
        >
          <ScanLine className="h-4 w-4" />
          <span>বিল স্ক্যান করে যোগ করুন</span>
        </button>
      </div>

      {duplicates.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
            <div className="space-y-2 text-sm">
              <p className="font-semibold text-amber-900 dark:text-amber-200">
                একই বিল/SMS অ্যাকাউন্ট বা মিটার নম্বর ইতিমধ্যেই নিবন্ধিত রয়েছে:
              </p>
              <div className="flex flex-wrap gap-2">
                {duplicates.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      setSelectedCustomerId(d.id);
                      setActivePage('customers');
                    }}
                    className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-amber-100 dark:bg-slate-900 dark:text-white"
                  >
                    {d.name} ({d.customerCode}) · {toBanglaDigits(d.smsAccountNumber)} — প্রোফাইলে যান
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
            গ্রাহকের নাম *
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="যেমন: মোঃ রহিম উদ্দিন"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </label>

          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
            মোবাইল নম্বর *
            <input
              type="tel"
              required
              value={form.mobile}
              onChange={(e) => setForm((prev) => ({ ...prev, mobile: e.target.value }))}
              placeholder="01XXXXXXXXX"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm tabular-nums focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </label>

          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
            বিকল্প মোবাইল নম্বর (ঐচ্ছিক)
            <input
              type="tel"
              value={form.altMobile}
              onChange={(e) => setForm((prev) => ({ ...prev, altMobile: e.target.value }))}
              placeholder="ঐচ্ছিক"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm tabular-nums focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </label>

          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
            বিল / SMS অ্যাকাউন্ট নম্বর *
            <input
              type="text"
              required
              value={form.smsAccountNumber}
              onChange={(e) => setForm((prev) => ({ ...prev, smsAccountNumber: e.target.value }))}
              placeholder="১৩ সংখ্যার SMS অ্যাকাউন্ট নম্বর"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm tabular-nums focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </label>

          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
            মিটার নম্বর
            <input
              type="text"
              value={form.meterNumber}
              onChange={(e) => setForm((prev) => ({ ...prev, meterNumber: e.target.value }))}
              placeholder="মিটার নম্বর লিখুন"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm tabular-nums focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </label>

          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
            গ্রাহক নম্বর (Consumer No.)
            <input
              type="text"
              value={form.consumerNumber}
              onChange={(e) => setForm((prev) => ({ ...prev, consumerNumber: e.target.value }))}
              placeholder="বিলে থাকা গ্রাহক নম্বর"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm tabular-nums focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </label>

          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
            গ্রামের নাম
            <input
              type="text"
              value={form.village}
              onChange={(e) => setForm((prev) => ({ ...prev, village: e.target.value }))}
              placeholder="গ্রামের নাম"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </label>

          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
            পল্লী বিদ্যুৎ সমিতি / অফিসের নাম
            <input
              type="text"
              value={form.officeName}
              onChange={(e) => setForm((prev) => ({ ...prev, officeName: e.target.value }))}
              placeholder="যেমন: ময়মনসিংহ পল্লী বিদ্যুৎ সমিতি-১"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </label>

          <label className="block sm:col-span-2 text-sm font-medium text-slate-700 dark:text-slate-200">
            সম্পূর্ণ ঠিকানা
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm((prev) => ({ ...prev, address: e.target.value }))}
              placeholder="বাড়ি/পাড়া, গ্রাম, ডাকঘর, উপজেলা"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </label>

          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
            নিবন্ধনের তারিখ
            <input
              type="date"
              value={form.registrationDate}
              onChange={(e) => setForm((prev) => ({ ...prev, registrationDate: e.target.value }))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </label>

          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">
            স্ট্যাটাস
            <select
              value={form.status}
              onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value as 'active' | 'inactive' }))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="active">সক্রিয়</option>
              <option value="inactive">নিষ্ক্রিয়</option>
            </select>
          </label>

          <label className="block sm:col-span-2 text-sm font-medium text-slate-700 dark:text-slate-200">
            নোট (ঐচ্ছিক)
            <textarea
              rows={2}
              value={form.note}
              onChange={(e) => setForm((prev) => ({ ...prev, note: e.target.value }))}
              placeholder="অতিরিক্ত কোনো তথ্য থাকলে লিখুন..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setActivePage('customers')}
            className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            বাতিল
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{saving ? 'সংরক্ষণ হচ্ছে...' : 'গ্রাহক সংরক্ষণ করুন'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
