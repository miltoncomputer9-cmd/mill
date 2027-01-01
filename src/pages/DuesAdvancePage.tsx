import React, { useMemo, useState } from 'react';
import { Search, Plus, Undo2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PAYMENT_METHODS, PaymentMethod } from '../types';
import { AmountInput } from '../components/AmountInput';
import {
  formatBDT,
  getCustomerAdvanceBalance,
  getCustomerDueBalance,
  matchesSearch,
  parseNumericInput,
  roundMoney,
  toBanglaDigits,
} from '../utils/format';

export const DuesAdvancePage: React.FC = () => {
  const {
    customers,
    bills,
    collections,
    recordAdvanceDeposit,
    refundAdvance,
    setActivePage,
    setSelectedCustomerId,
    confirm,
    showToast,
  } = useApp();

  const [tab, setTab] = useState<'dues' | 'advance'>('dues');
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState<{ type: 'deposit' | 'refund'; customerId: string; name: string; max?: number } | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('ক্যাশ');
  const [comment, setComment] = useState('');

  const dueRows = useMemo(() => {
    return customers
      .map((c) => ({ customer: c, due: getCustomerDueBalance(c.id, bills) }))
      .filter((r) => r.due > 0 && matchesSearch([r.customer.name, r.customer.mobile, r.customer.smsAccountNumber, r.customer.village], query))
      .sort((a, b) => b.due - a.due);
  }, [customers, bills, query]);

  const advanceRows = useMemo(() => {
    return customers
      .map((c) => ({ customer: c, advance: getCustomerAdvanceBalance(c.id, collections) }))
      .filter((r) => r.advance > 0 && matchesSearch([r.customer.name, r.customer.mobile, r.customer.smsAccountNumber, r.customer.village], query))
      .sort((a, b) => b.advance - a.advance);
  }, [customers, collections, query]);

  const totalDues = roundMoney(dueRows.reduce((s, r) => s + r.due, 0));
  const totalAdvance = roundMoney(advanceRows.reduce((s, r) => s + r.advance, 0));

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;
    const amt = parseNumericInput(amount);
    if (amt <= 0) {
      showToast('সঠিক টাকার পরিমাণ লিখুন।', 'error');
      return;
    }
    if (modal.type === 'refund' && modal.max !== undefined && amt > modal.max) {
      showToast(`সর্বোচ্চ ${formatBDT(modal.max)} ফেরত দেওয়া যাবে।`, 'error');
      return;
    }
    const ok = await confirm({
      title: modal.type === 'deposit' ? 'অগ্রিম জমা নিশ্চিত করবেন?' : 'অগ্রিম ফেরত নিশ্চিত করবেন?',
      message: `${modal.name}-এর ${formatBDT(amt)} (${method}) রেকর্ড করা হবে।`,
      confirmLabel: 'নিশ্চিত করুন',
      danger: modal.type === 'refund',
    });
    if (!ok) return;
    if (modal.type === 'deposit') {
      await recordAdvanceDeposit(modal.customerId, amt, method, comment);
    } else {
      await refundAdvance(modal.customerId, amt, method, comment);
    }
    setModal(null);
    setAmount('');
    setComment('');
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">মোট বকেয়া (গ্রাহকের কাছে পাওনা)</div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
            {formatBDT(totalDues)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">{toBanglaDigits(dueRows.length)} জন গ্রাহক</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">মোট অগ্রিম (গ্রাহকের জমা ব্যালেন্স)</div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-sky-700 dark:text-sky-400">
            {formatBDT(totalAdvance)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">{toBanglaDigits(advanceRows.length)} জন গ্রাহক</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setTab('dues')}
            className={`rounded-md px-4 py-2 text-xs font-semibold transition ${
              tab === 'dues' ? 'bg-white text-emerald-800 shadow-sm dark:bg-slate-900 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            বকেয়া তালিকা ({toBanglaDigits(dueRows.length)})
          </button>
          <button
            type="button"
            onClick={() => setTab('advance')}
            className={`rounded-md px-4 py-2 text-xs font-semibold transition ${
              tab === 'advance' ? 'bg-white text-emerald-800 shadow-sm dark:bg-slate-900 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            অগ্রিম তালিকা ({toBanglaDigits(advanceRows.length)})
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="গ্রাহকের নাম বা মোবাইল..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
        {tab === 'dues' ? (
          dueRows.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">কোনো গ্রাহকের কাছে বকেয়া নেই।</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {dueRows.map(({ customer, due }) => (
                <div key={customer.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCustomerId(customer.id);
                        setActivePage('customers');
                      }}
                      className="font-semibold text-sm hover:text-emerald-700 hover:underline dark:hover:text-emerald-400"
                    >
                      {customer.name}
                    </button>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {toBanglaDigits(customer.mobile)} · {customer.village || customer.customerCode}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-bold tabular-nums text-amber-700 dark:text-amber-400">
                      {formatBDT(due)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActivePage('collect-money')}
                      className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      টাকা সংগ্রহ
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {customers.length > 0 && (
              <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/40 flex justify-end">
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const c = customers.find((x) => x.id === e.target.value);
                    if (c) {
                      setModal({ type: 'deposit', customerId: c.id, name: c.name });
                      e.target.value = '';
                    }
                  }}
                  className="rounded-lg border border-emerald-600/30 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:bg-slate-900 dark:text-emerald-400"
                >
                  <option value="">+ নতুন অগ্রিম জমা নিন...</option>
                  {customers.filter((c) => c.status !== 'archived').map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.customerCode})</option>
                  ))}
                </select>
              </div>
            )}
            {advanceRows.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">কোনো গ্রাহকের অগ্রিম জমা নেই।</div>
            ) : (
              advanceRows.map(({ customer, advance }) => (
                <div key={customer.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                  <div>
                    <div className="font-semibold text-sm">{customer.name}</div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {toBanglaDigits(customer.mobile)} · {customer.village || customer.customerCode}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold tabular-nums text-sky-700 dark:text-sky-400 mr-1">
                      {formatBDT(advance)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setModal({ type: 'deposit', customerId: customer.id, name: customer.name })}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700"
                    >
                      <Plus className="h-3 w-3" /> জমা
                    </button>
                    <button
                      type="button"
                      onClick={() => setModal({ type: 'refund', customerId: customer.id, name: customer.name, max: advance })}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:border-red-900/50 dark:text-red-400"
                    >
                      <Undo2 className="h-3 w-3" /> ফেরত
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form
            onSubmit={handleModalSubmit}
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 space-y-4"
          >
            <h3 className="text-lg font-bold">
              {modal.type === 'deposit' ? 'অগ্রিম জমা' : 'অগ্রিম ফেরত'} — {modal.name}
            </h3>
            <div className="block text-xs font-semibold">
              <span className="mb-1 block">
                টাকার পরিমাণ {modal.max !== undefined ? `(সর্বোচ্চ ${formatBDT(modal.max)})` : ''}
              </span>
              <AmountInput
                required
                value={amount}
                onChange={setAmount}
                step={50}
                min={0}
                max={modal.type === 'refund' ? modal.max : undefined}
                quickAdds={[50, 100, 500]}
                ariaLabel="টাকার পরিমাণ"
              />
            </div>
            <label className="block text-xs font-semibold">
              মাধ্যম
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold">
              মন্তব্য
              <input
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-slate-700"
              >
                বাতিল
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                নিশ্চিত করুন
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
