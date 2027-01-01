import React, { useMemo, useState } from 'react';
import { Printer, Search, Zap } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  formatBDT,
  formatDateTimeBN,
  formatMonthYearBN,
  getOfficeStatusLabel,
  matchesSearch,
  toBanglaDigits,
} from '../utils/format';

export const ReceiptsPage: React.FC = () => {
  const {
    customers,
    powerAccounts,
    bills,
    collections,
    settings,
    selectedReceiptId,
    setSelectedReceiptId,
  } = useApp();

  const [query, setQuery] = useState('');

  const custMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const billMap = useMemo(() => new Map(bills.map((b) => [b.id, b])), [bills]);
  const accMap = useMemo(() => new Map(powerAccounts.map((a) => [a.id, a])), [powerAccounts]);

  const sorted = useMemo(() => {
    return collections
      .filter((c) => {
        const cust = custMap.get(c.customerId);
        return matchesSearch([c.receiptCode, cust?.name, cust?.mobile, cust?.smsAccountNumber], query);
      })
      .sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime());
  }, [collections, custMap, query]);

  const activeReceipt =
    collections.find((c) => c.id === selectedReceiptId) || sorted[0] || null;
  const activeCustomer = activeReceipt ? custMap.get(activeReceipt.customerId) : null;
  const activeBill = activeReceipt?.billId ? billMap.get(activeReceipt.billId) : null;
  const activeAccount = activeBill ? accMap.get(activeBill.powerAccountId) : null;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Receipt list */}
      <div className="no-print lg:col-span-5 space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="রসিদ নম্বর, গ্রাহক বা মোবাইল..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-900"
          />
        </div>

        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden max-h-[600px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {sorted.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">এখনো কোনো রসিদ তৈরি হয়নি।</div>
          ) : (
            sorted.map((r) => {
              const cust = custMap.get(r.customerId);
              const selected = activeReceipt?.id === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedReceiptId(r.id)}
                  className={`w-full text-left px-4 py-3 transition ${
                    selected
                      ? 'bg-emerald-50 dark:bg-emerald-950/50'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm">{cust?.name || 'গ্রাহক'}</span>
                    <span className="font-bold tabular-nums text-sm">{formatBDT(r.amountReceived)}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
                    {r.receiptCode} · {r.paymentMethod} · {formatDateTimeBN(r.dateTime)}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Printable receipt view */}
      <div className="lg:col-span-7">
        {!activeReceipt ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            দেখার ও প্রিন্ট করার জন্য বাম পাশ থেকে একটি রসিদ নির্বাচন করুন।
          </div>
        ) : (
          <div className="space-y-4">
            <div className="no-print flex justify-end">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                <Printer className="h-4 w-4" />
                <span>রসিদ প্রিন্ট / PDF সংরক্ষণ</span>
              </button>
            </div>

            <div className="receipt-print-area mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm dark:border-slate-700">
              <div className="text-center border-b border-dashed border-slate-300 pb-4">
                <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-700 text-white">
                  <Zap className="h-5 w-5" />
                </div>
                <h2 className="text-xl font-bold">{settings.shopName || 'পল্লী বাজার বিল সেবা'}</h2>
                <p className="text-xs text-slate-600">
                  {settings.shopAddress || 'পল্লী বিদ্যুৎ বিল সংগ্রহ কেন্দ্র'}
                </p>
                {settings.shopMobile && (
                  <p className="text-xs text-slate-600 tabular-nums">মোবাইল: {toBanglaDigits(settings.shopMobile)}</p>
                )}
                <p className="mt-2 text-sm font-bold tracking-wide">
                  {activeReceipt.type === 'advance_refund'
                    ? 'অগ্রিম ফেরত রসিদ'
                    : activeReceipt.type === 'advance_deposit'
                    ? 'অগ্রিম জমা রসিদ'
                    : 'টাকা সংগ্রহের রসিদ'}
                </p>
              </div>

              <div className="py-4 text-sm space-y-1.5 border-b border-dashed border-slate-300">
                <div className="flex justify-between">
                  <span className="text-slate-500">রসিদ নম্বর:</span>
                  <span className="font-bold font-mono">{activeReceipt.receiptCode}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">তারিখ ও সময়:</span>
                  <span>{formatDateTimeBN(activeReceipt.dateTime)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">গ্রাহকের নাম:</span>
                  <span className="font-semibold">{activeCustomer?.name || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">মোবাইল:</span>
                  <span className="tabular-nums">{toBanglaDigits(activeCustomer?.mobile || '—')}</span>
                </div>
                {activeBill && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-slate-500">SMS অ্যাকাউন্ট:</span>
                      <span className="tabular-nums font-medium">
                        {toBanglaDigits(activeAccount?.smsAccountNumber || activeCustomer?.smsAccountNumber || '—')}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">বিলের মাস:</span>
                      <span>{formatMonthYearBN(activeBill.monthYear)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">অফিস স্ট্যাটাস:</span>
                      <span className="font-semibold">{getOfficeStatusLabel(activeBill.officeStatus)}</span>
                    </div>
                  </>
                )}
              </div>

              <div className="py-4 text-sm space-y-1.5 border-b border-dashed border-slate-300">
                {activeBill && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-slate-600">মূল বিদ্যুৎ বিল</span>
                      <span className="tabular-nums">{formatBDT(activeBill.billAmount)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">বিলম্ব মাশুল</span>
                      <span className="tabular-nums">{formatBDT(activeBill.lateFee)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">সার্ভিস চার্জ</span>
                      <span className="tabular-nums">{formatBDT(activeBill.serviceCharge)}</span>
                    </div>
                    <div className="flex justify-between font-semibold pt-1 border-t border-slate-200">
                      <span>মোট প্রদেয়</span>
                      <span className="tabular-nums">{formatBDT(activeBill.totalPayable)}</span>
                    </div>
                  </>
                )}

                <div className="flex justify-between font-bold text-base pt-2 text-emerald-800">
                  <span>{activeReceipt.type === 'advance_refund' ? 'ফেরত প্রদান' : 'প্রাপ্ত টাকা'}</span>
                  <span className="tabular-nums">{formatBDT(activeReceipt.amountReceived)}</span>
                </div>
                {activeReceipt.advanceAdjustedUsed > 0 && (
                  <div className="flex justify-between text-xs text-slate-600">
                    <span>অগ্রিম থেকে সমন্বয়</span>
                    <span className="tabular-nums">{formatBDT(activeReceipt.advanceAdjustedUsed)}</span>
                  </div>
                )}
                {activeReceipt.returnedChange > 0 && (
                  <div className="flex justify-between text-xs text-slate-600">
                    <span>ফেরত দেওয়া টাকা</span>
                    <span className="tabular-nums">{formatBDT(activeReceipt.returnedChange)}</span>
                  </div>
                )}
                {activeReceipt.addedToAdvance > 0 && (
                  <div className="flex justify-between text-xs text-sky-700">
                    <span>অগ্রিম হিসেবে জমা</span>
                    <span className="tabular-nums">{formatBDT(activeReceipt.addedToAdvance)}</span>
                  </div>
                )}
                {activeBill && (
                  <div className="flex justify-between text-xs font-semibold pt-1">
                    <span>বিলের বর্তমান বকেয়া</span>
                    <span className="tabular-nums">{formatBDT(activeBill.dueAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-xs text-slate-500 pt-1">
                  <span>পেমেন্ট মাধ্যম</span>
                  <span>{activeReceipt.paymentMethod}</span>
                </div>
              </div>

              <div className="pt-4 text-center text-xs text-slate-500 space-y-1">
                {activeReceipt.comment && <p className="italic">মন্তব্য: {activeReceipt.comment}</p>}
                <p>{settings.receiptFooterNote}</p>
                {activeBill?.officeStatus !== 'paid' && activeReceipt.type === 'collection' && (
                  <p className="text-[11px] text-amber-700 font-medium pt-1">
                    বিঃদ্রঃ এই রসিদটি দোকানে টাকা জমার প্রমাণ। বিদ্যুৎ অফিসে বিল পরিশোধের পর আপডেট জানানো হবে।
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
