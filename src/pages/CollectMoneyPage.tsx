import React, { useEffect, useMemo, useState } from 'react';
import { Search, CheckCircle2, Receipt } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PAYMENT_METHODS, PaymentMethod } from '../types';
import { AmountInput } from '../components/AmountInput';
import {
  formatBDT,
  formatMonthYearBN,
  getCustomerAdvanceBalance,
  matchesSearch,
  parseNumericInput,
  roundMoney,
  toBanglaDigits,
} from '../utils/format';

export const CollectMoneyPage: React.FC = () => {
  const {
    customers,
    bills,
    collections,
    selectedBillForAction,
    setSelectedBillForAction,
    collectMoney,
    setSelectedReceiptId,
    setActivePage,
    showToast,
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [billId, setBillId] = useState('');
  const [amountRaw, setAmountRaw] = useState('');
  const [advanceUseRaw, setAdvanceUseRaw] = useState('0');
  const [keepExcessAsAdvance, setKeepExcessAsAdvance] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('ক্যাশ');
  const [comment, setComment] = useState('');
  const [saving, setSaving] = useState(false);
  const [lastReceiptId, setLastReceiptId] = useState<string | null>(null);

  useEffect(() => {
    if (selectedBillForAction) {
      const b = bills.find((x) => x.id === selectedBillForAction);
      if (b) {
        setCustomerId(b.customerId);
        setBillId(b.id);
        setAmountRaw(String(b.dueAmount));
      }
      setSelectedBillForAction(null);
    }
  }, [selectedBillForAction, bills, setSelectedBillForAction]);

  const filteredCustomers = useMemo(() => {
    const active = customers.filter((c) => c.status !== 'archived');
    if (!searchQuery.trim()) return active.slice(0, 30);
    return active.filter((c) =>
      matchesSearch([c.name, c.mobile, c.customerCode, c.smsAccountNumber, c.meterNumber, c.village], searchQuery)
    );
  }, [customers, searchQuery]);

  const selectedCustomer = customers.find((c) => c.id === customerId) || null;
  const customerBills = useMemo(
    () =>
      bills
        .filter((b) => b.customerId === customerId && b.officeStatus !== 'cancelled_or_revision' && b.dueAmount > 0)
        .sort((a, b) => a.monthYear.localeCompare(b.monthYear)),
    [bills, customerId]
  );

  const selectedBill = bills.find((b) => b.id === billId) || null;
  const availableAdvance = customerId ? getCustomerAdvanceBalance(customerId, collections) : 0;

  const amountReceived = Math.max(0, parseNumericInput(amountRaw));
  const advanceUsed = Math.min(availableAdvance, Math.max(0, parseNumericInput(advanceUseRaw)));

  const preview = useMemo(() => {
    if (!selectedBill) {
      return {
        applied: 0,
        returned: 0,
        addedToAdvance: amountReceived,
        newDue: 0,
      };
    }
    const advApplied = Math.min(advanceUsed, selectedBill.dueAmount);
    const remAfterAdv = roundMoney(selectedBill.dueAmount - advApplied);
    const applied = Math.min(amountReceived, remAfterAdv);
    const excess = Math.max(0, roundMoney(amountReceived - applied));
    return {
      applied,
      returned: keepExcessAsAdvance ? 0 : excess,
      addedToAdvance: keepExcessAsAdvance ? excess : 0,
      newDue: Math.max(0, roundMoney(remAfterAdv - applied)),
    };
  }, [selectedBill, amountReceived, advanceUsed, keepExcessAsAdvance]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId) {
      showToast('গ্রাহক নির্বাচন করুন।', 'error');
      return;
    }
    if (amountReceived <= 0 && advanceUsed <= 0) {
      showToast('জমার পরিমাণ লিখুন।', 'error');
      return;
    }
    setSaving(true);
    try {
      const entry = await collectMoney({
        customerId,
        billId: billId || undefined,
        amountReceived,
        advanceUsed,
        keepExcessAsAdvance,
        paymentMethod,
        comment,
      });
      setLastReceiptId(entry.id);
      setAmountRaw('');
      setAdvanceUseRaw('0');
      setComment('');
      setBillId('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Customer selection */}
      <div className="lg:col-span-5 space-y-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
            গ্রাহক খুঁজুন
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="নাম, মোবাইল, SMS বা মিটার..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div className="mt-3 max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {filteredCustomers.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">কোনো গ্রাহক পাওয়া যায়নি।</p>
            ) : (
              filteredCustomers.map((c) => {
                const due = bills
                  .filter((b) => b.customerId === c.id && b.officeStatus !== 'cancelled_or_revision')
                  .reduce((s, b) => s + b.dueAmount, 0);
                const selected = c.id === customerId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setCustomerId(c.id);
                      const firstDueBill = bills.find(
                        (b) => b.customerId === c.id && b.officeStatus !== 'cancelled_or_revision' && b.dueAmount > 0
                      );
                      setBillId(firstDueBill?.id || '');
                      setAmountRaw(firstDueBill ? String(firstDueBill.dueAmount) : '');
                      setAdvanceUseRaw('0');
                      setLastReceiptId(null);
                    }}
                    className={`w-full text-left px-3 py-2.5 transition rounded-lg ${
                      selected
                        ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold">{c.name}</span>
                      {due > 0 && (
                        <span className="text-xs font-bold tabular-nums text-amber-700 dark:text-amber-400">
                          {formatBDT(due)}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {toBanglaDigits(c.mobile)} · SMS: {toBanglaDigits(c.smsAccountNumber)}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Right: Collection Form */}
      <div className="lg:col-span-7">
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4"
        >
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {selectedCustomer ? selectedCustomer.name : 'গ্রাহকের কাছ থেকে টাকা সংগ্রহ'}
            </h2>
            <p className="text-xs text-slate-500">
              {selectedCustomer
                ? `${selectedCustomer.customerCode} · অগ্রিম ব্যালেন্স: ${formatBDT(availableAdvance)}`
                : 'বাম পাশ থেকে গ্রাহক নির্বাচন করুন।'}
            </p>
          </div>

          {lastReceiptId && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm dark:border-emerald-900 dark:bg-emerald-950/40">
              <span className="font-semibold text-emerald-800 dark:text-emerald-200">
                টাকা সংগ্রহ সফল হয়েছে এবং রসিদ তৈরি হয়েছে!
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedReceiptId(lastReceiptId);
                  setActivePage('receipts');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <Receipt className="h-3.5 w-3.5" />
                <span>রসিদ দেখুন ও প্রিন্ট করুন</span>
              </button>
            </div>
          )}

          {selectedCustomer && (
            <>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                সংশ্লিষ্ট বিল নির্বাচন করুন (অথবা অগ্রিম জমা রাখুন)
                <select
                  value={billId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setBillId(id);
                    const b = bills.find((x) => x.id === id);
                    setAmountRaw(b ? String(b.dueAmount) : '');
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="">-- শুধু অগ্রিম জমা হিসেবে রাখুন --</option>
                  {customerBills.map((b) => (
                    <option key={b.id} value={b.id}>
                      {formatMonthYearBN(b.monthYear)} ({b.billCode}) — বকেয়া {formatBDT(b.dueAmount)}
                    </option>
                  ))}
                </select>
              </label>

              {selectedBill && (
                <div className="grid grid-cols-3 gap-3 rounded-xl bg-slate-50 p-3.5 text-center dark:bg-slate-800/60">
                  <div>
                    <div className="text-[11px] text-slate-500">মোট প্রদেয়</div>
                    <div className="text-sm font-bold tabular-nums">{formatBDT(selectedBill.totalPayable)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">পূর্বে জমা</div>
                    <div className="text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatBDT(selectedBill.totalCollected + selectedBill.advanceAdjusted)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">বর্তমান বকেয়া</div>
                    <div className="text-sm font-bold tabular-nums text-amber-700 dark:text-amber-400">
                      {formatBDT(selectedBill.dueAmount)}
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span>নতুন জমার পরিমাণ (টাকা) *</span>
                    {selectedBill && (
                      <button
                        type="button"
                        onClick={() =>
                          setAmountRaw(
                            String(Math.max(0, roundMoney(selectedBill.dueAmount - Math.min(advanceUsed, selectedBill.dueAmount))))
                          )
                        }
                        className="text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        সম্পূর্ণ বকেয়া
                      </button>
                    )}
                  </div>
                  <AmountInput
                    value={amountRaw}
                    onChange={setAmountRaw}
                    step={50}
                    min={0}
                    quickAdds={[50, 100, 500]}
                    placeholder="যেমন: 500"
                    inputClassName="text-base font-bold"
                    ariaLabel="নতুন জমার পরিমাণ"
                  />
                </div>

                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  পেমেন্ট মাধ্যম
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {selectedBill && availableAdvance > 0 && (
                <div className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span className="mb-1 block">
                    পূর্বের অগ্রিম থেকে সমন্বয় (সর্বোচ্চ {formatBDT(Math.min(availableAdvance, selectedBill.dueAmount))})
                  </span>
                  <AmountInput
                    value={advanceUseRaw}
                    onChange={setAdvanceUseRaw}
                    step={50}
                    min={0}
                    max={Math.min(availableAdvance, selectedBill.dueAmount)}
                    ariaLabel="পূর্বের অগ্রিম থেকে সমন্বয়"
                  />
                </div>
              )}

              {selectedBill && amountReceived > Math.max(0, selectedBill.dueAmount - Math.min(advanceUsed, selectedBill.dueAmount)) && (
                <label className="flex items-center gap-2.5 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs font-medium text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200">
                  <input
                    type="checkbox"
                    checked={keepExcessAsAdvance}
                    onChange={(e) => setKeepExcessAsAdvance(e.target.checked)}
                    className="h-4 w-4 accent-emerald-700"
                  />
                  <span>অতিরিক্ত টাকা গ্রাহকের সম্মতিতে অগ্রিম হিসেবে জমা রাখুন (টিক না দিলে ফেরত টাকা হিসেবে হিসাব হবে)</span>
                </label>
              )}

              <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3.5 text-xs dark:bg-slate-800/60 sm:grid-cols-4">
                <div>
                  <span className="text-slate-500">বিলে সমন্বয়</span>
                  <div className="font-bold tabular-nums">{formatBDT(preview.applied)}</div>
                </div>
                <div>
                  <span className="text-slate-500">ফেরত টাকা</span>
                  <div className="font-bold tabular-nums">{formatBDT(preview.returned)}</div>
                </div>
                <div>
                  <span className="text-slate-500">অগ্রিম জমা</span>
                  <div className="font-bold tabular-nums text-sky-700 dark:text-sky-400">
                    {formatBDT(preview.addedToAdvance)}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">অবশিষ্ট বকেয়া</span>
                  <div className="font-bold tabular-nums text-amber-700 dark:text-amber-400">
                    {formatBDT(preview.newDue)}
                  </div>
                </div>
              </div>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                মন্তব্য (ঐচ্ছিক)
                <input
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="যেমন: আংশিক জমা বা নগদ বুঝে পেলাম"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </label>

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                নোট: টাকা সংগ্রহ করলেই বিদ্যুৎ অফিসে বিল পরিশোধিত হবে না। অফিস পরিশোধের পর &ldquo;বিল পরিশোধ&rdquo; মেনু থেকে ট্রানজেকশন আইডি দিয়ে আপডেট করুন।
              </p>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{saving ? 'সংরক্ষণ হচ্ছে...' : 'টাকা সংগ্রহ ও রসিদ তৈরি করুন'}</span>
              </button>
            </>
          )}
        </form>
      </div>
    </div>
  );
};
