import { Customer, Bill, CollectionEntry, OfficePaymentEntry, ExpenseEntry, PaymentMethod, PAYMENT_METHODS } from '../types';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
const EN_TO_BN_MAP: Record<string, string> = {
  '0': '০', '1': '১', '2': '২', '3': '৩', '4': '৪',
  '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯',
};
const BN_TO_EN_MAP: Record<string, string> = {
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4',
  '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
};

export function toBanglaDigits(input: string | number | null | undefined): string {
  if (input === null || input === undefined) return '';
  return String(input).replace(/[0-9]/g, (d) => EN_TO_BN_MAP[d] ?? d);
}

export function toEnglishDigits(input: string | number | null | undefined): string {
  if (input === null || input === undefined) return '';
  return String(input).replace(/[০-৯]/g, (d) => BN_TO_EN_MAP[d] ?? d);
}

export function normalizeSearch(input: string | null | undefined): string {
  return toEnglishDigits(input || '').trim().toLowerCase();
}

export function matchesSearch(fields: Array<string | number | null | undefined>, query: string): boolean {
  const q = normalizeSearch(query);
  if (!q) return true;
  return fields.some((f) => normalizeSearch(f === null || f === undefined ? '' : String(f)).includes(q));
}

export function formatBDT(amount: number | null | undefined, useBanglaDigits = true): string {
  const val = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  const formatted = val.toLocaleString('en-IN', {
    minimumFractionDigits: val % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `৳ ${useBanglaDigits ? toBanglaDigits(formatted) : formatted}`;
}

export function formatNumber(val: number | null | undefined): string {
  const num = Number.isFinite(Number(val)) ? Number(val) : 0;
  return toBanglaDigits(num.toLocaleString('en-IN'));
}

export function getDhakaTodayISO(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
}

export function getDhakaMonthYear(): string {
  return getDhakaTodayISO().slice(0, 7);
}

const BN_MONTHS = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
];

export function formatMonthYearBN(monthYear: string | undefined): string {
  if (!monthYear || !monthYear.includes('-')) return monthYear || '—';
  const [y, m] = monthYear.split('-');
  const idx = parseInt(m, 10) - 1;
  if (idx < 0 || idx > 11) return toBanglaDigits(monthYear);
  return `${BN_MONTHS[idx]} ${toBanglaDigits(y)}`;
}

export function formatDateBN(isoOrDate: string | undefined): string {
  if (!isoOrDate) return '—';
  const datePart = isoOrDate.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return toBanglaDigits(isoOrDate);
  const [y, m, d] = datePart.split('-');
  const idx = parseInt(m, 10) - 1;
  return `${toBanglaDigits(parseInt(d, 10))} ${BN_MONTHS[idx] || m} ${toBanglaDigits(y)}`;
}

export function formatDateTimeBN(iso: string | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return toBanglaDigits(iso);
  const timeStr = new Intl.DateTimeFormat('bn-BD', {
    timeZone: 'Asia/Dhaka',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
  const dateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
  return `${formatDateBN(dateStr)}, ${timeStr}`;
}

export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function parseNumericInput(raw: string | number | null | undefined): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const cleaned = toEnglishDigits(String(raw || '')).replace(/[^0-9.-]/g, '');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

export function computeBillTotals(bill: {
  billAmount: number;
  lateFee: number;
  serviceCharge: number;
  totalCollected: number;
  advanceAdjusted: number;
}) {
  const totalPayable = Math.max(0, roundMoney(bill.billAmount + bill.lateFee + bill.serviceCharge));
  const settled = roundMoney(bill.totalCollected + bill.advanceAdjusted);
  const dueAmount = Math.max(0, roundMoney(totalPayable - settled));
  let collectionStatus: 'unpaid' | 'partial' | 'paid' = 'unpaid';
  if (totalPayable > 0 && dueAmount <= 0.001) {
    collectionStatus = 'paid';
  } else if (settled > 0) {
    collectionStatus = 'partial';
  }
  return { totalPayable, dueAmount, collectionStatus };
}

export function roundMoney(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function getCustomerAdvanceBalance(customerId: string, collections: CollectionEntry[]): number {
  let balance = 0;
  for (const c of collections) {
    if (c.customerId !== customerId) continue;
    if (c.type === 'advance_refund') {
      balance -= c.amountReceived;
    } else {
      balance += c.addedToAdvance || 0;
      balance -= c.advanceAdjustedUsed || 0;
    }
  }
  return Math.max(0, roundMoney(balance));
}

export function getCustomerDueBalance(customerId: string, bills: Bill[]): number {
  return roundMoney(
    bills
      .filter((b) => b.customerId === customerId && b.officeStatus !== 'cancelled_or_revision')
      .reduce((sum, b) => sum + (b.dueAmount || 0), 0)
  );
}

export function getPaymentMethodBalances(
  openingBalances: Record<PaymentMethod, number>,
  collections: CollectionEntry[],
  officePayments: OfficePaymentEntry[],
  expenses: ExpenseEntry[]
): Record<PaymentMethod, number> {
  const balances: Record<PaymentMethod, number> = {
    'ক্যাশ': openingBalances['ক্যাশ'] || 0,
    'বিকাশ': openingBalances['বিকাশ'] || 0,
    'নগদ': openingBalances['নগদ'] || 0,
    'রকেট': openingBalances['রকেট'] || 0,
    'অন্যান্য': openingBalances['অন্যান্য'] || 0,
  };

  for (const c of collections) {
    const m = PAYMENT_METHODS.includes(c.paymentMethod) ? c.paymentMethod : 'অন্যান্য';
    if (c.type === 'advance_refund') {
      balances[m] -= c.amountReceived;
    } else {
      // net cash/MFS kept by shop = amountReceived - returnedChange
      balances[m] += Math.max(0, c.amountReceived - (c.returnedChange || 0));
    }
  }

  for (const p of officePayments) {
    const m = PAYMENT_METHODS.includes(p.paymentMethod) ? p.paymentMethod : 'অন্যান্য';
    balances[m] -= (p.amountPaid || 0) + (p.paymentCharge || 0);
  }

  for (const e of expenses) {
    const m = PAYMENT_METHODS.includes(e.paymentMethod) ? e.paymentMethod : 'অন্যান্য';
    balances[m] -= e.amount || 0;
  }

  for (const m of PAYMENT_METHODS) {
    balances[m] = roundMoney(balances[m]);
  }
  return balances;
}

export function getCollectionStatusLabel(status: Bill['collectionStatus']): string {
  switch (status) {
    case 'paid':
      return 'সম্পূর্ণ জমা হয়েছে';
    case 'partial':
      return 'আংশিক জমা হয়েছে';
    default:
      return 'টাকা জমা হয়নি';
  }
}

export function getOfficeStatusLabel(status: Bill['officeStatus']): string {
  switch (status) {
    case 'paid':
      return 'পরিশোধিত';
    case 'cancelled_or_revision':
      return 'বাতিল বা সংশোধন প্রয়োজন';
    default:
      return 'অপরিশোধিত';
  }
}

export function daysUntilDue(dueDate: string): number {
  if (!dueDate) return 999;
  const today = new Date(getDhakaTodayISO() + 'T00:00:00+06:00').getTime();
  const due = new Date(dueDate.slice(0, 10) + 'T00:00:00+06:00').getTime();
  return Math.round((due - today) / (1000 * 60 * 60 * 24));
}

export function nextCustomerCode(customers: Customer[]): string {
  let maxNum = 1000;
  for (const c of customers) {
    const match = /(\d+)$/.exec(toEnglishDigits(c.customerCode || ''));
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `PB-${maxNum + 1}`;
}

export function nextBillCode(monthYear: string, bills: Bill[]): string {
  const cleanMY = monthYear.replace('-', '') || getDhakaMonthYear().replace('-', '');
  const prefix = `B-${cleanMY}-`;
  let maxNum = 0;
  for (const b of bills) {
    if (b.billCode?.startsWith(prefix)) {
      const n = parseInt(b.billCode.slice(prefix.length), 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
}

export function nextReceiptCode(collections: CollectionEntry[]): string {
  const day = getDhakaTodayISO().replace(/-/g, '');
  const prefix = `R-${day}-`;
  let maxNum = 0;
  for (const c of collections) {
    if (c.receiptCode?.startsWith(prefix)) {
      const n = parseInt(c.receiptCode.slice(prefix.length), 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
}

export { BN_DIGITS };
