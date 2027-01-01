export type PageId =
  | 'dashboard'
  | 'customers'
  | 'new-customer'
  | 'scan-bill'
  | 'monthly-bills'
  | 'collect-money'
  | 'pay-bill'
  | 'dues-advance'
  | 'ledger'
  | 'receipts'
  | 'reports'
  | 'backup-sync'
  | 'settings';

export type PaymentMethod = 'ক্যাশ' | 'বিকাশ' | 'নগদ' | 'রকেট' | 'অন্যান্য';

export type CustomerCollectionStatus = 'unpaid' | 'partial' | 'paid';
export type OfficePaymentStatus = 'unpaid' | 'paid' | 'cancelled_or_revision';

export type RecordSyncStatus = 'synced' | 'pending' | 'error';

export interface BaseRecord {
  id: string; // Unique UUID
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
  syncStatus: RecordSyncStatus;
  lastSyncedAt?: string;
}

export interface PowerAccount extends BaseRecord {
  customerId: string;
  smsAccountNumber: string; // বিল/SMS অ্যাকাউন্ট নম্বর
  meterNumber: string; // মিটার নম্বর
  consumerNumber: string; // গ্রাহক নম্বর
  officeName: string; // পল্লী বিদ্যুৎ সমিতি/অফিসের নাম
  label?: string; // যেমন: বাড়ি, দোকান, পাম্প
  isActive: boolean;
}

export interface Customer extends BaseRecord {
  customerCode: string; // স্বয়ংক্রিয় গ্রাহক আইডি যেমন: PB-1001
  name: string;
  mobile: string;
  altMobile?: string;
  village: string;
  address: string;
  officeName: string;
  smsAccountNumber: string; // primary account reference
  meterNumber: string;
  consumerNumber: string;
  registrationDate: string; // YYYY-MM-DD
  note?: string;
  status: 'active' | 'inactive' | 'archived';
}

export interface Bill extends BaseRecord {
  billCode: string; // যেমন: B-202501-001
  customerId: string;
  powerAccountId: string;
  monthYear: string; // YYYY-MM
  billNumber?: string;
  billAmount: number; // মূল বিদ্যুৎ বিল
  lateFee: number; // বিলম্ব মাশুল
  serviceCharge: number; // সার্ভিস চার্জ
  totalPayable: number; // মূল + বিলম্ব + সার্ভিস চার্জ
  totalCollected: number; // বিলের বিপরীতে নগদ/MFS জমা টাকা
  advanceAdjusted: number; // অগ্রিম থেকে সমন্বয়
  dueAmount: number; // মোট প্রদেয় - (জমা + অগ্রিম সমন্বয়)
  unitsUsed?: number | null;
  dueDate: string; // YYYY-MM-DD
  collectionStatus: CustomerCollectionStatus;
  officeStatus: OfficePaymentStatus;
  officePaidAmount: number;
  officePaidDate?: string; // YYYY-MM-DD
  officePaymentMethod?: PaymentMethod;
  officeTransactionId?: string;
  officePaymentCharge: number;
  officeProofDriveFileId?: string;
  officeProofLocalId?: string;
  billImageDriveFileId?: string;
  billImageLocalId?: string;
  comment?: string;
  isRevision?: boolean;
  revisionNote?: string;
}

export interface CollectionEntry extends BaseRecord {
  receiptCode: string; // R-20250101-001
  customerId: string;
  billId?: string; // Optional if pure advance deposit
  amountReceived: number; // গ্রাহক যত টাকা দিয়েছেন
  appliedToBill: number; // বিলের বিপরীতে সমন্বয়
  advanceAdjustedUsed: number; // পূর্বের অগ্রিম থেকে ব্যবহৃত
  returnedChange: number; // ফেরত টাকা
  addedToAdvance: number; // অগ্রিম হিসেবে জমা
  paymentMethod: PaymentMethod;
  dateTime: string; // ISO string
  comment?: string;
  type: 'collection' | 'advance_deposit' | 'advance_refund';
}

export interface OfficePaymentEntry extends BaseRecord {
  billId: string;
  customerId: string;
  amountPaid: number; // মূল বিল + বিলম্ব মাশুল যা অফিসে জমা হয়েছে
  paymentCharge: number; // পেমেন্ট ফি/চার্জ
  paymentMethod: PaymentMethod;
  transactionId: string;
  paidDate: string; // YYYY-MM-DD
  proofDriveFileId?: string;
  proofLocalId?: string;
  comment?: string;
}

export interface ExpenseEntry extends BaseRecord {
  title: string;
  category: 'দোকান ভাড়া' | 'ইন্টারনেট/মোবাইল' | 'যাতায়াত' | 'স্টেশনারি' | 'অন্যান্য খরচ';
  amount: number;
  paymentMethod: PaymentMethod;
  date: string; // YYYY-MM-DD
  note?: string;
}

export interface PendingScanRecord extends BaseRecord {
  imageDataUrl: string; // compressed base64 stored locally for offline scanning
  fileName: string;
  mimeType: string;
  status: 'pending' | 'processed' | 'failed';
  extractedData?: ScannedBillData;
  errorMessage?: string;
  driveFileId?: string;
}

export interface ScannedBillData {
  customerName: string;
  customerNumber: string;
  mobileNumber: string;
  smsAccountNumber: string;
  meterNumber: string;
  address: string;
  officeName: string;
  billMonthYear: string;
  billMonthLabel: string;
  billNumber: string;
  billAmount: number | null;
  lateFee: number | null;
  totalWithLateFee: number | null;
  dueDate: string;
  unitsUsed: number | null;
  warnings: string[];
  confidence: 'high' | 'medium' | 'low';
}

export interface AppSettings {
  shopName: string;
  ownerName: string;
  shopMobile: string;
  shopAddress: string;
  defaultOfficeName: string;
  defaultServiceCharge: number;
  autoSyncOnOnline: boolean;
  saveImagesToDrive: boolean;
  spreadsheetId: string;
  driveFolderId: string;
  lastFullSyncAt: string;
  theme: 'light' | 'dark';
  openingBalances: Record<PaymentMethod, number>;
  allowedOwnerEmail?: string;
  receiptFooterNote: string;
  updatedAt?: string;
  settingsDirty?: boolean;
}

export interface SyncQueueItem {
  id: string;
  entity: 'customers' | 'powerAccounts' | 'bills' | 'collections' | 'officePayments' | 'expenses';
  recordId: string;
  action: 'upsert' | 'archive';
  createdAt: string;
  attempts: number;
  lastError?: string;
}

export interface AppSnapshot {
  customers: Customer[];
  powerAccounts: PowerAccount[];
  bills: Bill[];
  collections: CollectionEntry[];
  officePayments: OfficePaymentEntry[];
  expenses: ExpenseEntry[];
  pendingScans: PendingScanRecord[];
  settings: AppSettings;
}

export const PAYMENT_METHODS: PaymentMethod[] = ['ক্যাশ', 'বিকাশ', 'নগদ', 'রকেট', 'অন্যান্য'];

export const DEFAULT_SETTINGS: AppSettings = {
  shopName: 'পল্লী বাজার বিল সেবা',
  ownerName: '',
  shopMobile: '',
  shopAddress: '',
  defaultOfficeName: 'পল্লী বিদ্যুৎ সমিতি',
  defaultServiceCharge: 20,
  autoSyncOnOnline: true,
  saveImagesToDrive: false,
  spreadsheetId: '',
  driveFolderId: '',
  lastFullSyncAt: '',
  theme: 'light',
  openingBalances: {
    'ক্যাশ': 0,
    'বিকাশ': 0,
    'নগদ': 0,
    'রকেট': 0,
    'অন্যান্য': 0,
  },
  receiptFooterNote: 'ধন্যবাদ! এই রসিদটি আপনার বিল জমার প্রমাণ হিসেবে সংরক্ষণ করুন।',
};
