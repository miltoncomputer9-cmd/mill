import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Receipt,
  Search,
  Trash2,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Bill, Customer } from '../types';
import {
  formatBDT,
  formatDateBN,
  formatMonthYearBN,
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
import {
  BillEditModal,
  BillReceiptModal,
  OfficePaidModal,
  QuickAddBillModal,
} from '../components/BillModals';

export const CustomersPage: React.FC = () => {
  const {
    customers,
    powerAccounts,
    bills,
    settings,
    selectedCustomerId,
    setSelectedCustomerId,
    setActivePage,
    updateCustomer,
    archiveCustomer,
    addPowerAccount,
    showToast,
    confirm,
  } = useApp();

  const [query, setQuery] = useState('');
  const [showAddMeter, setShowAddMeter] = useState(false);
  const [meterForm, setMeterForm] = useState({
    label: '',
    smsAccountNumber: '',
    meterNumber: '',
    consumerNumber: '',
    officeName: '',
  });
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);

  const [showAddBillModal, setShowAddBillModal] = useState(false);
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [payingBill, setPayingBill] = useState<Bill | null>(null);
  const [receiptBill, setReceiptBill] = useState<Bill | null>(null);

  const accMap = useMemo(() => new Map(powerAccounts.map((a) => [a.id, a])), [powerAccounts]);

  const activeCustomers = useMemo(
    () => customers.filter((c) => c.status !== 'archived'),
    [customers]
  );

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const filtered = useMemo(() => {
    return activeCustomers.filter((c) => {
      const myMeters = powerAccounts.filter((p) => p.customerId === c.id);
      return matchesSearch(
        [
          c.customerCode,
          c.name,
          c.mobile,
          c.altMobile,
          c.smsAccountNumber,
          c.meterNumber,
          c.consumerNumber,
          c.village,
          c.address,
          c.officeName,
          ...myMeters.flatMap((m) => [m.smsAccountNumber, m.meterNumber, m.consumerNumber]),
        ],
        query
      );
    });
  }, [activeCustomers, powerAccounts, query]);

  const handleArchive = async (cust: Customer) => {
    const ok = await confirm({
      title: 'গ্রাহক তালিকা থেকে সরাবেন?',
      message: `"${cust.name}"-এর আগের সব বিলের হিসাব নিরাপদ থাকবে, তবে তিনি মূল তালিকা থেকে আর্কাইভ হয়ে যাবেন।`,
      confirmLabel: 'সরিয়ে ফেলুন',
      danger: true,
    });
    if (ok) {
      await archiveCustomer(cust.id);
      setSelectedCustomerId(null);
    }
  };

  const handleAddMeterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    if (!meterForm.smsAccountNumber.trim() && !meterForm.meterNumber.trim()) {
      showToast('SMS নম্বর বা মিটার নম্বর দিন।', 'error');
      return;
    }
    await addPowerAccount({
      customerId: selectedCustomer.id,
      smsAccountNumber: meterForm.smsAccountNumber,
      meterNumber: meterForm.meterNumber,
      consumerNumber: meterForm.consumerNumber,
      officeName: meterForm.officeName || selectedCustomer.officeName,
      label: meterForm.label || 'অতিরিক্ত মিটার',
    });
    setMeterForm({ label: '', smsAccountNumber: '', meterNumber: '', consumerNumber: '', officeName: '' });
    setShowAddMeter(false);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer) return;
    if (!editingCustomer.name.trim()) {
      showToast('গ্রাহকের নাম লিখুন।', 'error');
      return;
    }
    await updateCustomer(editingCustomer.id, {
      name: editingCustomer.name.trim(),
      mobile: editingCustomer.mobile.trim(),
      altMobile: editingCustomer.altMobile,
      village: editingCustomer.village.trim(),
      address: editingCustomer.address.trim(),
      officeName: editingCustomer.officeName.trim(),
      smsAccountNumber: editingCustomer.smsAccountNumber.trim(),
      meterNumber: editingCustomer.meterNumber.trim(),
      consumerNumber: editingCustomer.consumerNumber.trim(),
      note: editingCustomer.note,
    });
    setEditingCustomer(null);
  };

  const handleCopyBill = async (bill: Bill, customer: Customer) => {
    const account = accMap.get(bill.powerAccountId);
    const text = formatBillReceiptText({ customer, bill, account, settings });
    const ok = await copyTextToClipboard(text);
    if (ok) {
      showToast('রসিদের মেসেজ কপি হয়েছে! এখন WhatsApp-এ পেস্ট করুন।');
    } else {
      showToast('কপি করা যায়নি।', 'error');
    }
  };

  /* --------------------------- Customer Profile --------------------------- */
  if (selectedCustomer) {
    const myAccounts = powerAccounts.filter((p) => p.customerId === selectedCustomer.id);
    const myBills = bills
      .filter((b) => b.customerId === selectedCustomer.id && b.officeStatus !== 'cancelled_or_revision')
      .sort((a, b) => b.monthYear.localeCompare(a.monthYear) || b.createdAt.localeCompare(a.createdAt));

    const unpaidCount = myBills.filter((b) => b.officeStatus === 'unpaid').length;

    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => setSelectedCustomerId(null)}
          className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>সব গ্রাহকের তালিকা</span>
        </button>

        {/* Clean Customer Profile Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-lg font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                {(selectedCustomer.name || 'গ').trim().charAt(0)}
              </div>
              <div className="space-y-1.5 min-w-0">
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white truncate">
                  {selectedCustomer.name}
                </h2>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-300">
                  {selectedCustomer.mobile && (
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Phone className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                      {toBanglaDigits(selectedCustomer.mobile)}
                    </span>
                  )}
                  {(selectedCustomer.village || selectedCustomer.address) && (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                      {selectedCustomer.village || selectedCustomer.address}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums pt-0.5">
                  {selectedCustomer.smsAccountNumber && (
                    <span>SMS নম্বর: <strong className="text-slate-700 dark:text-slate-200">{toBanglaDigits(selectedCustomer.smsAccountNumber)}</strong></span>
                  )}
                  {selectedCustomer.meterNumber && (
                    <span>মিটার নম্বর: <strong className="text-slate-700 dark:text-slate-200">{toBanglaDigits(selectedCustomer.meterNumber)}</strong></span>
                  )}
                  {selectedCustomer.officeName && (
                    <span>অফিস: {selectedCustomer.officeName}</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowAddBillModal(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800 active:scale-[0.99] transition"
              >
                <Plus className="h-4 w-4" />
                <span>নতুন মাসের বিল</span>
              </button>
              <button
                type="button"
                onClick={() => setEditingCustomer({ ...selectedCustomer })}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Edit3 className="h-4 w-4" />
                <span>এডিট</span>
              </button>
              <button
                type="button"
                onClick={() => handleArchive(selectedCustomer)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-red-200 text-red-600 hover:bg-red-50 transition dark:border-red-900/60 dark:text-red-400"
                title="আর্কাইভ করুন"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-xs font-medium dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">
              মোট বিল: <strong className="text-slate-900 dark:text-white tabular-nums">{toBanglaDigits(myBills.length)}টি</strong>
            </span>
            <span
              className={`inline-flex items-center gap-1 font-semibold ${
                unpaidCount > 0
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {unpaidCount > 0 ? (
                <>
                  <Clock className="h-3.5 w-3.5" />
                  অফিসে বাকি: {toBanglaDigits(unpaidCount)}টি
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  সব বিল অফিসে পরিশোধিত
                </>
              )}
            </span>
            <button
              type="button"
              onClick={() => setShowAddMeter((v) => !v)}
              className="ml-auto inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
            >
              <Zap className="h-3.5 w-3.5" />
              <span>
                {showAddMeter ? 'মিটার ফর্ম বন্ধ করুন' : `+ আরেকটি মিটার (${toBanglaDigits(myAccounts.length)}টি)`}
              </span>
            </button>
          </div>

          {showAddMeter && (
            <form
              onSubmit={handleAddMeterSubmit}
              className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50 grid grid-cols-1 gap-3 sm:grid-cols-3"
            >
              <input
                type="text"
                placeholder="বিবরণ (যেমন: দোকান / পাম্প)"
                value={meterForm.label}
                onChange={(e) => setMeterForm((prev) => ({ ...prev, label: e.target.value }))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="text"
                placeholder="SMS অ্যাকাউন্ট নম্বর *"
                value={meterForm.smsAccountNumber}
                onChange={(e) =>
                  setMeterForm((prev) => ({ ...prev, smsAccountNumber: e.target.value }))
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="text"
                placeholder="মিটার নম্বর"
                value={meterForm.meterNumber}
                onChange={(e) =>
                  setMeterForm((prev) => ({ ...prev, meterNumber: e.target.value }))
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="submit"
                className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                <Zap className="h-4 w-4" />
                <span>নতুন মিটার সংরক্ষণ করুন</span>
              </button>
            </form>
          )}
        </div>

        {/* Clean Monthly Bill History */}
        <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              মাসিক বিলের হিসাব
            </h3>
            <button
              type="button"
              onClick={() => setShowAddBillModal(true)}
              className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
            >
              + নতুন বিল যোগ
            </button>
          </div>

          {myBills.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-slate-500">এখনো কোনো বিল যুক্ত করা হয়নি।</p>
              <button
                type="button"
                onClick={() => setShowAddBillModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                <Plus className="h-4 w-4" />
                <span>প্রথম বিল যোগ করুন</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {myBills.map((bill) => {
                const account = accMap.get(bill.powerAccountId);
                const isPaid = bill.officeStatus === 'paid';
                const due = !isPaid ? getDueCountdownInfo(bill.dueDate) : null;
                const isOverdue = Boolean(due && (due.tone === 'overdue' || due.tone === 'today'));
                const isUrgent = Boolean(due && due.days <= 2);

                const waText = isUrgent
                  ? formatDueReminderText({ customer: selectedCustomer, bill, account, settings })
                  : formatBillReceiptText({ customer: selectedCustomer, bill, account, settings });
                const waUrl = buildWhatsAppUrl(selectedCustomer.mobile, waText);

                return (
                  <div
                    key={bill.id}
                    className={`flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between transition ${
                      isOverdue
                        ? 'bg-rose-50/30 dark:bg-rose-950/10'
                        : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {formatMonthYearBN(bill.monthYear)}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-bold ${
                            isPaid
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {isPaid ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              অফিসে পরিশোধিত
                            </>
                          ) : (
                            <>
                              <Clock className="h-3.5 w-3.5" />
                              অফিসে বাকি
                            </>
                          )}
                        </span>
                        {due && isUrgent && (
                          <>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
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
                          </>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>মূল বিল: {formatBDT(bill.billAmount)}</span>
                        {bill.lateFee > 0 && (
                          <>
                            <span aria-hidden="true">+</span>
                            <span>বিলম্ব: {formatBDT(bill.lateFee)}</span>
                          </>
                        )}
                        {bill.serviceCharge > 0 && (
                          <>
                            <span aria-hidden="true">+</span>
                            <span>চার্জ: {formatBDT(bill.serviceCharge)}</span>
                          </>
                        )}
                        {isPaid && bill.officePaidDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>জমা: {formatDateBN(bill.officePaidDate)}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span className="mr-1 text-base font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatBDT(bill.totalPayable)}
                      </span>

                      <button
                        type="button"
                        onClick={() => setPayingBill(bill)}
                        className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                          isPaid
                            ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'bg-emerald-700 text-white hover:bg-emerald-800'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{isPaid ? 'পরিশোধ তথ্য' : 'পরিশোধ মার্ক'}</span>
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
                        className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition whitespace-nowrap ${
                          isUrgent
                            ? 'bg-rose-600 hover:bg-rose-700'
                            : 'bg-emerald-600 hover:bg-emerald-700'
                        }`}
                        title={isUrgent ? '১ ক্লিকে WhatsApp-এ রিমাইন্ডার পাঠান' : '১ ক্লিকে WhatsApp-এ রসিদ পাঠান'}
                      >
                        {isUrgent ? (
                          <BellRing className="h-3.5 w-3.5" />
                        ) : (
                          <MessageCircle className="h-3.5 w-3.5" />
                        )}
                        <span>{isUrgent ? 'রিমাইন্ডার' : 'WhatsApp'}</span>
                      </a>

                      <button
                        type="button"
                        onClick={() => handleCopyBill(bill, selectedCustomer)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        title="মেসেজ কপি করুন"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setReceiptBill(bill)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        title="রসিদ দেখুন/প্রিন্ট"
                      >
                        <Receipt className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Edit Customer Modal */}
        {editingCustomer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
            <form
              onSubmit={handleSaveEdit}
              className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 space-y-4 my-auto"
            >
              <h3 className="text-lg font-bold">গ্রাহকের তথ্য এডিট</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  গ্রাহকের নাম *
                  <input
                    required
                    value={editingCustomer.name}
                    onChange={(e) =>
                      setEditingCustomer((prev) => (prev ? { ...prev, name: e.target.value } : null))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  মোবাইল নম্বর (WhatsApp)
                  <input
                    value={editingCustomer.mobile}
                    onChange={(e) =>
                      setEditingCustomer((prev) =>
                        prev ? { ...prev, mobile: e.target.value } : null
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  SMS অ্যাকাউন্ট নম্বর
                  <input
                    value={editingCustomer.smsAccountNumber}
                    onChange={(e) =>
                      setEditingCustomer((prev) =>
                        prev ? { ...prev, smsAccountNumber: e.target.value } : null
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  মিটার নম্বর
                  <input
                    value={editingCustomer.meterNumber}
                    onChange={(e) =>
                      setEditingCustomer((prev) =>
                        prev ? { ...prev, meterNumber: e.target.value } : null
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
                <label className="block sm:col-span-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  গ্রাম / ঠিকানা
                  <input
                    value={editingCustomer.village}
                    onChange={(e) =>
                      setEditingCustomer((prev) =>
                        prev ? { ...prev, village: e.target.value } : null
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingCustomer(null)}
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

        {/* Quick Add / Edit / Paid / Receipt Modals */}
        {showAddBillModal && (
          <QuickAddBillModal
            customer={selectedCustomer}
            accounts={myAccounts}
            onClose={() => setShowAddBillModal(false)}
            onSaved={(newBill) => setReceiptBill(newBill)}
          />
        )}
        {editingBill && (
          <BillEditModal
            bill={editingBill}
            customer={selectedCustomer}
            onClose={() => setEditingBill(null)}
          />
        )}
        {payingBill && (
          <OfficePaidModal
            bill={payingBill}
            customer={selectedCustomer}
            onClose={() => setPayingBill(null)}
          />
        )}
        {receiptBill && (
          <BillReceiptModal
            bill={receiptBill}
            customer={selectedCustomer}
            account={accMap.get(receiptBill.powerAccountId)}
            onClose={() => setReceiptBill(null)}
          />
        )}
      </div>
    );
  }

  /* ----------------------------- Customer List ---------------------------- */
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="নাম, মোবাইল, SMS বা মিটার নম্বর..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3 text-sm focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
          />
        </div>

        <button
          type="button"
          onClick={() => setActivePage('new-customer')}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 whitespace-nowrap"
        >
          <UserPlus className="h-4 w-4" />
          <span>নতুন গ্রাহক যোগ</span>
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-5 py-12 text-center space-y-3">
            <Users className="mx-auto h-9 w-9 text-slate-300 dark:text-slate-600" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {activeCustomers.length === 0
                ? 'এখনো কোনো গ্রাহক যুক্ত হয়নি।'
                : 'এই নামে বা নম্বরে কোনো গ্রাহক পাওয়া যায়নি।'}
            </p>
            {activeCustomers.length === 0 && (
              <button
                type="button"
                onClick={() => setActivePage('new-customer')}
                className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 transition"
              >
                প্রথম গ্রাহক যোগ করুন
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((c) => {
              const myBills = bills
                .filter((b) => b.customerId === c.id && b.officeStatus !== 'cancelled_or_revision')
                .sort((a, b) => b.monthYear.localeCompare(a.monthYear));
              const lastBill = myBills[0];
              const unpaidCount = myBills.filter((b) => b.officeStatus === 'unpaid').length;
              const initial = (c.name || 'গ').trim().charAt(0);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedCustomerId(c.id)}
                  className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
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
                        {c.mobile ? `মোবাইল: ${toBanglaDigits(c.mobile)}` : ''}
                        {c.mobile && c.smsAccountNumber ? ' · ' : ''}
                        {c.smsAccountNumber ? `SMS: ${toBanglaDigits(c.smsAccountNumber)}` : ''}
                        {c.village ? ` · ${c.village}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    {lastBill ? (
                      <>
                        <div className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                          {formatBDT(lastBill.totalPayable)}
                        </div>
                        <div
                          className={`inline-flex items-center justify-end gap-1 text-[11px] font-semibold ${
                            unpaidCount > 0
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {unpaidCount > 0 ? (
                            <>
                              <Clock className="h-3 w-3" />
                              {toBanglaDigits(unpaidCount)}টি বাকি
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="h-3 w-3" />
                              পরিশোধিত
                            </>
                          )}
                        </div>
                      </>
                    ) : (
                      <span className="text-xs text-emerald-700 font-semibold dark:text-emerald-400">
                        প্রোফাইল খুলুন
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
