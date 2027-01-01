import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  MessageCircle,
  Printer,
  RotateCcw,
  Save,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Bill, Customer, PAYMENT_METHODS, PaymentMethod, PowerAccount } from '../types';
import {
  formatBDT,
  formatDateBN,
  formatMonthYearBN,
  getDhakaMonthYear,
  getDhakaTodayISO,
  parseNumericInput,
  toBanglaDigits,
} from '../utils/format';
import {
  buildWhatsAppUrl,
  copyTextToClipboard,
  formatBillReceiptText,
} from '../utils/whatsapp';
import { AmountInput } from './AmountInput';

/* -------------------------------------------------------------------------- */
/*                               1. Edit Bill                                 */
/* -------------------------------------------------------------------------- */

interface BillEditModalProps {
  bill: Bill;
  customer?: Customer | null;
  onClose: () => void;
  overrideValues?: {
    billAmount?: string;
    lateFee?: string;
    dueDate?: string;
    comment?: string;
    noticeText?: string;
  };
  onSaved?: (updatedBill: Bill) => void;
}

export const BillEditModal: React.FC<BillEditModalProps> = ({
  bill,
  customer,
  onClose,
  overrideValues,
  onSaved,
}) => {
  const { updateBill, showToast } = useApp();
  const [monthYear, setMonthYear] = useState(bill.monthYear);
  const [billAmount, setBillAmount] = useState(
    overrideValues?.billAmount ?? String(bill.billAmount)
  );
  const [lateFee, setLateFee] = useState(
    overrideValues?.lateFee ?? String(bill.lateFee || 0)
  );
  const [serviceCharge, setServiceCharge] = useState(String(bill.serviceCharge || 0));
  const [dueDate, setDueDate] = useState(overrideValues?.dueDate ?? (bill.dueDate || ''));
  const [comment, setComment] = useState(overrideValues?.comment ?? (bill.comment || ''));
  const [saving, setSaving] = useState(false);

  const totalPreview =
    Math.max(0, parseNumericInput(billAmount)) +
    Math.max(0, parseNumericInput(lateFee)) +
    Math.max(0, parseNumericInput(serviceCharge));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.max(0, parseNumericInput(billAmount));
    if (amt <= 0) {
      showToast('সঠিক বিলের পরিমাণ লিখুন।', 'error');
      return;
    }
    const cleanLate = Math.max(0, parseNumericInput(lateFee));
    const cleanCharge = Math.max(0, parseNumericInput(serviceCharge));
    const patch: Partial<Bill> = {
      monthYear: monthYear || bill.monthYear,
      billAmount: amt,
      lateFee: cleanLate,
      serviceCharge: cleanCharge,
      dueDate,
      comment: comment.trim(),
      isRevision: true,
    };
    setSaving(true);
    try {
      await updateBill(bill.id, patch);
      if (onSaved) {
        onSaved({
          ...bill,
          ...patch,
          totalPayable: amt + cleanLate + cleanCharge,
        });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 space-y-4 my-auto"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">বিল এডিট করুন</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {customer?.name || 'গ্রাহক'} · {formatMonthYearBN(bill.monthYear)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            aria-label="বন্ধ করুন"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {overrideValues?.noticeText && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            {overrideValues.noticeText}
          </div>
        )}

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              বিলের মাস
              <input
                type="month"
                value={monthYear}
                onChange={(e) => setMonthYear(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              শেষ তারিখ
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
          </div>

          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span className="mb-1 block">মূল বিদ্যুৎ বিল (টাকা) *</span>
            <AmountInput
              value={billAmount}
              onChange={setBillAmount}
              step={50}
              min={0}
              quickAdds={[50, 100, 500]}
              ariaLabel="মূল বিদ্যুৎ বিল"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span className="mb-1 block">বিলম্ব মাশুল</span>
              <AmountInput
                compact
                value={lateFee}
                onChange={setLateFee}
                step={10}
                min={0}
                ariaLabel="বিলম্ব মাশুল"
              />
            </div>
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span className="mb-1 block">সার্ভিস চার্জ</span>
              <AmountInput
                compact
                value={serviceCharge}
                onChange={setServiceCharge}
                step={5}
                min={0}
                quickPresets={[10, 15, 20, 30]}
                ariaLabel="সার্ভিস চার্জ"
              />
            </div>
          </div>

          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            মন্তব্য (ঐচ্ছিক)
            <input
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="কোনো নোট থাকলে লিখুন"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </label>
        </div>

        <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-2.5 dark:bg-slate-800/70">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">মোট টাকা</span>
          <span className="text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatBDT(totalPreview)}
          </span>
        </div>

        <div className="flex justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            বাতিল
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'সেভ হচ্ছে...' : 'সংরক্ষণ করুন'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                          2. Office Paid Status                             */
/* -------------------------------------------------------------------------- */

interface OfficePaidModalProps {
  bill: Bill;
  customer?: Customer | null;
  onClose: () => void;
}

export const OfficePaidModal: React.FC<OfficePaidModalProps> = ({ bill, customer, onClose }) => {
  const { updateBill } = useApp();
  const defaultOfficeAmount = bill.billAmount + (bill.lateFee || 0);
  const [paidDate, setPaidDate] = useState(bill.officePaidDate || getDhakaTodayISO());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    bill.officePaymentMethod || 'বিকাশ'
  );
  const [transactionId, setTransactionId] = useState(bill.officeTransactionId || '');
  const [saving, setSaving] = useState(false);

  const isAlreadyPaid = bill.officeStatus === 'paid';

  const handleMarkPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateBill(bill.id, {
        officeStatus: 'paid',
        officePaidAmount: defaultOfficeAmount,
        officePaidDate: paidDate || getDhakaTodayISO(),
        officePaymentMethod: paymentMethod,
        officeTransactionId: transactionId.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleMarkUnpaid = async () => {
    setSaving(true);
    try {
      await updateBill(bill.id, {
        officeStatus: 'unpaid',
        officePaidAmount: 0,
        officePaidDate: '',
        officeTransactionId: '',
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
      <form
        onSubmit={handleMarkPaid}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 space-y-4 my-auto"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {isAlreadyPaid ? 'অফিস পরিশোধের তথ্য' : 'অফিসে পরিশোধিত চিহ্নিত করুন'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {customer?.name || 'গ্রাহক'} · {formatMonthYearBN(bill.monthYear)} · মূল বিল{' '}
              {formatBDT(defaultOfficeAmount)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="বন্ধ করুন"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              পরিশোধের তারিখ
              <input
                type="date"
                value={paidDate}
                onChange={(e) => setPaidDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              মাধ্যম
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            TrxID / রশিদ নম্বর (ঐচ্ছিক)
            <input
              value={transactionId}
              onChange={(e) => setTransactionId(e.target.value)}
              placeholder="যদি থাকে (যেমন: BL25X...)"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </label>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{isAlreadyPaid ? 'তথ্য আপডেট করুন' : 'হ্যাঁ, অফিসে পরিশোধ করেছি'}</span>
          </button>

          {isAlreadyPaid && (
            <button
              type="button"
              disabled={saving}
              onClick={handleMarkUnpaid}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 py-2.5 text-sm font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
            >
              <RotateCcw className="h-4 w-4" />
              <span>অপরিশোধিত (বাকি) হিসেবে ফিরিয়ে নিন</span>
            </button>
          )}
        </div>
      </form>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                         3. Receipt + WhatsApp Modal                        */
/* -------------------------------------------------------------------------- */

interface BillReceiptModalProps {
  bill: Bill;
  customer?: Customer | null;
  account?: PowerAccount | null;
  onClose: () => void;
}

export const BillReceiptModal: React.FC<BillReceiptModalProps> = ({
  bill,
  customer,
  account,
  onClose,
}) => {
  const { settings, showToast } = useApp();
  const [copied, setCopied] = useState(false);

  const receiptText = useMemo(
    () => formatBillReceiptText({ customer, bill, account, settings }),
    [customer, bill, account, settings]
  );
  const waUrl = useMemo(
    () => buildWhatsAppUrl(customer?.mobile, receiptText),
    [customer?.mobile, receiptText]
  );

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2500);
    return () => window.clearTimeout(t);
  }, [copied]);

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(receiptText);
    if (ok) {
      setCopied(true);
      showToast('রসিদের মেসেজ কপি হয়েছে! এখন WhatsApp-এ পেস্ট করে পাঠাতে পারবেন।');
    } else {
      showToast('কপি করা যায়নি, দয়া করে টেক্সটটি সিলেক্ট করে কপি করুন।', 'error');
    }
  };

  const smsNo = account?.smsAccountNumber || customer?.smsAccountNumber || '';
  const meterNo = account?.meterNumber || customer?.meterNumber || '';
  const totalAmount = bill.billAmount + (bill.lateFee || 0) + (bill.serviceCharge || 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900 overflow-hidden my-auto">
        {/* Header (no-print) */}
        <div className="no-print flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            রসিদ ও WhatsApp শেয়ার
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="বন্ধ করুন"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Printable clean receipt card */}
        <div className="p-5 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50 space-y-2.5 text-sm">
            <div className="text-center border-b border-dashed border-slate-300 pb-2.5 dark:border-slate-600">
              <div className="inline-flex items-center gap-1.5 text-base font-bold text-emerald-800 dark:text-emerald-400">
                <Zap className="h-4 w-4" />
                <span>{settings.shopName || 'পল্লী বাজার বিল সেবা'}</span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                পল্লী বিদ্যুৎ বিল রসিদ
              </div>
            </div>

            <div className="space-y-1 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">গ্রাহক</span>
                <span className="font-semibold text-right">{customer?.name || '—'}</span>
              </div>
              {customer?.mobile && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">মোবাইল</span>
                  <span className="tabular-nums font-medium">{toBanglaDigits(customer.mobile)}</span>
                </div>
              )}
              {smsNo && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">SMS নম্বর</span>
                  <span className="tabular-nums font-medium">{toBanglaDigits(smsNo)}</span>
                </div>
              )}
              {meterNo && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">মিটার নম্বর</span>
                  <span className="tabular-nums font-medium">{toBanglaDigits(meterNo)}</span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">বিলের মাস</span>
                <span className="font-semibold">{formatMonthYearBN(bill.monthYear)}</span>
              </div>
              {bill.dueDate && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">শেষ তারিখ</span>
                  <span className="tabular-nums">{formatDateBN(bill.dueDate)}</span>
                </div>
              )}
            </div>

            <div className="border-t border-dashed border-slate-300 pt-2 space-y-1 text-xs dark:border-slate-600">
              <div className="flex justify-between">
                <span className="text-slate-500">মূল বিল</span>
                <span className="tabular-nums">{formatBDT(bill.billAmount)}</span>
              </div>
              {bill.lateFee > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-500">বিলম্ব মাশুল</span>
                  <span className="tabular-nums">{formatBDT(bill.lateFee)}</span>
                </div>
              )}
              {bill.serviceCharge > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-500">সার্ভিস চার্জ</span>
                  <span className="tabular-nums">{formatBDT(bill.serviceCharge)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold dark:border-slate-700">
                <span>মোট টাকা</span>
                <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatBDT(totalAmount)}
                </span>
              </div>
            </div>

            <div className="border-t border-dashed border-slate-300 pt-2 text-center dark:border-slate-600">
              {bill.officeStatus === 'paid' ? (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  অফিসে পরিশোধিত
                  {bill.officePaidDate ? ` (${formatDateBN(bill.officePaidDate)})` : ''}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-400">
                  <Clock className="h-3.5 w-3.5" />
                  অফিসে এখনো পরিশোধ বাকি
                </span>
              )}
              {bill.officeTransactionId && (
                <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  TrxID: {bill.officeTransactionId}
                </div>
              )}
            </div>
          </div>

          {/* Primary Actions (no-print) */}
          <div className="no-print space-y-2.5">
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white hover:bg-emerald-700 transition"
            >
              <MessageCircle className="h-5 w-5" />
              <span>১ ক্লিকে WhatsApp-এ পাঠান</span>
            </a>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {copied ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span>কপি হয়েছে!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    <span>মেসেজ কপি</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <Printer className="h-4 w-4" />
                <span>প্রিন্ট করুন</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                       4. Quick Add Bill For Customer                       */
/* -------------------------------------------------------------------------- */

interface QuickAddBillModalProps {
  customer: Customer;
  accounts: PowerAccount[];
  onClose: () => void;
  onSaved?: (bill: Bill, account: PowerAccount) => void;
  initialValues?: {
    accountId?: string;
    monthYear?: string;
    dueDate?: string;
    billAmount?: string;
    lateFee?: string;
    serviceCharge?: string;
    billNumber?: string;
    unitsUsed?: number | null;
    comment?: string;
    billImageDataUrl?: string;
    billImageFileName?: string;
    noticeText?: string;
  };
}

export const QuickAddBillModal: React.FC<QuickAddBillModalProps> = ({
  customer,
  accounts,
  onClose,
  onSaved,
  initialValues,
}) => {
  const { settings, addBill, addPowerAccount, showToast } = useApp();
  const defaultMonth = initialValues?.monthYear || getDhakaMonthYear();
  const [accountId, setAccountId] = useState(
    initialValues?.accountId || accounts[0]?.id || ''
  );
  const [monthYear, setMonthYear] = useState(defaultMonth);
  const [dueDate, setDueDate] = useState(initialValues?.dueDate || `${defaultMonth}-25`);
  const [billAmount, setBillAmount] = useState(initialValues?.billAmount || '');
  const [lateFee, setLateFee] = useState(initialValues?.lateFee ?? '0');
  const [serviceCharge, setServiceCharge] = useState(
    initialValues?.serviceCharge ?? String(settings.defaultServiceCharge ?? 20)
  );
  const [comment, setComment] = useState(initialValues?.comment || '');
  const [saving, setSaving] = useState(false);

  const totalPreview =
    Math.max(0, parseNumericInput(billAmount)) +
    Math.max(0, parseNumericInput(lateFee)) +
    Math.max(0, parseNumericInput(serviceCharge));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.max(0, parseNumericInput(billAmount));
    if (amt <= 0) {
      showToast('সঠিক মূল বিলের পরিমাণ লিখুন।', 'error');
      return;
    }

    setSaving(true);
    try {
      let targetAcc = accounts.find((a) => a.id === accountId) || accounts[0];
      if (!targetAcc) {
        targetAcc = await addPowerAccount({
          customerId: customer.id,
          smsAccountNumber: customer.smsAccountNumber,
          meterNumber: customer.meterNumber,
          consumerNumber: customer.consumerNumber,
          officeName: customer.officeName || settings.defaultOfficeName,
          label: 'মূল মিটার',
        });
      }

      const res = await addBill({
        customerId: customer.id,
        powerAccountId: targetAcc.id,
        monthYear,
        billNumber: initialValues?.billNumber,
        billAmount: amt,
        lateFee: Math.max(0, parseNumericInput(lateFee)),
        serviceCharge: Math.max(0, parseNumericInput(serviceCharge)),
        unitsUsed: initialValues?.unitsUsed ?? null,
        dueDate: dueDate || `${monthYear}-25`,
        comment: comment.trim(),
        billImageDataUrl: initialValues?.billImageDataUrl,
        billImageFileName: initialValues?.billImageFileName,
      });

      if (res.error) {
        showToast(res.error, 'error');
        return;
      }
      if (onSaved && res.bill) onSaved(res.bill, targetAcc);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900 space-y-4 my-auto"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">নতুন মাসের বিল যোগ</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {customer.name} · {toBanglaDigits(customer.mobile || customer.smsAccountNumber)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="বন্ধ করুন"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {initialValues?.noticeText && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
            {initialValues.noticeText}
          </div>
        )}

        <div className="space-y-3">
          {accounts.length > 1 && (
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              মিটার নির্বাচন
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label || 'মিটার'} — SMS: {toBanglaDigits(a.smsAccountNumber)}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              বিলের মাস *
              <input
                type="month"
                value={monthYear}
                onChange={(e) => {
                  setMonthYear(e.target.value);
                  if (e.target.value) setDueDate(`${e.target.value}-25`);
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              শেষ তারিখ
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
          </div>

          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span className="mb-1 block">মূল বিদ্যুৎ বিল (টাকা) *</span>
            <AmountInput
              value={billAmount}
              onChange={setBillAmount}
              step={50}
              min={0}
              quickAdds={[50, 100, 500]}
              placeholder="যেমন: 450"
              ariaLabel="মূল বিদ্যুৎ বিল"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span className="mb-1 block">বিলম্ব মাশুল</span>
              <AmountInput
                compact
                value={lateFee}
                onChange={setLateFee}
                step={10}
                min={0}
                ariaLabel="বিলম্ব মাশুল"
              />
            </div>
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span className="mb-1 block">সার্ভিস চার্জ</span>
              <AmountInput
                compact
                value={serviceCharge}
                onChange={setServiceCharge}
                step={5}
                min={0}
                quickPresets={[10, 15, 20, 30]}
                ariaLabel="সার্ভিস চার্জ"
              />
            </div>
          </div>

          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            মন্তব্য (ঐচ্ছিক)
            <input
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="কোনো নোট থাকলে লিখুন"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </label>
        </div>

        <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-2.5 dark:bg-slate-800/70">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">মোট টাকা</span>
          <span className="text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatBDT(totalPreview)}
          </span>
        </div>

        <div className="flex justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            বাতিল
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'সেভ হচ্ছে...' : 'বিল সেভ করুন'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
