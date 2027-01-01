import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
} from 'recharts';
import { Download } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PAYMENT_METHODS } from '../types';
import {
  formatBDT,
  formatMonthYearBN,
  getDhakaMonthYear,
  roundMoney,
  toBanglaDigits,
} from '../utils/format';

const COLORS = ['#15803d', '#e11d48', '#d97706', '#7c3aed', '#64748b'];

export const ReportsPage: React.FC = () => {
  const { customers, bills, collections, officePayments, expenses } = useApp();
  const [selectedMonth, setSelectedMonth] = useState<string>(getDhakaMonthYear());
  const [scope, setScope] = useState<'month' | 'all'>('month');

  const monthOptions = useMemo(() => {
    const s = new Set([
      getDhakaMonthYear(),
      ...bills.map((b) => b.monthYear),
      ...collections.map((c) => (c.dateTime || '').slice(0, 7)),
      ...officePayments.map((p) => (p.paidDate || '').slice(0, 7)),
      ...expenses.map((e) => (e.date || '').slice(0, 7)),
    ].filter(Boolean));
    return Array.from(s).sort().reverse();
  }, [bills, collections, officePayments, expenses]);

  const report = useMemo(() => {
    const match = (d?: string) => scope === 'all' || (d || '').startsWith(selectedMonth);
    const validBills = bills.filter((b) => b.officeStatus !== 'cancelled_or_revision' && match(b.monthYear));
    const fCols = collections.filter((c) => match(c.dateTime));
    const fPays = officePayments.filter((p) => match(p.paidDate));
    const fExps = expenses.filter((e) => match(e.date));

    const billMap = new Map(bills.map((b) => [b.id, b]));
    const collectedServiceCharge = roundMoney(
      fCols.reduce((sum, c) => {
        if (c.type !== 'collection' || !c.billId) return sum;
        const b = billMap.get(c.billId);
        if (!b || b.totalPayable <= 0) return sum;
        const ratio = Math.min(1, (c.appliedToBill + c.advanceAdjustedUsed) / b.totalPayable);
        return sum + b.serviceCharge * ratio;
      }, 0)
    );

    const paymentCharges = roundMoney(fPays.reduce((s, p) => s + (p.paymentCharge || 0), 0));
    const otherExpenses = roundMoney(fExps.reduce((s, e) => s + e.amount, 0));
    const netProfit = roundMoney(collectedServiceCharge - paymentCharges - otherExpenses);

    const totalBilledPrincipal = roundMoney(validBills.reduce((s, b) => s + b.billAmount + b.lateFee, 0));
    const totalBilledService = roundMoney(validBills.reduce((s, b) => s + b.serviceCharge, 0));
    const totalCollected = roundMoney(
      fCols
        .filter((c) => c.type !== 'advance_refund')
        .reduce((s, c) => s + Math.max(0, c.amountReceived - (c.returnedChange || 0)), 0)
    );
    const totalOfficePaid = roundMoney(fPays.reduce((s, p) => s + p.amountPaid, 0));

    const methodData = PAYMENT_METHODS.map((m) => ({
      name: m,
      value: roundMoney(
        fCols
          .filter((c) => c.paymentMethod === m && c.type !== 'advance_refund')
          .reduce((s, c) => s + Math.max(0, c.amountReceived - (c.returnedChange || 0)), 0)
      ),
    })).filter((x) => x.value > 0);

    return {
      billCount: validBills.length,
      totalBilledPrincipal,
      totalBilledService,
      collectedServiceCharge,
      paymentCharges,
      otherExpenses,
      netProfit,
      totalCollected,
      totalOfficePaid,
      methodData,
      fCols,
      fPays,
      fExps,
      validBills,
    };
  }, [bills, collections, officePayments, expenses, scope, selectedMonth]);

  const exportExcel = () => {
    const custMap = new Map(customers.map((c) => [c.id, c.name]));
    const wb = XLSX.utils.book_new();
    const summaryRows = [
      { বিবরণ: 'মোট বিল সংখ্যা', মান: report.billCount },
      { বিবরণ: 'মূল বিদ্যুৎ বিল + বিলম্ব মাশুল', মান: report.totalBilledPrincipal },
      { বিবরণ: 'মোট আরোপিত সার্ভিস চার্জ', মান: report.totalBilledService },
      { বিবরণ: 'আদায়কৃত সার্ভিস চার্জ (আয়)', মান: report.collectedServiceCharge },
      { বিবরণ: 'মোট গ্রাহক টাকা সংগ্রহ', মান: report.totalCollected },
      { বিবরণ: 'বিদ্যুৎ অফিসে পরিশোধ', মান: report.totalOfficePaid },
      { বিবরণ: 'পেমেন্ট চার্জ / ফি', মান: report.paymentCharges },
      { বিবরণ: 'অন্যান্য ব্যবসায়িক খরচ', মান: report.otherExpenses },
      { বিবরণ: 'নিট লাভ', মান: report.netProfit },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary');

    const billRows = report.validBills.map((b) => ({
      BillCode: b.billCode,
      Customer: custMap.get(b.customerId) || '',
      Month: b.monthYear,
      BillAmount: b.billAmount,
      LateFee: b.lateFee,
      ServiceCharge: b.serviceCharge,
      TotalPayable: b.totalPayable,
      Collected: b.totalCollected,
      Due: b.dueAmount,
      CollectionStatus: b.collectionStatus,
      OfficeStatus: b.officeStatus,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(billRows), 'Bills');

    XLSX.writeFile(wb, `palli-bill-report-${scope === 'all' ? 'all' : selectedMonth}.xlsx`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setScope('month')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                scope === 'month' ? 'bg-white text-emerald-800 shadow-sm dark:bg-slate-900 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              মাসিক
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                scope === 'all' ? 'bg-white text-emerald-800 shadow-sm dark:bg-slate-900 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              সর্বমোট
            </button>
          </div>
          {scope === 'month' && (
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            >
              {monthOptions.map((m) => (
                <option key={m} value={m}>{formatMonthYearBN(m)}</option>
              ))}
            </select>
          )}
        </div>

        <button
          type="button"
          onClick={exportExcel}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
        >
          <Download className="h-4 w-4" />
          <span>Excel রিপোর্ট ডাউনলোড</span>
        </button>
      </div>

      {/* Profit & Loss Breakdown */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">আদায়কৃত সার্ভিস চার্জ (আয়)</div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatBDT(report.collectedServiceCharge)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">পেমেন্ট চার্জ / ফি</div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatBDT(report.paymentCharges)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">অন্যান্য ব্যবসায়িক খরচ</div>
          <div className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatBDT(report.otherExpenses)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">নিট লাভ</div>
          <div className={`mt-1.5 text-2xl font-bold tabular-nums ${report.netProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
            {formatBDT(report.netProfit)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <h3 className="text-base font-bold">বিস্তারিত হিসাবের সারসংক্ষেপ</h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            {[
              { label: 'মোট বিল সংখ্যা', value: `${toBanglaDigits(report.billCount)}টি` },
              { label: 'মূল বিদ্যুৎ বিল + বিলম্ব মাশুল', value: formatBDT(report.totalBilledPrincipal) },
              { label: 'মোট আরোপিত সার্ভিস চার্জ', value: formatBDT(report.totalBilledService) },
              { label: 'মোট টাকা সংগ্রহ', value: formatBDT(report.totalCollected) },
              { label: 'বিদ্যুৎ অফিসে পরিশোধ', value: formatBDT(report.totalOfficePaid) },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between py-2.5">
                <span className="text-slate-600 dark:text-slate-300">{row.label}</span>
                <span className="font-bold tabular-nums">{row.value}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-base font-bold mb-2">মাধ্যম অনুযায়ী সংগ্রহ</h3>
          {report.methodData.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">এই সময়ে কোনো সংগ্রহ নেই।</div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={report.methodData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={80}
                    label
                  >
                    {report.methodData.map((_entry, idx) => (
                      <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: unknown) => formatBDT(Number(v))} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
