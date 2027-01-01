import React, { useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ExpenseEntry, PAYMENT_METHODS, PaymentMethod } from '../types';
import { AmountInput } from '../components/AmountInput';
import {
  formatBDT,
  formatDateTimeBN,
  getDhakaTodayISO,
  matchesSearch,
  parseNumericInput,
  roundMoney,
} from '../utils/format';

export const LedgerPage: React.FC = () => {
  const {
    customers,
    collections,
    officePayments,
    expenses,
    addExpense,
    deleteExpense,
    confirm,
    showToast,
  } = useApp();

  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'collection' | 'office' | 'expense'>('all');
  const [methodFilter, setMethodFilter] = useState<string>('all');
  const [showExpenseModal, setShowExpenseModal] = useState(false);

  const [expenseForm, setExpenseForm] = useState({
    title: '',
    category: 'অন্যান্য খরচ' as ExpenseEntry['category'],
    amount: '',
    paymentMethod: 'ক্যাশ' as PaymentMethod,
    date: getDhakaTodayISO(),
    note: '',
  });

  const custMap = useMemo(() => new Map(customers.map((c) => [c.id, c.name])), [customers]);

  const entries = useMemo(() => {
    const list: Array<{
      id: string;
      rawId: string;
      kind: 'collection' | 'office' | 'expense';
      date: string;
      title: string;
      subtitle: string;
      method: PaymentMethod;
      inAmount: number;
      outAmount: number;
    }> = [];

    for (const c of collections) {
      const isRefund = c.type === 'advance_refund';
      list.push({
        id: `col-${c.id}`,
        rawId: c.id,
        kind: 'collection',
        date: c.dateTime,
        title: custMap.get(c.customerId) || 'গ্রাহক',
        subtitle: `${c.receiptCode} · ${isRefund ? 'অগ্রিম ফেরত' : c.type === 'advance_deposit' ? 'অগ্রিম জমা' : 'টাকা সংগ্রহ'}${c.comment ? ' · ' + c.comment : ''}`,
        method: c.paymentMethod,
        inAmount: isRefund ? 0 : Math.max(0, c.amountReceived - (c.returnedChange || 0)),
        outAmount: isRefund ? c.amountReceived : 0,
      });
    }

    for (const p of officePayments) {
      list.push({
        id: `off-${p.id}`,
        rawId: p.id,
        kind: 'office',
        date: p.createdAt || p.paidDate,
        title: custMap.get(p.customerId) || 'বিদ্যুৎ অফিস',
        subtitle: `বিল পরিশোধ · TrxID: ${p.transactionId || '—'}${p.paymentCharge ? ' · চার্জ ' + formatBDT(p.paymentCharge) : ''}`,
        method: p.paymentMethod,
        inAmount: 0,
        outAmount: p.amountPaid + (p.paymentCharge || 0),
      });
    }

    for (const e of expenses) {
      list.push({
        id: `exp-${e.id}`,
        rawId: e.id,
        kind: 'expense',
        date: e.createdAt || e.date,
        title: e.title,
        subtitle: `${e.category}${e.note ? ' · ' + e.note : ''}`,
        method: e.paymentMethod,
        inAmount: 0,
        outAmount: e.amount,
      });
    }

    return list
      .filter((item) => {
        if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
        if (methodFilter !== 'all' && item.method !== methodFilter) return false;
        return matchesSearch([item.title, item.subtitle, item.method], query);
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [collections, officePayments, expenses, custMap, kindFilter, methodFilter, query]);

  const totals = useMemo(() => {
    const totalIn = roundMoney(entries.reduce((s, e) => s + e.inAmount, 0));
    const totalOut = roundMoney(entries.reduce((s, e) => s + e.outAmount, 0));
    return { totalIn, totalOut, net: roundMoney(totalIn - totalOut) };
  }, [entries]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseNumericInput(expenseForm.amount);
    if (!expenseForm.title.trim() || amt <= 0) {
      showToast('খরচের বিবরণ ও সঠিক পরিমাণ লিখুন।', 'error');
      return;
    }
    await addExpense({
      title: expenseForm.title.trim(),
      category: expenseForm.category,
      amount: amt,
      paymentMethod: expenseForm.paymentMethod,
      date: expenseForm.date,
      note: expenseForm.note.trim(),
    });
    setExpenseForm({
      title: '',
      category: 'অন্যান্য খরচ',
      amount: '',
      paymentMethod: 'ক্যাশ',
      date: getDhakaTodayISO(),
      note: '',
    });
    setShowExpenseModal(false);
  };

  const handleDeleteExpense = async (rawId: string, title: string) => {
    const ok = await confirm({
      title: 'খরচের এন্ট্রি মুছবেন?',
      message: `"${title}" খরচের এন্ট্রি স্থায়ীভাবে মুছে ফেলা হবে।`,
      confirmLabel: 'মুছে ফেলুন',
      danger: true,
    });
    if (ok) await deleteExpense(rawId);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid grid-cols-3 gap-4 text-xs sm:text-sm">
          <div>
            <span className="text-slate-500">মোট জমা: </span>
            <strong className="tabular-nums text-emerald-700 dark:text-emerald-400">{formatBDT(totals.totalIn)}</strong>
          </div>
          <div>
            <span className="text-slate-500">মোট খরচ/পরিশোধ: </span>
            <strong className="tabular-nums text-slate-900 dark:text-white">{formatBDT(totals.totalOut)}</strong>
          </div>
          <div>
            <span className="text-slate-500">পার্থক্য: </span>
            <strong className="tabular-nums">{formatBDT(totals.net)}</strong>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowExpenseModal(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>ব্যবসায়িক খরচ লিখুন</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="নাম, রসিদ, TrxID বা বিবরণ..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
        <select
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value as any)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="all">সকল লেনদেন</option>
          <option value="collection">গ্রাহকের টাকা সংগ্রহ/অগ্রিম</option>
          <option value="office">বিদ্যুৎ অফিসে পরিশোধ</option>
          <option value="expense">ব্যবসায়িক খরচ</option>
        </select>
        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="all">সকল মাধ্যম</option>
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
        {entries.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">কোনো লেনদেন পাওয়া যায়নি।</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">তারিখ ও সময়</th>
                  <th className="px-4 py-3 text-left font-semibold">বিবরণ</th>
                  <th className="px-4 py-3 text-left font-semibold">মাধ্যম</th>
                  <th className="px-4 py-3 text-right font-semibold">জমা (+)</th>
                  <th className="px-4 py-3 text-right font-semibold">খরচ/পরিশোধ (−)</th>
                  <th className="px-4 py-3 text-right font-semibold"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {entries.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3 text-xs whitespace-nowrap text-slate-500">
                      {formatDateTimeBN(item.date)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{item.title}</div>
                      <div className="text-xs text-slate-500">{item.subtitle}</div>
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">{item.method}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {item.inAmount > 0 ? formatBDT(item.inAmount) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {item.outAmount > 0 ? formatBDT(item.outAmount) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {item.kind === 'expense' && (
                        <button
                          type="button"
                          onClick={() => handleDeleteExpense(item.rawId, item.title)}
                          className="p-1 text-slate-400 hover:text-red-600"
                          title="খরচ মুছুন"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showExpenseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form
            onSubmit={handleAddExpense}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 space-y-4"
          >
            <h3 className="text-lg font-bold">নতুন ব্যবসায়িক খরচ</h3>
            <label className="block text-xs font-semibold">
              খরচের নাম *
              <input
                required
                value={expenseForm.title}
                onChange={(e) => setExpenseForm({ ...expenseForm, title: e.target.value })}
                placeholder="যেমন: ইন্টারনেট বিল বা কাগজ কেনা"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block col-span-2 text-xs font-semibold">
                ক্যাটাগরি
                <select
                  value={expenseForm.category}
                  onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value as ExpenseEntry['category'] })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="দোকান ভাড়া">দোকান ভাড়া</option>
                  <option value="ইন্টারনেট/মোবাইল">ইন্টারনেট/মোবাইল</option>
                  <option value="যাতায়াত">যাতায়াত</option>
                  <option value="স্টেশনারি">স্টেশনারি</option>
                  <option value="অন্যান্য খরচ">অন্যান্য খরচ</option>
                </select>
              </label>
              <div className="block col-span-2 text-xs font-semibold">
                <span className="mb-1 block">টাকার পরিমাণ *</span>
                <AmountInput
                  required
                  value={expenseForm.amount}
                  onChange={(val) => setExpenseForm({ ...expenseForm, amount: val })}
                  step={50}
                  min={0}
                  quickAdds={[50, 100, 500]}
                  ariaLabel="খরচের পরিমাণ"
                />
              </div>
              <label className="block text-xs font-semibold">
                পেমেন্ট মাধ্যম
                <select
                  value={expenseForm.paymentMethod}
                  onChange={(e) => setExpenseForm({ ...expenseForm, paymentMethod: e.target.value as PaymentMethod })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold">
                তারিখ
                <input
                  type="date"
                  value={expenseForm.date}
                  onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </label>
            </div>
            <label className="block text-xs font-semibold">
              নোট
              <input
                value={expenseForm.note}
                onChange={(e) => setExpenseForm({ ...expenseForm, note: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowExpenseModal(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-slate-700"
              >
                বাতিল
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                সংরক্ষণ করুন
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
