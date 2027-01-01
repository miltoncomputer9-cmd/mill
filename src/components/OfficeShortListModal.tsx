import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Copy,
  X,
  AlertTriangle,
  Check,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Bill, Customer, PowerAccount } from '../types';
import {
  formatBDT,
  formatMonthYearBN,
  getDhakaTodayISO,
  toBanglaDigits,
  toEnglishDigits,
} from '../utils/format';
import {
  copyTextToClipboard,
  formatOfficeSubmissionListText,
  getDueCountdownInfo,
} from '../utils/whatsapp';

interface OfficeShortListModalProps {
  bills: Bill[];
  customers: Customer[];
  powerAccounts: PowerAccount[];
  onClose: () => void;
}

export const OfficeShortListModal: React.FC<OfficeShortListModalProps> = ({
  bills,
  customers,
  powerAccounts,
  onClose,
}) => {
  const { settings, updateBill, showToast } = useApp();
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedSmsId, setCopiedSmsId] = useState<string | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const custMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const accMap = useMemo(() => new Map(powerAccounts.map((a) => [a.id, a])), [powerAccounts]);

  const unpaidRows = useMemo(() => {
    return bills
      .filter((b) => b.officeStatus === 'unpaid')
      .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'))
      .map((bill) => {
        const customer = custMap.get(bill.customerId);
        const account = accMap.get(bill.powerAccountId);
        const smsAccount = account?.smsAccountNumber || customer?.smsAccountNumber || '';
        const officeAmount = bill.billAmount + (bill.lateFee || 0);
        return { bill, customer, smsAccount, officeAmount };
      });
  }, [bills, custMap, accMap]);

  const totalOfficeAmount = unpaidRows.reduce((sum, r) => sum + r.officeAmount, 0);
  const selectedRows = unpaidRows.filter((r) => checkedIds.includes(r.bill.id));
  const selectedTotal = selectedRows.reduce((sum, r) => sum + r.officeAmount, 0);

  const toggleRow = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCopyList = async () => {
    const targetRows = selectedRows.length > 0 ? selectedRows : unpaidRows;
    const text = formatOfficeSubmissionListText(
      targetRows.map((r) => ({
        customerName: r.customer?.name || 'গ্রাহক',
        smsAccount: r.smsAccount,
        monthYear: r.bill.monthYear,
        officeAmount: r.officeAmount,
        dueDate: r.bill.dueDate,
      })),
      settings.shopName
    );
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedAll(true);
      showToast(
        selectedRows.length > 0
          ? `বাছাইকৃত ${toBanglaDigits(selectedRows.length)}টি বিলের লিস্ট কপি হয়েছে!`
          : 'অফিসে জমার পুরো শর্ট লিস্ট কপি হয়েছে!'
      );
      window.setTimeout(() => setCopiedAll(false), 2200);
    } else {
      showToast('কপি করা যায়নি।', 'error');
    }
  };

  const handleCopySms = async (billId: string, sms: string) => {
    if (!sms) {
      showToast('এই বিলের SMS নম্বর নেই।', 'error');
      return;
    }
    const clean = toEnglishDigits(sms);
    const ok = await copyTextToClipboard(clean);
    if (ok) {
      setCopiedSmsId(billId);
      showToast(`SMS নম্বর কপি হয়েছে: ${clean}`);
      window.setTimeout(() => setCopiedSmsId(null), 1800);
    }
  };

  const handleQuickMarkPaid = async (bill: Bill, officeAmount: number) => {
    setMarkingId(bill.id);
    try {
      await updateBill(bill.id, {
        officeStatus: 'paid',
        officePaidAmount: officeAmount,
        officePaidDate: getDhakaTodayISO(),
        officePaymentMethod: bill.officePaymentMethod || 'বিকাশ',
      });
      setCheckedIds((prev) => prev.filter((id) => id !== bill.id));
    } finally {
      setMarkingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-400">
              <ClipboardList className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                অফিসে জমা দেওয়ার শর্ট লিস্ট
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                মোট বাকি: {toBanglaDigits(unpaidRows.length)}টি বিল · মোট মূল বিল{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {formatBDT(totalOfficeAmount)}
                </strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            aria-label="বন্ধ করুন"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Summary & Copy Bar */}
        {unpaidRows.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-3 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
              {selectedRows.length > 0 ? (
                <>
                  বাছাইকৃত: <strong>{toBanglaDigits(selectedRows.length)}টি</strong> · মোট{' '}
                  <strong className="text-emerald-700 dark:text-emerald-400">
                    {formatBDT(selectedTotal)}
                  </strong>
                </>
              ) : (
                'টিক দিয়ে বেছে নিতে পারেন অথবা পুরো লিস্ট এক ক্লিকে কপি করুন।'
              )}
            </div>
            <button
              type="button"
              onClick={handleCopyList}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition whitespace-nowrap"
            >
              {copiedAll ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>কপি হয়েছে!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>
                    {selectedRows.length > 0 ? 'বাছাইকৃত লিস্ট কপি' : 'পুরো লিস্ট কপি করুন'}
                  </span>
                </>
              )}
            </button>
          </div>
        )}

        {/* List Body */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {unpaidRows.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600/80" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                অফিসে জমা দেওয়ার মতো কোনো বাকি বিল নেই!
              </p>
            </div>
          ) : (
            unpaidRows.map(({ bill, customer, smsAccount, officeAmount }) => {
              const checked = checkedIds.includes(bill.id);
              const due = getDueCountdownInfo(bill.dueDate);
              const isUrgent = due && (due.tone === 'overdue' || due.tone === 'today' || due.tone === 'soon');
              return (
                <div
                  key={bill.id}
                  className={`flex flex-col gap-2.5 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between transition ${
                    checked ? 'bg-emerald-50/50 dark:bg-emerald-950/20' : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleRow(bill.id)}
                      className="mt-1 h-4 w-4 shrink-0 rounded accent-emerald-700 cursor-pointer"
                      aria-label={`${customer?.name || 'গ্রাহক'} নির্বাচন করুন`}
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                        {customer?.name || 'গ্রাহক'}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>{formatMonthYearBN(bill.monthYear)}</span>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => handleCopySms(bill.id, smsAccount)}
                          className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                          title="শুধু SMS নম্বর কপি করুন"
                        >
                          <span>SMS: {toEnglishDigits(smsAccount) || '—'}</span>
                          {copiedSmsId === bill.id ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                        {isUrgent && due && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                due.tone === 'overdue' || due.tone === 'today'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              <AlertTriangle className="h-3 w-3" />
                              {due.label}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 pl-7 sm:pl-0 shrink-0">
                    <div className="text-left sm:text-right">
                      <div className="text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatBDT(officeAmount)}
                      </div>
                      <div className="text-[11px] text-slate-400">মূল + বিলম্ব</div>
                    </div>
                    <button
                      type="button"
                      disabled={markingId === bill.id}
                      onClick={() => handleQuickMarkPaid(bill, officeAmount)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600/30 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-700 hover:text-white disabled:opacity-50 transition whitespace-nowrap dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-700 dark:hover:text-white"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{markingId === bill.id ? 'হচ্ছে...' : 'জমা শেষ'}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-slate-200 px-5 py-3 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            বন্ধ করুন
          </button>
        </div>
      </div>
    </div>
  );
};
