import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Search, Upload, ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PAYMENT_METHODS, PaymentMethod } from '../types';
import { compressImageFile } from '../services/ocrService';
import { AmountInput } from '../components/AmountInput';
import {
  daysUntilDue,
  formatBDT,
  formatDateBN,
  formatMonthYearBN,
  getCollectionStatusLabel,
  getDhakaTodayISO,
  matchesSearch,
  parseNumericInput,
  toBanglaDigits,
} from '../utils/format';

export const PayBillPage: React.FC = () => {
  const {
    customers,
    powerAccounts,
    bills,
    officePayments,
    selectedBillForAction,
    setSelectedBillForAction,
    recordOfficePayment,
    showToast,
    confirm,
  } = useApp();

  const proofRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<'unpaid' | 'paid'>('unpaid');
  const [query, setQuery] = useState('');
  const [billId, setBillId] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [paymentCharge, setPaymentCharge] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('বিকাশ');
  const [transactionId, setTransactionId] = useState('');
  const [paidDate, setPaidDate] = useState(getDhakaTodayISO());
  const [comment, setComment] = useState('');
  const [proofPreview, setProofPreview] = useState('');
  const [saving, setSaving] = useState(false);

  const custMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const accMap = useMemo(() => new Map(powerAccounts.map((a) => [a.id, a])), [powerAccounts]);

  useEffect(() => {
    if (selectedBillForAction) {
      const b = bills.find((x) => x.id === selectedBillForAction);
      if (b && b.officeStatus === 'unpaid') {
        setBillId(b.id);
        setAmountPaid(String(b.billAmount + b.lateFee));
        setTab('unpaid');
      }
      setSelectedBillForAction(null);
    }
  }, [selectedBillForAction, bills, setSelectedBillForAction]);

  const unpaidBills = useMemo(() => {
    return bills
      .filter((b) => b.officeStatus === 'unpaid')
      .filter((b) => {
        const c = custMap.get(b.customerId);
        const a = accMap.get(b.powerAccountId);
        return matchesSearch(
          [b.billCode, c?.name, c?.mobile, a?.smsAccountNumber || c?.smsAccountNumber, a?.meterNumber],
          query
        );
      })
      .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
  }, [bills, custMap, accMap, query]);

  const paidHistory = useMemo(() => {
    return officePayments
      .filter((p) => {
        const c = custMap.get(p.customerId);
        return matchesSearch([p.transactionId, p.paymentMethod, c?.name, c?.smsAccountNumber], query);
      })
      .sort((a, b) => b.paidDate.localeCompare(a.paidDate));
  }, [officePayments, custMap, query]);

  const selectedBill = bills.find((b) => b.id === billId) || null;

  const handleProofFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { dataUrl } = await compressImageFile(file);
      setProofPreview(dataUrl);
    } catch {
      showToast('প্রমাণের ছবি পড়া যায়নি।', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBill) {
      showToast('পরিশোধের জন্য একটি অপরিশোধিত বিল নির্বাচন করুন।', 'error');
      return;
    }
    const amt = parseNumericInput(amountPaid);
    if (amt <= 0) {
      showToast('সঠিক পরিশোধিত টাকার পরিমাণ দিন।', 'error');
      return;
    }
    if (!transactionId.trim()) {
      showToast('ট্রানজেকশন আইডি (TrxID) লিখুন।', 'error');
      return;
    }

    const ok = await confirm({
      title: 'বিল পরিশোধ রেকর্ড করবেন?',
      message: `${custMap.get(selectedBill.customerId)?.name || ''}-এর ${formatMonthYearBN(selectedBill.monthYear)} বিল (${formatBDT(amt)}) ${paymentMethod} হিসাব থেকে বাদ দিয়ে পরিশোধিত হিসেবে রেকর্ড হবে।`,
      confirmLabel: 'নিশ্চিত করুন',
    });
    if (!ok) return;

    setSaving(true);
    try {
      const res = await recordOfficePayment({
        billId: selectedBill.id,
        amountPaid: amt,
        paymentCharge: parseNumericInput(paymentCharge),
        paymentMethod,
        transactionId: transactionId.trim(),
        paidDate,
        comment,
        proofImageDataUrl: proofPreview || undefined,
      });
      if (!res.ok) {
        showToast(res.error || 'বিল পরিশোধ রেকর্ড করা যায়নি।', 'error');
        return;
      }
      setBillId('');
      setAmountPaid('');
      setPaymentCharge('0');
      setTransactionId('');
      setComment('');
      setProofPreview('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setTab('unpaid')}
            className={`rounded-md px-4 py-2 text-xs font-semibold transition ${
              tab === 'unpaid' ? 'bg-white text-emerald-800 shadow-sm dark:bg-slate-900 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            অপরিশোধিত বিল ({toBanglaDigits(unpaidBills.length)})
          </button>
          <button
            type="button"
            onClick={() => setTab('paid')}
            className={`rounded-md px-4 py-2 text-xs font-semibold transition ${
              tab === 'paid' ? 'bg-white text-emerald-800 shadow-sm dark:bg-slate-900 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            পরিশোধের ইতিহাস ({toBanglaDigits(paidHistory.length)})
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="গ্রাহক, SMS বা TrxID..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 flex items-start gap-2 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
        <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
        <span>
          বাইরে থেকে (বিকাশ/নগদ/ব্যাংক/অফিস) পল্লী বিদ্যুৎ বিল পরিশোধ করার পর এখানে ট্রানজেকশন আইডি ও প্রমাণসহ রেকর্ড করুন। গ্রাহক টাকা না দিলেও দোকান থেকে পরিশোধ করলে গ্রাহকের বকেয়া অক্ষুণ্ণ থাকবে।
        </span>
      </div>

      {tab === 'unpaid' ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Unpaid List */}
          <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-bold">
              অপরিশোধিত বিল তালিকা
            </div>
            {unpaidBills.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">সকল বিল পরিশোধিত রয়েছে।</div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
                {unpaidBills.map((b) => {
                  const c = custMap.get(b.customerId);
                  const a = accMap.get(b.powerAccountId);
                  const diff = daysUntilDue(b.dueDate);
                  const active = b.id === billId;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setBillId(b.id);
                        setAmountPaid(String(b.billAmount + b.lateFee));
                      }}
                      className={`w-full text-left px-4 py-3.5 transition ${
                        active ? 'bg-emerald-50 dark:bg-emerald-950/50' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm">{c?.name || 'গ্রাহক'}</span>
                        <span className="font-bold tabular-nums text-sm">
                          {formatBDT(b.billAmount + b.lateFee)}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="tabular-nums">
                          {formatMonthYearBN(b.monthYear)} · SMS: {toBanglaDigits(a?.smsAccountNumber || c?.smsAccountNumber)}
                        </span>
                        <span className={diff < 0 ? 'font-semibold text-red-600 dark:text-red-400' : diff <= 3 ? 'font-semibold text-amber-700' : ''}>
                          শেষ: {formatDateBN(b.dueDate)}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        গ্রাহক স্ট্যাটাস: {getCollectionStatusLabel(b.collectionStatus)} (বকেয়া {formatBDT(b.dueAmount)})
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Payment Entry Form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4 h-fit"
          >
            <h3 className="text-base font-bold">অফিস পরিশোধের তথ্য এন্ট্রি</h3>
            {!selectedBill ? (
              <p className="text-sm text-slate-500 py-8 text-center">
                বাম পাশ থেকে যে বিলটি পরিশোধ করেছেন তা নির্বাচন করুন।
              </p>
            ) : (
              <>
                <div className="rounded-xl bg-slate-50 p-3.5 text-sm dark:bg-slate-800/60 space-y-1">
                  <div className="font-bold">{custMap.get(selectedBill.customerId)?.name}</div>
                  <div className="text-xs text-slate-500 tabular-nums">
                    {formatMonthYearBN(selectedBill.monthYear)} · বিল আইডি: {selectedBill.billCode} · SMS:{' '}
                    {toBanglaDigits(accMap.get(selectedBill.powerAccountId)?.smsAccountNumber || '')}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    মূল বিল: {formatBDT(selectedBill.billAmount)} + বিলম্ব মাশুল: {formatBDT(selectedBill.lateFee)}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="block sm:col-span-2 text-xs font-semibold">
                    <span className="mb-1 block">পরিশোধ করা টাকা *</span>
                    <AmountInput
                      required
                      value={amountPaid}
                      onChange={setAmountPaid}
                      step={50}
                      min={0}
                      quickAdds={[50, 100, 500]}
                      inputClassName="text-base font-bold"
                      ariaLabel="পরিশোধ করা টাকা"
                    />
                  </div>
                  <div className="block sm:col-span-2 text-xs font-semibold">
                    <span className="mb-1 block">পেমেন্ট চার্জ / ফি (টাকা)</span>
                    <AmountInput
                      value={paymentCharge}
                      onChange={setPaymentCharge}
                      step={5}
                      min={0}
                      quickPresets={[0, 5, 10, 15, 20]}
                      ariaLabel="পেমেন্ট চার্জ"
                    />
                  </div>
                  <label className="block text-xs font-semibold">
                    পেমেন্ট মাধ্যম *
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-semibold">
                    পেমেন্টের তারিখ *
                    <input
                      type="date"
                      required
                      value={paidDate}
                      onChange={(e) => setPaidDate(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </label>
                  <label className="block sm:col-span-2 text-xs font-semibold">
                    ট্রানজেকশন আইডি (TrxID) *
                    <input
                      required
                      value={transactionId}
                      onChange={(e) => setTransactionId(e.target.value)}
                      placeholder="যেমন: BK9X2841PQ"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono dark:border-slate-700 dark:bg-slate-800"
                    />
                  </label>
                  <label className="block sm:col-span-2 text-xs font-semibold">
                    মন্তব্য
                    <input
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                    />
                  </label>
                </div>

                <div>
                  <input ref={proofRef} type="file" accept="image/*" className="hidden" onChange={handleProofFile} />
                  <button
                    type="button"
                    onClick={() => proofRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>{proofPreview ? 'প্রমাণের ছবি পরিবর্তন করুন' : 'পেমেন্ট প্রমাণের ছবি (ঐচ্ছিক)'}</span>
                  </button>
                  {proofPreview && (
                    <img src={proofPreview} alt="পেমেন্ট প্রমাণ" className="mt-2 max-h-32 rounded-lg border border-slate-200 dark:border-slate-700" />
                  )}
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{saving ? 'সংরক্ষণ হচ্ছে...' : 'পরিশোধিত হিসেবে রেকর্ড করুন'}</span>
                </button>
              </>
            )}
          </form>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          {paidHistory.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">এখনো কোনো বিল পরিশোধের রেকর্ড নেই।</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold">তারিখ</th>
                    <th className="px-4 py-3 text-left font-semibold">গ্রাহক</th>
                    <th className="px-4 py-3 text-left font-semibold">মাধ্যম ও TrxID</th>
                    <th className="px-4 py-3 text-right font-semibold">বিলের টাকা</th>
                    <th className="px-4 py-3 text-right font-semibold">চার্জ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paidHistory.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 whitespace-nowrap">{formatDateBN(p.paidDate)}</td>
                      <td className="px-4 py-3 font-medium">{custMap.get(p.customerId)?.name || '—'}</td>
                      <td className="px-4 py-3 text-xs">
                        {p.paymentMethod} · <span className="font-mono">{p.transactionId}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatBDT(p.amountPaid)}</td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-500">{formatBDT(p.paymentCharge)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
