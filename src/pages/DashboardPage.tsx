import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Edit3,
  MessageCircle,
  Plus,
  Receipt,
  ScanLine,
  Search,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Bill } from '../types';
import {
  formatBDT,
  formatMonthYearBN,
  getDhakaMonthYear,
  matchesSearch,
  toBanglaDigits,
} from '../utils/format';
import {
  buildWhatsAppUrl,
  copyTextToClipboard,
  formatBillReceiptText,
  formatDueReminderText,
  getDueCountdownInfo,
} from '../utils/whatsapp';
import { BillEditModal, BillReceiptModal, OfficePaidModal } from '../components/BillModals';
import { OfficeShortListModal } from '../components/OfficeShortListModal';

export const DashboardPage: React.FC = () => {
  const {
    customers,
    powerAccounts,
    bills,
    settings,
    setActivePage,
    setSelectedCustomerId,
    showToast,
  } = useApp();

  const [query, setQuery] = useState('');
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [payingBill, setPayingBill] = useState<Bill | null>(null);
  const [receiptBill, setReceiptBill] = useState<Bill | null>(null);
  const [showShortList, setShowShortList] = useState(false);

  const custMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const accMap = useMemo(() => new Map(powerAccounts.map((a) => [a.id, a])), [powerAccounts]);

  const activeCustomers = useMemo(
    () => customers.filter((c) => c.status !== 'archived'),
    [customers]
  );

  const searchResults = useMemo(() => {
    const q = query.trim();
    if (!q) return [];
    return activeCustomers
      .filter((c) => {
        const myAccs = powerAccounts.filter((p) => p.customerId === c.id);
        return matchesSearch(
          [
            c.name,
            c.mobile,
            c.altMobile,
            c.customerCode,
            c.smsAccountNumber,
            c.meterNumber,
            c.consumerNumber,
            c.village,
            c.address,
            ...myAccs.flatMap((m) => [m.smsAccountNumber, m.meterNumber, m.consumerNumber]),
          ],
          q
        );
      })
      .slice(0, 8);
  }, [activeCustomers, powerAccounts, query]);

  const currentMonth = getDhakaMonthYear();

  const stats = useMemo(() => {
    const validBills = bills.filter((b) => b.officeStatus !== 'cancelled_or_revision');
    const unpaidOffice = validBills.filter((b) => b.officeStatus === 'unpaid');
    const paidThisMonth = validBills.filter(
      (b) => b.officeStatus === 'paid' && b.monthYear === currentMonth
    );
    const thisMonthBills = validBills.filter((b) => b.monthYear === currentMonth);
    const serviceChargeIncome = thisMonthBills.reduce((s, b) => s + (b.serviceCharge || 0), 0);
    return {
      customerCount: activeCustomers.length,
      unpaidCount: unpaidOffice.length,
      unpaidAmount: unpaidOffice.reduce((s, b) => s + b.billAmount + (b.lateFee || 0), 0),
      paidThisMonthCount: paidThisMonth.length,
      paidThisMonthAmount: paidThisMonth.reduce((s, b) => s + b.billAmount + (b.lateFee || 0), 0),
      thisMonthBillCount: thisMonthBills.length,
      serviceChargeIncome,
    };
  }, [activeCustomers.length, bills, currentMonth]);

  const unpaidBills = useMemo(
    () =>
      bills
        .filter((b) => b.officeStatus === 'unpaid')
        .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999')),
    [bills]
  );

  // ১. শেষ তারিখের রিমাইন্ডার — মেয়াদ শেষ / আজই / ১–২ দিন বাকি
  const urgentDueBills = useMemo(
    () =>
      unpaidBills
        .map((bill) => ({ bill, due: getDueCountdownInfo(bill.dueDate) }))
        .filter(
          (item): item is { bill: Bill; due: NonNullable<ReturnType<typeof getDueCountdownInfo>> } =>
            Boolean(item.due && item.due.days <= 2)
        ),
    [unpaidBills]
  );

  const openCustomerProfile = (customerId: string) => {
    setSelectedCustomerId(customerId);
    setActivePage('customers');
  };

  const handleCopyBill = async (bill: Bill) => {
    const customer = custMap.get(bill.customerId);
    const account = accMap.get(bill.powerAccountId);
    const text = formatBillReceiptText({ customer, bill, account, settings });
    const ok = await copyTextToClipboard(text);
    if (ok) {
      showToast('রসিদের মেসেজ কপি হয়েছে! এখন WhatsApp-এ পেস্ট করুন।');
    } else {
      showToast('কপি করা যায়নি।', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Hero Instant Search & Primary Actions */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              গ্রাহক খুঁজুন বা বিল যোগ করুন
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              মোবাইল, SMS নম্বর, মিটার নম্বর বা নাম লিখলেই আগের প্রোফাইল দেখাবে।
            </p>
          </div>
          {unpaidBills.length > 0 && (
            <button
              type="button"
              onClick={() => setShowShortList(true)}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-600/30 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 transition whitespace-nowrap shrink-0 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950"
            >
              <ClipboardList className="h-4 w-4" />
              <span>অফিসে জমার লিস্ট</span>
            </button>
          )}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="মোবাইল, SMS নম্বর, মিটার বা গ্রাহকের নাম লিখুন..."
            className="w-full rounded-xl border border-slate-300 bg-slate-50 py-3.5 pl-12 pr-4 text-sm sm:text-base transition focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:focus:bg-slate-900"
          />
        </div>

        {/* Live Matching Customer Results */}
        {query.trim() && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 divide-y divide-slate-200 dark:border-slate-700 dark:bg-slate-800/40 dark:divide-slate-700 overflow-hidden">
            {searchResults.length === 0 ? (
              <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  &ldquo;{query}&rdquo; দিয়ে কোনো গ্রাহক পাওয়া যায়নি।
                </p>
                <button
                  type="button"
                  onClick={() => setActivePage('scan-bill')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>নতুন বিল হিসেবে যোগ করুন</span>
                </button>
              </div>
            ) : (
              searchResults.map((c) => {
                const lastBill = bills
                  .filter((b) => b.customerId === c.id && b.officeStatus !== 'cancelled_or_revision')
                  .sort((a, b) => b.monthYear.localeCompare(a.monthYear))[0];
                const initial = (c.name || 'গ').trim().charAt(0);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => openCustomerProfile(c.id)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-white dark:hover:bg-slate-800"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                        {initial}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate">
                          {c.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                          {c.mobile ? toBanglaDigits(c.mobile) : ''}
                          {c.mobile && c.smsAccountNumber ? ' · ' : ''}
                          {c.smsAccountNumber ? `SMS: ${toBanglaDigits(c.smsAccountNumber)}` : ''}
                          {c.village ? ` · ${c.village}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-right">
                      {lastBill ? (
                        <div>
                          <div className="text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                            {formatBDT(lastBill.totalPayable)}
                          </div>
                          <div
                            className={`text-[11px] font-semibold ${
                              lastBill.officeStatus === 'paid'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {lastBill.officeStatus === 'paid' ? 'পরিশোধিত' : 'অফিসে বাকি'}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">বিল নেই</span>
                      )}
                      <ArrowRight className="h-4 w-4 text-slate-400" />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        )}

        {/* Two Primary Action Buttons */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setActivePage('scan-bill')}
            className="inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-xl bg-emerald-700 px-5 py-3 text-sm sm:text-base font-bold text-white hover:bg-emerald-800 active:scale-[0.99] transition"
          >
            <ScanLine className="h-5 w-5" />
            <span>বিল স্ক্যান করুন</span>
          </button>
          <button
            type="button"
            onClick={() => setActivePage('new-customer')}
            className="inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm sm:text-base font-bold text-slate-800 hover:bg-slate-50 active:scale-[0.99] transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            <UserPlus className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
            <span>নতুন গ্রাহক যোগ</span>
          </button>
        </div>
      </section>

      {/* 4 Balanced KPI Stat Cards */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setActivePage('customers')}
          className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 text-left transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              মোট গ্রাহক
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <Users className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {toBanglaDigits(stats.customerCount)} জন
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            সক্রিয় তালিকা
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActivePage('monthly-bills')}
          className="rounded-2xl border border-amber-200/90 bg-white p-4 sm:p-5 text-left transition hover:border-amber-400 dark:border-amber-900/60 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">
              অফিসে বাকি
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
              <Clock className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-2xl font-bold tabular-nums text-amber-800 dark:text-amber-300">
            {toBanglaDigits(stats.unpaidCount)}টি
          </div>
          <div className="mt-0.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            মোট {formatBDT(stats.unpaidAmount)}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActivePage('monthly-bills')}
          className="rounded-2xl border border-emerald-200/90 bg-white p-4 sm:p-5 text-left transition hover:border-emerald-400 dark:border-emerald-900/60 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              এই মাসে জমা
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-2xl font-bold tabular-nums text-emerald-800 dark:text-emerald-300">
            {toBanglaDigits(stats.paidThisMonthCount)}টি
          </div>
          <div className="mt-0.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            মোট {formatBDT(stats.paidThisMonthAmount)}
          </div>
        </button>

        {/* ২. মাসিক সার্ভিস চার্জ আয় */}
        <button
          type="button"
          onClick={() => setActivePage('monthly-bills')}
          className="rounded-2xl border border-sky-200/90 bg-white p-4 sm:p-5 text-left transition hover:border-sky-400 dark:border-sky-900/60 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-sky-800 dark:text-sky-300">
              সার্ভিস চার্জ আয়
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-100 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-2xl font-bold tabular-nums text-sky-800 dark:text-sky-300">
            {formatBDT(stats.serviceChargeIncome)}
          </div>
          <div className="mt-0.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {formatMonthYearBN(currentMonth)} · {toBanglaDigits(stats.thisMonthBillCount)}টি বিল
          </div>
        </button>
      </section>

      {/* ১. শেষ তারিখের জরুরি রিমাইন্ডার */}
      {urgentDueBills.length > 0 && (
        <section className="rounded-2xl border border-rose-200 bg-rose-50/50 dark:border-rose-900/60 dark:bg-rose-950/20 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200/70 px-5 py-3.5 dark:border-rose-900/50">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-300">
                <BellRing className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-rose-900 dark:text-rose-200">
                  শেষ তারিখের রিমাইন্ডার ({toBanglaDigits(urgentDueBills.length)}টি বিল)
                </h3>
                <p className="text-xs text-rose-700/80 dark:text-rose-300/80">
                  মেয়াদ শেষ অথবা আর ১–২ দিন বাকি আছে — এক ক্লিকে গ্রাহককে WhatsApp রিমাইন্ডার পাঠান
                </p>
              </div>
            </div>
          </div>

          <div className="divide-y divide-rose-200/60 dark:divide-rose-900/40">
            {urgentDueBills.slice(0, 6).map(({ bill, due }) => {
              const customer = custMap.get(bill.customerId);
              const account = accMap.get(bill.powerAccountId);
              const reminderText = formatDueReminderText({ customer, bill, account, settings });
              const waReminderUrl = buildWhatsAppUrl(customer?.mobile, reminderText);
              const isOverdue = due.tone === 'overdue' || due.tone === 'today';
              return (
                <div
                  key={bill.id}
                  className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between bg-white/60 dark:bg-slate-900/40"
                >
                  <button
                    type="button"
                    onClick={() => customer && openCustomerProfile(customer.id)}
                    className="text-left min-w-0 space-y-0.5"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-bold text-slate-900 dark:text-white truncate">
                        {customer?.name || 'গ্রাহক'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-bold ${
                          isOverdue
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {due.label}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {formatMonthYearBN(bill.monthYear)}
                      <span aria-hidden="true"> · </span>
                      মোট {formatBDT(bill.totalPayable)}
                      {(account?.smsAccountNumber || customer?.smsAccountNumber) && (
                        <>
                          <span aria-hidden="true"> · </span>
                          SMS: {toBanglaDigits(account?.smsAccountNumber || customer?.smsAccountNumber)}
                        </>
                      )}
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <a
                      href={waReminderUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition whitespace-nowrap"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>WhatsApp রিমাইন্ডার</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setPayingBill(bill)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-600/30 bg-white px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 transition whitespace-nowrap dark:border-emerald-800 dark:bg-slate-800 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>পরিশোধ মার্ক</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Pending Office Payment List */}
      <section className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              অফিসে পরিশোধ বাকি আছে ({toBanglaDigits(unpaidBills.length)}টি)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              যে বিলগুলো এখনো বিদ্যুৎ অফিসে জমা দেওয়া হয়নি
            </p>
          </div>
          <div className="flex items-center gap-3">
            {unpaidBills.length > 0 && (
              <button
                type="button"
                onClick={() => setShowShortList(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400 whitespace-nowrap"
              >
                <ClipboardList className="h-3.5 w-3.5" />
                <span>শর্ট লিস্ট কপি</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActivePage('monthly-bills')}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 hover:underline dark:text-slate-300 dark:hover:text-white whitespace-nowrap"
            >
              সব বিল দেখুন
            </button>
          </div>
        </div>

        {unpaidBills.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600/80" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              সব বিল অফিসে পরিশোধ করা হয়ে গেছে! কোনো বিল বাকি নেই।
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {unpaidBills.slice(0, 12).map((bill) => {
              const customer = custMap.get(bill.customerId);
              const account = accMap.get(bill.powerAccountId);
              const receiptText = formatBillReceiptText({ customer, bill, account, settings });
              const waUrl = buildWhatsAppUrl(customer?.mobile, receiptText);
              const due = getDueCountdownInfo(bill.dueDate);
              const isOverdue = due && (due.tone === 'overdue' || due.tone === 'today');
              const isSoon = due && due.tone === 'soon';
              return (
                <div
                  key={bill.id}
                  className={`flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between transition ${
                    isOverdue
                      ? 'bg-rose-50/30 hover:bg-rose-50/60 dark:bg-rose-950/10 dark:hover:bg-rose-950/20'
                      : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => customer && openCustomerProfile(customer.id)}
                    className="text-left min-w-0 space-y-0.5"
                  >
                    <div className="font-bold text-slate-900 dark:text-white truncate">
                      {customer?.name || 'গ্রাহক'}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>{formatMonthYearBN(bill.monthYear)}</span>
                      {due && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              isOverdue
                                ? 'font-bold text-rose-600 dark:text-rose-400'
                                : isSoon
                                ? 'font-bold text-amber-700 dark:text-amber-400'
                                : ''
                            }
                          >
                            {due.label}
                          </span>
                        </>
                      )}
                      {(account?.smsAccountNumber || customer?.smsAccountNumber) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            SMS: {toBanglaDigits(account?.smsAccountNumber || customer?.smsAccountNumber)}
                          </span>
                        </>
                      )}
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="mr-1 text-base font-bold tabular-nums text-slate-900 dark:text-white">
                      {formatBDT(bill.totalPayable)}
                    </span>

                    <button
                      type="button"
                      onClick={() => setPayingBill(bill)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 transition whitespace-nowrap"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>পরিশোধ মার্ক</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setEditingBill(bill)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      title="বিল এডিট করুন"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>

                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                      title="WhatsApp-এ রসিদ পাঠান"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                    </a>

                    <button
                      type="button"
                      onClick={() => handleCopyBill(bill)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      title="মেসেজ কপি করুন"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setReceiptBill(bill)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      title="রসিদ দেখুন"
                    >
                      <Receipt className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Modals */}
      {showShortList && (
        <OfficeShortListModal
          bills={bills}
          customers={customers}
          powerAccounts={powerAccounts}
          onClose={() => setShowShortList(false)}
        />
      )}
      {editingBill && (
        <BillEditModal
          bill={editingBill}
          customer={custMap.get(editingBill.customerId)}
          onClose={() => setEditingBill(null)}
        />
      )}
      {payingBill && (
        <OfficePaidModal
          bill={payingBill}
          customer={custMap.get(payingBill.customerId)}
          onClose={() => setPayingBill(null)}
        />
      )}
      {receiptBill && (
        <BillReceiptModal
          bill={receiptBill}
          customer={custMap.get(receiptBill.customerId)}
          account={accMap.get(receiptBill.powerAccountId)}
          onClose={() => setReceiptBill(null)}
        />
      )}
    </div>
  );
};
