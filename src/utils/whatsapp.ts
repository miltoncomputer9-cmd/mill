import { AppSettings, Bill, Customer, PowerAccount } from '../types';
import {
  daysUntilDue,
  formatBDT,
  formatDateBN,
  formatMonthYearBN,
  toBanglaDigits,
  toEnglishDigits,
} from './format';

export function formatWhatsAppPhone(mobile: string | undefined | null): string {
  const digits = toEnglishDigits(mobile || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('8801') && digits.length >= 13) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `88${digits}`;
  if (digits.startsWith('1') && digits.length === 10) return `880${digits}`;
  return digits;
}

export function formatBillReceiptText(params: {
  customer?: Customer | null;
  bill: Bill;
  account?: PowerAccount | null;
  settings: AppSettings;
}): string {
  const { customer, bill, account, settings } = params;
  const shopName = settings.shopName?.trim() || 'পল্লী বাজার বিল সেবা';
  const smsNo = account?.smsAccountNumber || customer?.smsAccountNumber || '';
  const meterNo = account?.meterNumber || customer?.meterNumber || '';
  const totalAmount = bill.billAmount + (bill.lateFee || 0) + (bill.serviceCharge || 0);

  const lines: string[] = [
    `${shopName}`,
    'পল্লী বিদ্যুৎ বিল রসিদ',
    '──────────────────',
  ];

  if (customer?.name) lines.push(`গ্রাহক: ${customer.name}`);
  if (customer?.mobile) lines.push(`মোবাইল: ${toBanglaDigits(customer.mobile)}`);
  if (smsNo) lines.push(`SMS অ্যাকাউন্ট: ${toBanglaDigits(smsNo)}`);
  if (meterNo) lines.push(`মিটার নম্বর: ${toBanglaDigits(meterNo)}`);
  lines.push(`বিলের মাস: ${formatMonthYearBN(bill.monthYear)}`);
  if (bill.dueDate) lines.push(`শেষ তারিখ: ${formatDateBN(bill.dueDate)}`);
  lines.push('──────────────────');
  lines.push(`মূল বিল: ${formatBDT(bill.billAmount)}`);
  if (bill.lateFee > 0) lines.push(`বিলম্ব মাশুল: ${formatBDT(bill.lateFee)}`);
  if (bill.serviceCharge > 0) lines.push(`সার্ভিস চার্জ: ${formatBDT(bill.serviceCharge)}`);
  lines.push(`মোট টাকা: ${formatBDT(totalAmount)}`);

  if (bill.officeStatus === 'paid') {
    let paidLine = 'অফিস পরিশোধ: পরিশোধিত';
    if (bill.officePaidDate) paidLine += ` (${formatDateBN(bill.officePaidDate)})`;
    lines.push(paidLine);
    if (bill.officeTransactionId) lines.push(`TrxID: ${bill.officeTransactionId}`);
  } else {
    lines.push('অফিস পরিশোধ: এখনো পরিশোধ করা হয়নি');
  }

  lines.push('──────────────────');
  if (settings.shopMobile) lines.push(`যোগাযোগ: ${toBanglaDigits(settings.shopMobile)}`);
  if (settings.receiptFooterNote?.trim()) {
    lines.push(settings.receiptFooterNote.trim());
  }

  return lines.join('\n');
}

export function formatDueReminderText(params: {
  customer?: Customer | null;
  bill: Bill;
  account?: PowerAccount | null;
  settings: AppSettings;
}): string {
  const { customer, bill, account, settings } = params;
  const shopName = settings.shopName?.trim() || 'পল্লী বাজার বিল সেবা';
  const smsNo = account?.smsAccountNumber || customer?.smsAccountNumber || '';
  const totalAmount = bill.billAmount + (bill.lateFee || 0) + (bill.serviceCharge || 0);
  const days = daysUntilDue(bill.dueDate);

  let urgency = `শেষ তারিখ: ${formatDateBN(bill.dueDate)}`;
  if (days < 0) {
    urgency = `শেষ তারিখ (${formatDateBN(bill.dueDate)}) পেরিয়ে গেছে — বিলম্ব মাশুল এড়াতে দ্রুত জমা দিন।`;
  } else if (days === 0) {
    urgency = `আজই (${formatDateBN(bill.dueDate)}) বিল দেওয়ার শেষ দিন!`;
  } else if (days === 1) {
    urgency = `আগামীকাল (${formatDateBN(bill.dueDate)}) বিল দেওয়ার শেষ দিন।`;
  } else if (days <= 2) {
    urgency = `আর মাত্র ${toBanglaDigits(days)} দিন বাকি (শেষ তারিখ: ${formatDateBN(bill.dueDate)})।`;
  }

  const lines: string[] = [
    `আসসালামু আলাইকুম ${customer?.name || ''},`,
    `আপনার ${formatMonthYearBN(bill.monthYear)} মাসের পল্লী বিদ্যুৎ বিলের রিমাইন্ডার:`,
    urgency,
    smsNo ? `SMS অ্যাকাউন্ট: ${toBanglaDigits(smsNo)}` : '',
    `মোট বিল: ${formatBDT(totalAmount)}`,
    '',
    `বিল জমা দিতে যোগাযোগ করুন: ${shopName}`,
    settings.shopMobile ? `মোবাইল: ${toBanglaDigits(settings.shopMobile)}` : '',
  ].filter((l) => l !== undefined && l !== null && !(l === '' && linesLengthGuard()));

  // Remove accidental leading/consecutive empties cleanly
  return lines.filter((line, idx, arr) => !(line === '' && (idx === 0 || arr[idx - 1] === ''))).join('\n');
}

function linesLengthGuard() {
  return false;
}

export function formatOfficeSubmissionListText(
  rows: Array<{
    customerName: string;
    smsAccount: string;
    monthYear: string;
    officeAmount: number;
    dueDate?: string;
  }>,
  shopName?: string
): string {
  const total = rows.reduce((s, r) => s + r.officeAmount, 0);
  const lines: string[] = [
    `${shopName || 'পল্লী বাজার বিল সেবা'} — অফিসে জমার শর্ট লিস্ট`,
    `মোট বিল: ${toBanglaDigits(rows.length)}টি | মোট টাকা: ${formatBDT(total)}`,
    '──────────────────',
  ];

  rows.forEach((r, idx) => {
    lines.push(
      `${toBanglaDigits(idx + 1)}. ${r.customerName} | SMS: ${toEnglishDigits(r.smsAccount) || '—'} | ${formatBDT(r.officeAmount, false)}`
    );
  });

  lines.push('──────────────────');
  lines.push(`সর্বমোট অফিসে জমা: ${formatBDT(total, false)}`);
  return lines.join('\n');
}

export function getDueCountdownInfo(dueDate: string | undefined): {
  days: number;
  label: string;
  tone: 'overdue' | 'today' | 'soon' | 'normal';
} | null {
  if (!dueDate) return null;
  const days = daysUntilDue(dueDate);
  if (days < 0) {
    return { days, label: `${toBanglaDigits(Math.abs(days))} দিন পেরিয়ে গেছে`, tone: 'overdue' };
  }
  if (days === 0) {
    return { days, label: 'আজই শেষ দিন', tone: 'today' };
  }
  if (days === 1) {
    return { days, label: 'আর ১ দিন বাকি', tone: 'soon' };
  }
  if (days === 2) {
    return { days, label: 'আর ২ দিন বাকি', tone: 'soon' };
  }
  return { days, label: `শেষ: ${formatDateBN(dueDate)}`, tone: 'normal' };
}

export function buildWhatsAppUrl(mobile: string | undefined | null, text: string): string {
  const phone = formatWhatsAppPhone(mobile);
  const encoded = encodeURIComponent(text);
  return phone ? `https://wa.me/${phone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.top = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
