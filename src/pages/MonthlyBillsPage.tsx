import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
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
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Bill } from '../types';
import { AmountInput } from '../components/AmountInput';
import {
  formatBDT,
  formatDateBN,
  formatMonthYearBN,
  getDhakaMonthYear,
  matchesSearch,
  parseNumericInput,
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

export const MonthlyBillsPage: React.FC = () => {
  const {
    customers,
    powerAccounts,
    bills,
    settings,
    addBill,
    deleteOrCancelBill,
    setActivePage,
    setSelectedCustomerId,
    showToast,
    confirm,
  } = useApp();

  const [query, setQuery] = useState('');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unpaid' | 'paid'>('all');

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [payingBill, setPayingBill] = useState<Bill | null>(null);
  const [receiptBill, setReceiptBill] = useState<Bill | null>(null);
  const [showShortList, setShowShortList] = useState(false);

  const [manualForm, setManualForm] = useState({
    customerId: '',
    powerAccountId: '',
    monthYear: getDhakaMonthYear(),
    billAmount: '',
    lateFee: '0',
    serviceCharge: String(settings.defaultServiceCharge ?? 20),
    dueDate: `${getDhakaMonthYear()}-25`,
    comment: '',
  });

  const custMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const accMap = useMemo(() => new Map(powerAccounts.map((a) => [a.id, a])), [powerAccounts]);

  const monthOptions = useMemo(() => {
    const set = new Set([getDhakaMonthYear(), ...bills.map((b) => b.monthYear).filter(Boolean)]);
    return Array.from(set).sort().reverse();
  }, [bills]);

  const filteredBills = useMemo(() => {
    return bills
      .filter((b) => b.officeStatus !== 'cancelled_or_revision')
      .filter((b) => {
        if (monthFilter !== 'all' && b.monthYear !== monthFilter) return false;
        if (statusFilter !== 'all' && b.officeStatus !== statusFilter) return false;
        const c = custMap.get(b.customerId);
        const a = accMap.get(b.powerAccountId);
        return matchesSearch(
          [
            b.billCode,
            b.billNumber,
            b.monthYear,
            c?.name,
            c?.mobile,
            a?.smsAccountNumber || c?.smsAccountNumber,
            a?.meterNumber || c?.meterNumber,
          ],
          query
        );
      })
      .sort((a, b) => b.monthYear.localeCompare(a.monthYear) || b.createdAt.localeCompare(a.createdAt));
  }, [bills, monthFilter, statusFilter, query, custMap, accMap]);

  const selectedCustAccounts = useMemo(
    () => powerAccounts.filter((p) => p.customerId === manualForm.customerId),
    [powerAccounts, manualForm.customerId]
  );

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualForm.customerId || !manualForm.powerAccountId) {
      showToast('গ্রাহক এবং মিটার নির্বাচন করুন।', 'error');
      return;
    }
    const amt = parseNumericInput(manualForm.billAmount);
    if (amt <= 0) {
      showToast('সঠিক বিলের পরিমাণ লিখুন।', 'error');
      return;
    }
    const res = await addBill({
      customerId: manualForm.customerId,
      powerAccountId: manualForm.powerAccountId,
      monthYear: manualForm.monthYear,
      billAmount: amt,
      lateFee: parseNumericInput(manualForm.lateFee),
      serviceCharge: parseNumericInput(manualForm.serviceCharge),
      dueDate: manualForm.dueDate || `${manualForm.monthYear}-25`,
      comment: manualForm.comment.trim(),
    });
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    setShowAddModal(false);
    setManualForm({
      customerId: '',
      powerAccountId: '',
      monthYear: getDhakaMonthYear(),
      billAmount: '',
      lateFee: '0',
      serviceCharge: String(settings.defaultServiceCharge ?? 20),
      dueDate: `${getDhakaMonthYear()}-25`,
      comment: '',
    });
    if (res.bill) setReceiptBill(res.bill);
  };

  const handleCancelBill = async (b: Bill) => {
    const ok = await confirm({
      title: 'বিলটি মুছবেন?',
      message: `${formatMonthYearBN(b.monthYear)} মাসের এই বিলটি তালিকা থেকে সরানো হবে।`,
      confirmLabel: 'মুছে ফেলুন',
      danger: true,
    });
    if (ok) await deleteOrCancelBill(b.id, 'মালিক কর্তৃক বাতিল');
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

  const totalAmount = filteredBills.reduce((s, b) => s + b.totalPayable, 0);
  const totalServiceCharge = filteredBills.reduce((s, b) => s + (b.serviceCharge || 0), 0);
  const unpaidTotalCount = useMemo(
    () => bills.filter((b) => b.officeStatus === 'unpaid').length,
    [bills]
  );

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800 active:scale-[0.99] transition whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>নতুন বিল যোগ</span>
          </button>
          <button
            type="button"
            onClick={() => setActivePage('scan-bill')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-600/30 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100 transition dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 whitespace-nowrap"
          >
            <ScanLine className="h-4 w-4" />
            <span>বিল স্ক্যান</span>
          </button>
          {unpaidTotalCount > 0 && (
            <button
              type="button"
              onClick={() => setShowShortList(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
            >
              <ClipboardList className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>অফিসে জমার লিস্ট ({toBanglaDigits(unpaidTotalCount)})</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
          <span>
            {toBanglaDigits(filteredBills.length)}টি বিল
            <span aria-hidden="true"> · </span>
            মোট {formatBDT(totalAmount)}
          </span>
          <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400">
            <TrendingUp className="h-3.5 w-3.5" />
            সার্ভিস চার্জ আয়: {formatBDT(totalServiceCharge)}
          </span>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="গ্রাহক, মোবাইল, SMS বা মিটার নম্বর..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3 text-sm transition focus:border-emerald-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
          />
        </div>

        <select
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="all">সব মাস</option>
          {monthOptions.map((m) => (
            <option key={m} value={m}>
              {formatMonthYearBN(m)}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800 shrink-0">
          {([
            { id: 'all', label: 'সব' },
            { id: 'unpaid', label: 'বাকি' },
            { id: 'paid', label: 'পরিশোধিত' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setStatusFilter(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                statusFilter === t.id
                  ? 'bg-white text-emerald-800 shadow-sm dark:bg-slate-900 dark:text-emerald-400'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Bills List */}
      <div className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
        {filteredBills.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Receipt className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              কোনো বিল পাওয়া যায়নি।
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredBills.map((bill) => {
              const customer = custMap.get(bill.customerId);
              const account = accMap.get(bill.powerAccountId);
              const isPaid = bill.officeStatus === 'paid';
              const due = !isPaid ? getDueCountdownInfo(bill.dueDate) : null;
              const isOverdue = Boolean(due && (due.tone === 'overdue' || due.tone === 'today'));
              const isSoon = Boolean(due && due.tone === 'soon');
              const isUrgent = Boolean(due && due.days <= 2);

              const waText = isUrgent
                ? formatDueReminderText({ customer, bill, account, settings })
                : formatBillReceiptText({ customer, bill, account, settings });
              const waUrl = buildWhatsAppUrl(customer?.mobile, waText);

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
                    onClick={() => {
                      if (customer) {
                        setSelectedCustomerId(customer.id);
                        setActivePage('customers');
                      }
                    }}
                    className="text-left min-w-0 space-y-1"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-bold text-slate-900 dark:text-white truncate">
                        {customer?.name || 'গ্রাহক'}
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
                            পরিশোধিত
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
                      <span>{formatMonthYearBN(bill.monthYear)}</span>
                      {(account?.smsAccountNumber || customer?.smsAccountNumber) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            SMS: {toBanglaDigits(account?.smsAccountNumber || customer?.smsAccountNumber)}
                          </span>
                        </>
                      )}
                      {bill.dueDate && !isUrgent && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className={isSoon ? 'font-semibold text-amber-700 dark:text-amber-400' : ''}>
                            শেষ: {formatDateBN(bill.dueDate)}
                          </span>
                        </>
                      )}
                      {bill.serviceCharge > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>চার্জ: {formatBDT(bill.serviceCharge)}</span>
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
                      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                        isPaid
                          ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'bg-emerald-700 text-white hover:bg-emerald-800'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{isPaid ? 'তথ্য' : 'পরিশোধ'}</span>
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
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition ${
                        isUrgent
                          ? 'bg-rose-600 text-white hover:bg-rose-700'
                          : 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                      }`}
                      title={isUrgent ? 'WhatsApp-এ রিমাইন্ডার পাঠান' : 'WhatsApp-এ রসিদ পাঠান'}
                    >
                      {isUrgent ? (
                        <BellRing className="h-3.5 w-3.5" />
                      ) : (
                        <MessageCircle className="h-3.5 w-3.5" />
                      )}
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

                    {!isPaid && (
                      <button
                        type="button"
                        onClick={() => handleCancelBill(bill)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 transition dark:hover:bg-red-950/40"
                        title="মুছে ফেলুন"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Manual Bill Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
          <form
            onSubmit={handleManualSubmit}
            noValidate
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 space-y-4 my-auto"
          >
            <h3 className="text-lg font-bold">নতুন বিল যোগ করুন</h3>
            <div className="space-y-3">
              <label className="block text-xs font-semibold">
                গ্রাহক নির্বাচন *
                <select
                  value={manualForm.customerId}
                  onChange={(e) => {
                    const cid = e.target.value;
                    const firstAcc = powerAccounts.find((p) => p.customerId === cid);
                    setManualForm((prev) => ({
                      ...prev,
                      customerId: cid,
                      powerAccountId: firstAcc?.id || '',
                    }));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="">-- গ্রাহক বেছে নিন --</option>
                  {customers
                    .filter((c) => c.status !== 'archived')
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} · {toBanglaDigits(c.mobile || c.smsAccountNumber)}
                      </option>
                    ))}
                </select>
              </label>

              {selectedCustAccounts.length > 1 && (
                <label className="block text-xs font-semibold">
                  মিটার *
                  <select
                    value={manualForm.powerAccountId}
                    onChange={(e) =>
                      setManualForm((prev) => ({ ...prev, powerAccountId: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    {selectedCustAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label || 'মিটার'} — {toBanglaDigits(a.smsAccountNumber)}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold">
                  বিলের মাস *
                  <input
                    type="month"
                    value={manualForm.monthYear}
                    onChange={(e) => {
                      const val = e.target.value;
                      setManualForm((prev) => ({
                        ...prev,
                        monthYear: val,
                        dueDate: val ? `${val}-25` : prev.dueDate,
                      }));
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
                <label className="block text-xs font-semibold">
                  শেষ তারিখ
                  <input
                    type="date"
                    value={manualForm.dueDate}
                    onChange={(e) =>
                      setManualForm((prev) => ({ ...prev, dueDate: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>
              </div>

              <div className="text-xs font-semibold">
                <span className="mb-1 block">মূল বিদ্যুৎ বিল (টাকা) *</span>
                <AmountInput
                  value={manualForm.billAmount}
                  onChange={(val) => setManualForm((prev) => ({ ...prev, billAmount: val }))}
                  step={50}
                  min={0}
                  quickAdds={[50, 100, 500]}
                  placeholder="0"
                  ariaLabel="মূল বিদ্যুৎ বিল"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="text-xs font-semibold">
                  <span className="mb-1 block">বিলম্ব মাশুল</span>
                  <AmountInput
                    compact
                    value={manualForm.lateFee}
                    onChange={(val) => setManualForm((prev) => ({ ...prev, lateFee: val }))}
                    step={10}
                    min={0}
                    ariaLabel="বিলম্ব মাশুল"
                  />
                </div>
                <div className="text-xs font-semibold">
                  <span className="mb-1 block">সার্ভিস চার্জ</span>
                  <AmountInput
                    compact
                    value={manualForm.serviceCharge}
                    onChange={(val) => setManualForm((prev) => ({ ...prev, serviceCharge: val }))}
                    step={5}
                    min={0}
                    quickPresets={[10, 15, 20, 30]}
                    ariaLabel="সার্ভিস চার্জ"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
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

      {/* Shared Modals */}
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
