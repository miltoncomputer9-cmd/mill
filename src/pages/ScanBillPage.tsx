import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  Sparkles,
  Cpu,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  Clock,
  FileText,
  UserCheck,
  MessageCircle,
  Copy,
  ArrowRight,
  Zap,
  Crop,
  SlidersHorizontal,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Bill, Customer, PendingScanRecord, PowerAccount, ScannedBillData } from '../types';
import {
  compressImageFile,
  scanBillWithGeminiAI,
  scanBillWithLocalOCR,
} from '../services/ocrService';
import { getAllFromStore } from '../services/db';
import { AmountInput } from '../components/AmountInput';
import { BillEditModal, QuickAddBillModal } from '../components/BillModals';
import { DocumentScannerModal } from '../components/DocumentScannerModal';
import { DocumentFilterMode } from '../utils/documentScanner';
import {
  formatBDT,
  formatMonthYearBN,
  generateUUID,
  getDhakaMonthYear,
  getDhakaTodayISO,
  parseNumericInput,
  toBanglaDigits,
  toEnglishDigits,
} from '../utils/format';
import {
  buildWhatsAppUrl,
  copyTextToClipboard,
  formatBillReceiptText,
} from '../utils/whatsapp';

const DRAFT_STORAGE_KEY = 'palli_scan_bill_draft_v1';

interface ScanBillFormState {
  customerName: string;
  mobileNumber: string;
  consumerNumber: string;
  smsAccountNumber: string;
  meterNumber: string;
  address: string;
  village: string;
  officeName: string;
  monthYear: string;
  billNumber: string;
  billAmount: string;
  lateFee: string;
  totalWithLateFee: string;
  serviceCharge: string;
  dueDate: string;
  unitsUsed: string;
  comment: string;
}

const buildDefaultForm = (officeName: string, serviceCharge: number): ScanBillFormState => ({
  customerName: '',
  mobileNumber: '',
  consumerNumber: '',
  smsAccountNumber: '',
  meterNumber: '',
  address: '',
  village: '',
  officeName: officeName || 'পল্লী বিদ্যুৎ সমিতি',
  monthYear: getDhakaMonthYear(),
  billNumber: '',
  billAmount: '',
  lateFee: '0',
  totalWithLateFee: '',
  serviceCharge: String(serviceCharge ?? 20),
  dueDate: '',
  unitsUsed: '',
  comment: '',
});

const loadDraftForm = (officeName: string, serviceCharge: number): ScanBillFormState => {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ScanBillFormState>;
      return { ...buildDefaultForm(officeName, serviceCharge), ...parsed };
    }
  } catch {
    // ignore storage errors
  }
  return buildDefaultForm(officeName, serviceCharge);
};

export const ScanBillPage: React.FC = () => {
  const {
    settings,
    isOnline,
    customers,
    powerAccounts,
    bills,
    pendingScans,
    addPendingScan,
    updatePendingScan,
    deletePendingScan,
    findDuplicateCustomers,
    addCustomer,
    addPowerAccount,
    addBill,
    showToast,
    setActivePage,
    setSelectedCustomerId,
    confirm,
  } = useApp();

  const cameraRef = useRef<HTMLInputElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);

  const [activeScanId, setActiveScanId] = useState<string | null>(null);
  const [rawImagePreview, setRawImagePreview] = useState<string>('');
  const [imagePreview, setImagePreview] = useState<string>('');
  const [imageMime, setImageMime] = useState<string>('image/jpeg');
  const [imageFileName, setImageFileName] = useState<string>('');
  const [appliedFilterMode, setAppliedFilterMode] = useState<DocumentFilterMode | null>(null);
  const [showScannerModal, setShowScannerModal] = useState<boolean>(false);

  const [scanningEngine, setScanningEngine] = useState<'idle' | 'local' | 'gemini'>('idle');
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatus, setOcrStatus] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [scanError, setScanError] = useState<string | null>(null);

  const [selectedExistingCustomerId, setSelectedExistingCustomerId] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [invalidField, setInvalidField] = useState<string | null>(null);

  // Editable extracted form (draft persisted in sessionStorage so accidental remount/reload never wipes typed fields)
  const [form, setForm] = useState<ScanBillFormState>(() =>
    loadDraftForm(settings.defaultOfficeName, settings.defaultServiceCharge)
  );
  const [saving, setSaving] = useState(false);
  const [savedReceipt, setSavedReceipt] = useState<{
    bill: Bill;
    customer: Customer;
    account: PowerAccount;
  } | null>(null);
  const [copiedSaved, setCopiedSaved] = useState(false);
  const [autoBillModal, setAutoBillModal] = useState<
    | {
        mode: 'new';
        customer: Customer;
        accounts: PowerAccount[];
        initialValues: {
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
    | {
        mode: 'edit';
        customer: Customer;
        account: PowerAccount;
        bill: Bill;
        overrideValues: {
          billAmount?: string;
          lateFee?: string;
          dueDate?: string;
          comment?: string;
          noticeText?: string;
        };
      }
    | null
  >(null);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(form));
    } catch {
      // ignore storage errors
    }
  }, [form]);

  const updateField = <K extends keyof ScanBillFormState>(key: K, value: ScanBillFormState[K]) => {
    setFormError(null);
    if (invalidField === key) setInvalidField(null);
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const activeCustomers = useMemo(
    () => customers.filter((c) => c.status !== 'archived'),
    [customers]
  );

  const selectedCustomerObj = useMemo(
    () => activeCustomers.find((c) => c.id === selectedExistingCustomerId) || null,
    [activeCustomers, selectedExistingCustomerId]
  );

  const matchingCustomers = useMemo(
    () => findDuplicateCustomers(form.smsAccountNumber, form.meterNumber),
    [findDuplicateCustomers, form.smsAccountNumber, form.meterNumber]
  );

  const selectedCustomerPrevBills = useMemo(() => {
    if (!selectedCustomerObj) return [];
    return bills
      .filter(
        (b) =>
          b.customerId === selectedCustomerObj.id && b.officeStatus !== 'cancelled_or_revision'
      )
      .sort((a, b) => b.monthYear.localeCompare(a.monthYear));
  }, [bills, selectedCustomerObj]);

  const selectExistingCustomer = (customerId: string) => {
    setSelectedExistingCustomerId(customerId);
    setFormError(null);
    setInvalidField(null);
    if (!customerId) return;
    const c = activeCustomers.find((x) => x.id === customerId);
    if (!c) return;
    setForm((prev) => ({
      ...prev,
      customerName: c.name || prev.customerName,
      mobileNumber: c.mobile || prev.mobileNumber,
      smsAccountNumber: c.smsAccountNumber || prev.smsAccountNumber,
      meterNumber: c.meterNumber || prev.meterNumber,
      consumerNumber: c.consumerNumber || prev.consumerNumber,
      address: c.address || prev.address,
      village: c.village || prev.village,
      officeName: c.officeName || prev.officeName,
    }));
  };

  const applyScannedData = (data: ScannedBillData, autoOpenForExisting = false) => {
    setFormError(null);
    setInvalidField(null);
    const targetMonth =
      data.billMonthYear && /^\d{4}-\d{2}$/.test(data.billMonthYear)
        ? data.billMonthYear
        : form.monthYear || getDhakaMonthYear();

    setForm((prev) => ({
      ...prev,
      customerName: data.customerName || prev.customerName,
      mobileNumber: data.mobileNumber || prev.mobileNumber,
      consumerNumber: data.customerNumber || prev.consumerNumber,
      smsAccountNumber: data.smsAccountNumber || prev.smsAccountNumber,
      meterNumber: data.meterNumber || prev.meterNumber,
      address: data.address || prev.address,
      officeName: data.officeName || prev.officeName,
      monthYear: targetMonth,
      billNumber: data.billNumber || prev.billNumber,
      billAmount: data.billAmount !== null ? String(data.billAmount) : prev.billAmount,
      lateFee: data.lateFee !== null ? String(data.lateFee) : prev.lateFee,
      totalWithLateFee:
        data.totalWithLateFee !== null ? String(data.totalWithLateFee) : prev.totalWithLateFee,
      dueDate: data.dueDate || prev.dueDate,
      unitsUsed: data.unitsUsed !== null ? String(data.unitsUsed) : prev.unitsUsed,
    }));
    setWarnings(data.warnings || []);

    const dups = findDuplicateCustomers(data.smsAccountNumber, data.meterNumber);
    if (dups.length === 1) {
      const matched = dups[0];
      setSelectedExistingCustomerId(matched.id);

      // পুরোনো গ্রাহক শনাক্ত হলে সাথে সাথে নতুন মাসের বিল / আপডেট মডাল অটোমেটিক ওপেন করি!
      if (autoOpenForExisting) {
        const custAccounts = powerAccounts.filter((p) => p.customerId === matched.id);
        const cleanSms = toEnglishDigits(data.smsAccountNumber || '').trim();
        const cleanMeter = toEnglishDigits(data.meterNumber || '').trim();
        const matchedAcc =
          custAccounts.find(
            (pa) =>
              (cleanSms && toEnglishDigits(pa.smsAccountNumber || '').trim() === cleanSms) ||
              (cleanMeter && toEnglishDigits(pa.meterNumber || '').trim() === cleanMeter)
          ) || custAccounts[0];

        const existingMonthBill = bills.find(
          (b) =>
            b.customerId === matched.id &&
            b.monthYear === targetMonth &&
            b.officeStatus !== 'cancelled_or_revision' &&
            (!matchedAcc || b.powerAccountId === matchedAcc.id)
        );

        if (existingMonthBill && matchedAcc) {
          setAutoBillModal({
            mode: 'edit',
            customer: matched,
            account: matchedAcc,
            bill: existingMonthBill,
            overrideValues: {
              billAmount:
                data.billAmount !== null ? String(data.billAmount) : undefined,
              lateFee: data.lateFee !== null ? String(data.lateFee) : undefined,
              dueDate: data.dueDate || undefined,
              comment: existingMonthBill.comment || 'নতুন স্ক্যান থেকে আপডেট',
              noticeText: `পুরোনো গ্রাহক "${matched.name}"-এর ${formatMonthYearBN(
                targetMonth
              )} মাসের বিল আগে থেকেই আছে। নতুন স্ক্যান অনুযায়ী হিসাব আপডেট করতে সেভ করুন।`,
            },
          });
        } else {
          setAutoBillModal({
            mode: 'new',
            customer: matched,
            accounts: custAccounts,
            initialValues: {
              accountId: matchedAcc?.id,
              monthYear: targetMonth,
              dueDate: data.dueDate || `${targetMonth}-25`,
              billAmount: data.billAmount !== null ? String(data.billAmount) : '',
              lateFee: data.lateFee !== null ? String(data.lateFee) : '0',
              serviceCharge:
                form.serviceCharge || String(settings.defaultServiceCharge ?? 20),
              billNumber: data.billNumber || '',
              unitsUsed: data.unitsUsed ?? null,
              comment: 'স্ক্যান থেকে নতুন মাসের বিল',
              billImageDataUrl: imagePreview || undefined,
              billImageFileName: imageFileName || undefined,
              noticeText: `পুরোনো গ্রাহক "${matched.name}" শনাক্ত হয়েছে! ${formatMonthYearBN(
                targetMonth
              )} মাসের নতুন বিল মিলিয়ে সেভ করুন।`,
            },
          });
        }
      }
    } else if (dups.length > 1) {
      setSelectedExistingCustomerId('');
    }
  };

  const clearDraftAndReset = () => {
    try {
      window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    setActiveScanId(null);
    setRawImagePreview('');
    setImagePreview('');
    setImageFileName('');
    setAppliedFilterMode(null);
    setShowScannerModal(false);
    setWarnings([]);
    setScanError(null);
    setFormError(null);
    setInvalidField(null);
    setSelectedExistingCustomerId('');
    setForm(buildDefaultForm(settings.defaultOfficeName, settings.defaultServiceCharge));
  };

  const handleResetClick = async () => {
    const hasContent = Boolean(
      form.customerName.trim() ||
        form.mobileNumber.trim() ||
        form.smsAccountNumber.trim() ||
        form.meterNumber.trim() ||
        form.address.trim() ||
        form.billAmount.trim() ||
        imagePreview
    );
    if (hasContent) {
      const ok = await confirm({
        title: 'ফর্ম রিসেট করবেন?',
        message: 'আপনার লেখা নাম, ঠিকানা ও বিলের তথ্যগুলো মুছে যাবে। নিশ্চিত করতে চান?',
        confirmLabel: 'রিসেট করুন',
        danger: true,
      });
      if (!ok) return;
    }
    clearDraftAndReset();
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setScanError(null);
    const list = Array.from(files);

    // Process multiple images: save extras directly into queue so none are lost!
    const createdRecords: PendingScanRecord[] = [];
    for (const file of list) {
      try {
        const { dataUrl, mimeType } = await compressImageFile(file);
        const now = new Date().toISOString();
        const rec: PendingScanRecord = {
          id: generateUUID(),
          imageDataUrl: dataUrl,
          fileName: file.name || `bill-${Date.now()}.jpg`,
          mimeType,
          status: 'pending',
          createdAt: now,
          updatedAt: now,
          syncStatus: 'pending',
        };
        await addPendingScan(rec);
        createdRecords.push(rec);
      } catch (err) {
        console.error('Image compress failed:', err);
      }
    }

    if (createdRecords.length > 0) {
      const first = createdRecords[0];
      setActiveScanId(first.id);
      setRawImagePreview(first.imageDataUrl);
      setImagePreview(first.imageDataUrl);
      setImageMime(first.mimeType);
      setImageFileName(first.fileName);
      setAppliedFilterMode(null);
      setShowScannerModal(true);
      if (createdRecords.length > 1) {
        showToast(`${toBanglaDigits(createdRecords.length)}টি ছবি কিউতে যুক্ত হয়েছে। প্রথমটি ক্রপ ও স্পষ্ট করুন।`, 'info');
      } else if (!isOnline) {
        showToast('ইন্টারনেট নেই — অফলাইনেও ক্যাম-স্ক্যানার ও লোকাল OCR চলবে।', 'info');
      }
    }
  };

  const runLocalOCR = async (overrideImg?: string, skipPreprocess?: boolean) => {
    const imgToScan = overrideImg || imagePreview;
    if (!imgToScan) return;
    setScanningEngine('local');
    setScanError(null);
    setOcrProgress(0);
    setOcrStatus('স্মার্ট OCR চালু হচ্ছে...');
    try {
      const useSkip = skipPreprocess ?? appliedFilterMode === 'bw';
      const data = await scanBillWithLocalOCR(
        imgToScan,
        (p, st) => {
          setOcrProgress(p);
          setOcrStatus(st);
        },
        useSkip
      );
      applyScannedData(data, true);
      if (activeScanId) {
        await updatePendingScan(activeScanId, { status: 'processed', extractedData: data });
      }
      showToast('স্মার্ট OCR সম্পন্ন হয়েছে! প্রতিটি ঘর মূল বিলের সাথে যাচাই করুন।', 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'লোকাল OCR ব্যর্থ হয়েছে।';
      setScanError(msg);
      showToast(msg, 'error');
    } finally {
      setScanningEngine('idle');
    }
  };

  const runGeminiScan = async (
    overrideImg?: string,
    overrideMime?: string,
    allowAutoFallback = false
  ) => {
    const imgToScan = overrideImg || imagePreview;
    const mimeToUse = overrideMime || imageMime;
    if (!imgToScan) return;
    if (!isOnline) {
      if (allowAutoFallback) {
        await runLocalOCR(imgToScan);
        return;
      }
      setScanError('AI স্ক্যানের জন্য ইন্টারনেট সংযোগ প্রয়োজন। ফ্রি স্মার্ট OCR অথবা ম্যানুয়াল এন্ট্রি ব্যবহার করুন।');
      return;
    }
    setScanningEngine('gemini');
    setScanError(null);
    try {
      const data = await scanBillWithGeminiAI(imgToScan, mimeToUse);
      applyScannedData(data, true);
      if (activeScanId) {
        await updatePendingScan(activeScanId, { status: 'processed', extractedData: data });
      }
      showToast('AI বিল স্ক্যান সম্পন্ন হয়েছে! সংরক্ষণের আগে প্রতিটি ঘর যাচাই করুন।');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI স্ক্যান ব্যর্থ হয়েছে।';
      const serverUnavailable =
        msg.includes('AI স্ক্যান সার্ভার চালু নেই') || msg.includes('GEMINI_API_KEY');
      if (allowAutoFallback && serverUnavailable) {
        setScanningEngine('idle');
        setScanError(
          'এই হোস্টিংয়ে AI স্ক্যান সার্ভার কনফিগার করা নেই — তাই স্বয়ংক্রিয়ভাবে ফ্রি স্মার্ট OCR চালু করা হয়েছে।'
        );
        await runLocalOCR(imgToScan);
        return;
      }
      setScanError(msg);
      if (activeScanId) {
        await updatePendingScan(activeScanId, { status: 'failed', errorMessage: msg });
      }
      showToast(msg, 'error');
    } finally {
      setScanningEngine('idle');
    }
  };

  const handleScannerApply = async (
    res: { dataUrl: string; mimeType: string; mode: DocumentFilterMode },
    runScanNow: boolean
  ) => {
    setImagePreview(res.dataUrl);
    setImageMime(res.mimeType);
    setAppliedFilterMode(res.mode);
    setShowScannerModal(false);
    if (activeScanId) {
      await updatePendingScan(activeScanId, {
        imageDataUrl: res.dataUrl,
        mimeType: res.mimeType,
      });
    }
    if (runScanNow) {
      await runGeminiScan(res.dataUrl, res.mimeType, true);
    } else {
      showToast('ছবিটি ক্যাম-স্ক্যানারের মতো স্পষ্ট করা হয়েছে।');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setInvalidField(null);

    const billAmt = parseNumericInput(form.billAmount);
    const lateFee = Math.max(0, parseNumericInput(form.lateFee));
    const serviceCharge = Math.max(0, parseNumericInput(form.serviceCharge));
    const cleanSms = toEnglishDigits(form.smsAccountNumber.trim());
    const cleanMeter = toEnglishDigits(form.meterNumber.trim());

    if (!selectedExistingCustomerId && !form.customerName.trim()) {
      const msg = 'নতুন গ্রাহকের নাম লিখুন অথবা উপরের তালিকা থেকে পুরোনো গ্রাহক নির্বাচন করুন।';
      setFormError(msg);
      setInvalidField('customerName');
      showToast(msg, 'error');
      return;
    }
    if (!cleanSms && !cleanMeter) {
      const msg = 'বিল/SMS অ্যাকাউন্ট নম্বর অথবা মিটার নম্বর দিন।';
      setFormError(msg);
      setInvalidField('smsAccountNumber');
      showToast(msg, 'error');
      return;
    }
    if (billAmt <= 0) {
      const msg = 'সঠিক মূল বিদ্যুৎ বিলের পরিমাণ লিখুন।';
      setFormError(msg);
      setInvalidField('billAmount');
      showToast(msg, 'error');
      return;
    }
    if (matchingCustomers.length > 1 && !selectedExistingCustomerId) {
      const msg = 'একাধিক মিল থাকা গ্রাহক পাওয়া গেছে — দয়া করে সঠিক গ্রাহক নির্বাচন করুন।';
      setFormError(msg);
      showToast(msg, 'error');
      return;
    }

    setSaving(true);
    try {
      let customerId = selectedExistingCustomerId;
      let freshAccounts = powerAccounts;

      let createdOrFoundCustomer: Customer | undefined = activeCustomers.find(
        (c) => c.id === customerId
      );

      if (!customerId) {
        const createdCustomer = await addCustomer({
          name: form.customerName.trim(),
          mobile: form.mobileNumber.trim(),
          smsAccountNumber: cleanSms,
          meterNumber: cleanMeter,
          consumerNumber: toEnglishDigits(form.consumerNumber.trim()),
          village: form.village.trim() || form.address.trim(),
          address: form.address.trim(),
          officeName: form.officeName.trim() || settings.defaultOfficeName,
          registrationDate: getDhakaTodayISO(),
        });
        customerId = createdCustomer.id;
        createdOrFoundCustomer = createdCustomer;
        // Re-read IndexedDB so we immediately find the PowerAccount created inside addCustomer
        freshAccounts = await getAllFromStore<PowerAccount>('powerAccounts');
      }

      // Find matching power account or create a new one for this customer
      let acc = freshAccounts.find(
        (pa) =>
          pa.customerId === customerId &&
          ((cleanSms && toEnglishDigits(pa.smsAccountNumber || '').trim() === cleanSms) ||
            (cleanMeter && toEnglishDigits(pa.meterNumber || '').trim() === cleanMeter))
      );
      if (!acc) {
        acc = await addPowerAccount({
          customerId,
          smsAccountNumber: cleanSms,
          meterNumber: cleanMeter,
          consumerNumber: toEnglishDigits(form.consumerNumber.trim()),
          officeName: form.officeName.trim() || settings.defaultOfficeName,
          label: 'স্ক্যানকৃত মিটার',
        });
      }

      const res = await addBill({
        customerId,
        powerAccountId: acc.id,
        monthYear: form.monthYear,
        billNumber: form.billNumber.trim(),
        billAmount: billAmt,
        lateFee,
        serviceCharge,
        unitsUsed: form.unitsUsed.trim() ? parseNumericInput(form.unitsUsed) : null,
        dueDate: form.dueDate || `${form.monthYear}-25`,
        comment: form.comment.trim() || 'বিল স্ক্যান থেকে যুক্ত',
        billImageDataUrl: imagePreview || undefined,
        billImageFileName: imageFileName || undefined,
      });

      if (res.error) {
        setFormError(res.error);
        showToast(res.error, 'error');
        return;
      }

      if (activeScanId) {
        await deletePendingScan(activeScanId);
      }
      clearDraftAndReset();
      if (res.bill && createdOrFoundCustomer) {
        setCopiedSaved(false);
        setSavedReceipt({ bill: res.bill, customer: createdOrFoundCustomer, account: acc });
      } else {
        setActivePage('monthly-bills');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'বিল সংরক্ষণ করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।';
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const billAmtNum = parseNumericInput(form.billAmount);
  const lateFeeNum = parseNumericInput(form.lateFee);
  const serviceNum = parseNumericInput(form.serviceCharge);
  const totalPayablePreview = billAmtNum + lateFeeNum + serviceNum;

  if (savedReceipt) {
    const receiptText = formatBillReceiptText({
      customer: savedReceipt.customer,
      bill: savedReceipt.bill,
      account: savedReceipt.account,
      settings,
    });
    const waUrl = buildWhatsAppUrl(savedReceipt.customer.mobile, receiptText);

    const handleCopySaved = async () => {
      const ok = await copyTextToClipboard(receiptText);
      if (ok) {
        setCopiedSaved(true);
        showToast('রসিদের মেসেজ কপি হয়েছে! এখন WhatsApp-এ পেস্ট করুন।');
      } else {
        showToast('কপি করা যায়নি।', 'error');
      }
    };

    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-emerald-200 bg-white p-6 dark:border-emerald-900 dark:bg-slate-900 space-y-5 shadow-sm">
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            বিল সংরক্ষিত হয়েছে!
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {savedReceipt.customer.name} · {formatMonthYearBN(savedReceipt.bill.monthYear)} ·{' '}
            <strong className="text-slate-900 dark:text-white tabular-nums">
              {formatBDT(savedReceipt.bill.totalPayable)}
            </strong>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs whitespace-pre-line leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
          {receiptText}
        </div>

        <div className="space-y-2.5">
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white hover:bg-emerald-700 transition"
          >
            <MessageCircle className="h-5 w-5" />
            <span>১ ক্লিকে WhatsApp-এ রসিদ পাঠান</span>
          </a>

          <button
            type="button"
            onClick={handleCopySaved}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {copiedSaved ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span>মেসেজ কপি হয়েছে!</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                <span>মেসেজ কপি করুন</span>
              </>
            )}
          </button>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                setSelectedCustomerId(savedReceipt.customer.id);
                setSavedReceipt(null);
                setActivePage('customers');
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 py-2.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
            >
              <span>প্রোফাইল দেখুন</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setSavedReceipt(null)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800 dark:bg-slate-700"
            >
              <Zap className="h-3.5 w-3.5" />
              <span>আরেকটি স্ক্যান করুন</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Capture / Upload Zone */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              বিলের ছবি তুলুন বা আপলোড করুন
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              পরিষ্কার ও সোজা আলোতে ছবি তুললে তথ্য সবচেয়ে নির্ভুলভাবে পড়া যায়। একসাথে একাধিক ছবিও নির্বাচন করতে পারবেন।
            </p>

            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFilesSelected(e.target.files)}
            />
            <input
              ref={uploadRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => handleFilesSelected(e.target.files)}
            />

            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => cameraRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                <Camera className="h-4 w-4" />
                <span>ক্যামেরায় স্ক্যান</span>
              </button>
              <button
                type="button"
                onClick={() => uploadRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <Upload className="h-4 w-4" />
                <span>ছবি আপলোড</span>
              </button>
            </div>

            {imagePreview && (
              <div className="mt-4 space-y-3">
                <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                  <img
                    src={imagePreview}
                    alt="স্ক্যান করা পল্লী বিদ্যুৎ বিল"
                    className="max-h-80 w-full object-contain bg-white"
                  />
                </div>

                {/* CamScanner Edit Action + Filter status */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowScannerModal(true)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-600/35 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                  >
                    <Crop className="h-3.5 w-3.5" />
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>ক্যাম স্ক্যানার এডিট (ক্রপ / স্পষ্ট)</span>
                  </button>
                  {appliedFilterMode && (
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      ফিল্টার:{' '}
                      {appliedFilterMode === 'magic'
                        ? 'ম্যাজিক কালার'
                        : appliedFilterMode === 'bw'
                        ? 'ডকুমেন্ট B&W'
                        : appliedFilterMode === 'grayscale'
                        ? 'স্পষ্ট সাদাকালো'
                        : 'মূল ছবি'}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => runLocalOCR()}
                    disabled={scanningEngine !== 'idle'}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <Cpu className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                    <span>
                      {scanningEngine === 'local'
                        ? `OCR ${toBanglaDigits(ocrProgress)}%`
                        : 'ফ্রি স্মার্ট OCR'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runGeminiScan()}
                    disabled={scanningEngine !== 'idle'}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 transition"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>{scanningEngine === 'gemini' ? 'AI পড়ছে...' : 'Gemini AI স্ক্যান'}</span>
                  </button>
                </div>

                {scanningEngine === 'local' && (
                  <p className="text-xs text-slate-500 text-center tabular-nums">{ocrStatus}</p>
                )}

                {scanError && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200 leading-relaxed">
                    {scanError}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Offline / Multi-bill Queue */}
          {pendingScans.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-amber-600" />
                  <span>অপেক্ষমাণ বিলের ছবি ({toBanglaDigits(pendingScans.length)}টি)</span>
                </h3>
              </div>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {pendingScans.map((p) => (
                  <div
                    key={p.id}
                    className={`flex items-center gap-3 rounded-lg border p-2 transition ${
                      activeScanId === p.id
                        ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <img
                      src={p.imageDataUrl}
                      alt={p.fileName}
                      className="h-12 w-12 rounded object-cover shrink-0 bg-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setActiveScanId(p.id);
                        setRawImagePreview(p.imageDataUrl);
                        setImagePreview(p.imageDataUrl);
                        setImageMime(p.mimeType);
                        setImageFileName(p.fileName);
                        setAppliedFilterMode(null);
                        if (p.extractedData) applyScannedData(p.extractedData);
                      }}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="truncate text-xs font-semibold">{p.fileName}</div>
                      <div className="text-[11px] text-slate-500">
                        {p.status === 'processed' ? 'স্ক্যান সম্পন্ন — যাচাই বাকি' : p.status === 'failed' ? 'পুনরায় চেষ্টা করুন' : 'স্ক্যানের অপেক্ষায়'}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => deletePendingScan(p.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600"
                      aria-label="মুছুন"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Verified Form */}
        <form
          onSubmit={handleSave}
          noValidate
          className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white inline-flex items-center gap-2">
                <FileText className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                <span>যাচাই ও বিল সংরক্ষণ ফর্ম</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                স্ক্যানের পর প্রতিটি ঘর মিলিয়ে দেখে Save করুন। চাইলে ম্যানুয়ালিও পূরণ করতে পারেন।
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetClick}
              className="text-xs font-semibold text-slate-500 hover:text-red-600 dark:hover:text-red-400"
            >
              রিসেট
            </button>
          </div>

          {warnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>যাচাইয়ের সতর্কতা:</span>
              </div>
              <ul className="list-disc pl-5 space-y-0.5">
                {warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Customer mode selector: always visible so user can pick existing OR create new */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-700 dark:bg-slate-800/40 space-y-2.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              গ্রাহক নির্বাচন (নতুন গ্রাহক নাকি পুরোনো গ্রাহক?)
              <select
                value={selectedExistingCustomerId}
                onChange={(e) => selectExistingCustomer(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-900"
              >
                <option value="">+ নতুন গ্রাহক হিসেবে সংরক্ষণ করুন (নিচে নাম লিখুন)</option>
                {activeCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.customerCode}) · SMS: {toBanglaDigits(c.smsAccountNumber || '—')}
                  </option>
                ))}
              </select>
            </label>
            {selectedCustomerObj && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-800 dark:bg-emerald-950/40 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                  <span className="inline-flex items-center gap-1.5 font-bold">
                    <UserCheck className="h-4 w-4 shrink-0" />
                    <span>{selectedCustomerObj.name}</span>
                  </span>
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCustomerId(selectedCustomerObj.id);
                        setActivePage('customers');
                      }}
                      className="font-semibold text-emerald-800 underline dark:text-emerald-300"
                    >
                      প্রোফাইল
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedExistingCustomerId('')}
                      className="font-semibold text-slate-600 underline hover:text-slate-900 dark:text-slate-300"
                    >
                      নতুন করুন
                    </button>
                  </div>
                </div>
                <div className="text-[11px] text-emerald-800/90 dark:text-emerald-300/90 tabular-nums">
                  {selectedCustomerObj.mobile ? `মোবাইল: ${toBanglaDigits(selectedCustomerObj.mobile)}` : ''}
                  {selectedCustomerObj.smsAccountNumber
                    ? ` · SMS: ${toBanglaDigits(selectedCustomerObj.smsAccountNumber)}`
                    : ''}
                  {selectedCustomerObj.village ? ` · ${selectedCustomerObj.village}` : ''}
                </div>
                {selectedCustomerPrevBills.length > 0 && (
                  <div className="text-[11px] font-medium text-emerald-900 dark:text-emerald-200 border-t border-emerald-200/70 pt-1.5 dark:border-emerald-800/70 tabular-nums">
                    আগের সর্বশেষ বিল: {formatMonthYearBN(selectedCustomerPrevBills[0].monthYear)} —{' '}
                    <strong>{formatBDT(selectedCustomerPrevBills[0].totalPayable)}</strong> (
                    {selectedCustomerPrevBills[0].officeStatus === 'paid'
                      ? 'অফিসে পরিশোধিত ✅'
                      : 'অফিসে বাকি ⏳'}
                    )
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Duplicate / Existing customer match */}
          {matchingCustomers.length > 0 && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900 dark:bg-emerald-950/30 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                <UserCheck className="h-4 w-4" />
                <span>
                  {matchingCustomers.length === 1
                    ? 'পুরোনো গ্রাহক শনাক্ত হয়েছে! ক্লিক করে নির্বাচন করুন অথবা নতুন হিসেবে রাখুন।'
                    : `একই তথ্যে ${toBanglaDigits(matchingCustomers.length)} জন সম্ভাব্য গ্রাহক পাওয়া গেছে — সঠিকটি নির্বাচন করুন:`}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {matchingCustomers.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => selectExistingCustomer(c.id)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                      selectedExistingCustomerId === c.id
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : 'border-emerald-300 bg-white text-slate-800 hover:bg-emerald-50 dark:bg-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {c.name} ({c.customerCode}) · {toBanglaDigits(c.smsAccountNumber)}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setSelectedExistingCustomerId('')}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 dark:bg-slate-900 dark:text-slate-300"
                >
                  নতুন গ্রাহক হিসেবে রাখুন
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              গ্রাহকের নাম {!selectedExistingCustomerId && '*'}
              <input
                value={form.customerName}
                onChange={(e) => updateField('customerName', e.target.value)}
                placeholder="বিলে থাকা গ্রাহকের নাম"
                className={`mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm dark:bg-slate-800 ${
                  invalidField === 'customerName'
                    ? 'border-red-500 ring-1 ring-red-500'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              মোবাইল নম্বর
              <input
                type="tel"
                inputMode="tel"
                value={form.mobileNumber}
                onChange={(e) => updateField('mobileNumber', e.target.value)}
                placeholder="যদি বিলে থাকে"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              বিল/SMS অ্যাকাউন্ট নম্বর *
              <input
                value={form.smsAccountNumber}
                onChange={(e) => updateField('smsAccountNumber', e.target.value)}
                placeholder="১৩ সংখ্যার SMS নম্বর"
                className={`mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm tabular-nums dark:bg-slate-800 ${
                  invalidField === 'smsAccountNumber'
                    ? 'border-red-500 ring-1 ring-red-500'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              মিটার নম্বর
              <input
                value={form.meterNumber}
                onChange={(e) => updateField('meterNumber', e.target.value)}
                placeholder="মিটার নম্বর"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              গ্রাহক নম্বর (Consumer No.)
              <input
                value={form.consumerNumber}
                onChange={(e) => updateField('consumerNumber', e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              পল্লী বিদ্যুৎ অফিস
              <input
                value={form.officeName}
                onChange={(e) => updateField('officeName', e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label className="block sm:col-span-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
              ঠিকানা / গ্রাম
              <input
                value={form.address}
                onChange={(e) => updateField('address', e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              বিলের মাস ও বছর *
              <input
                type="month"
                value={form.monthYear}
                onChange={(e) => updateField('monthYear', e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              বিল দেওয়ার শেষ তারিখ
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => updateField('dueDate', e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <div className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span className="mb-1 block">মূল বিদ্যুৎ বিল (টাকা) *</span>
              <AmountInput
                value={form.billAmount}
                onChange={(val) => updateField('billAmount', val)}
                step={50}
                min={0}
                quickAdds={[50, 100, 500]}
                placeholder="যেমন: 450"
                inputClassName={invalidField === 'billAmount' ? 'border-red-500 ring-1 ring-red-500' : ''}
                ariaLabel="মূল বিদ্যুৎ বিল"
              />
            </div>
            <div className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span className="mb-1 block">বিলম্ব মাশুল (টাকা)</span>
              <AmountInput
                value={form.lateFee}
                onChange={(val) => updateField('lateFee', val)}
                step={10}
                min={0}
                ariaLabel="বিলম্ব মাশুল"
              />
            </div>
            <div className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span className="mb-1 block">সার্ভিস চার্জ (টাকা)</span>
              <AmountInput
                value={form.serviceCharge}
                onChange={(val) => updateField('serviceCharge', val)}
                step={5}
                min={0}
                quickPresets={[10, 15, 20, 30]}
                ariaLabel="সার্ভিস চার্জ"
              />
            </div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              ব্যবহৃত ইউনিট (kWh)
              <input
                type="text"
                inputMode="decimal"
                value={form.unitsUsed}
                onChange={(e) => updateField('unitsUsed', e.target.value)}
                placeholder="ঐচ্ছিক"
                className="mt-1 w-full h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              বিল নম্বর
              <input
                value={form.billNumber}
                onChange={(e) => updateField('billNumber', e.target.value)}
                className="mt-1 w-full h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <div className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span className="mb-1 block">বিলম্ব মাশুলসহ বিলে লেখা মোট</span>
              <AmountInput
                value={form.totalWithLateFee}
                onChange={(val) => updateField('totalWithLateFee', val)}
                step={50}
                min={0}
                ariaLabel="বিলম্ব মাশুলসহ বিলে লেখা মোট"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-800/60">
            <span className="text-sm font-medium text-slate-600 dark:text-slate-300">মোট প্রদেয় (সার্ভিস চার্জসহ)</span>
            <span className="text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatBDT(totalPayablePreview)}
            </span>
          </div>

          {formError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800 flex items-start gap-2 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{saving ? 'সংরক্ষণ হচ্ছে...' : 'বিল যাচাই করে সংরক্ষণ করুন'}</span>
          </button>
        </form>
      </div>

      {/* পুরোনো গ্রাহক শনাক্ত হলে অটো-ওপেন হওয়া নতুন মাস / আপডেট বিল মডাল */}
      {autoBillModal?.mode === 'new' && (
        <QuickAddBillModal
          customer={autoBillModal.customer}
          accounts={autoBillModal.accounts}
          initialValues={autoBillModal.initialValues}
          onClose={() => setAutoBillModal(null)}
          onSaved={async (newBill, usedAccount) => {
            if (activeScanId) {
              await deletePendingScan(activeScanId);
            }
            const cust = autoBillModal.customer;
            setAutoBillModal(null);
            clearDraftAndReset();
            setCopiedSaved(false);
            setSavedReceipt({ bill: newBill, customer: cust, account: usedAccount });
          }}
        />
      )}

      {autoBillModal?.mode === 'edit' && (
        <BillEditModal
          bill={autoBillModal.bill}
          customer={autoBillModal.customer}
          overrideValues={autoBillModal.overrideValues}
          onClose={() => setAutoBillModal(null)}
          onSaved={async (updatedBill) => {
            if (activeScanId) {
              await deletePendingScan(activeScanId);
            }
            const cust = autoBillModal.customer;
            const acc = autoBillModal.account;
            setAutoBillModal(null);
            clearDraftAndReset();
            setCopiedSaved(false);
            setSavedReceipt({ bill: updatedBill, customer: cust, account: acc });
          }}
        />
      )}
      {showScannerModal && (rawImagePreview || imagePreview) && (
        <DocumentScannerModal
          sourceDataUrl={rawImagePreview || imagePreview}
          initialMode={appliedFilterMode || 'magic'}
          onClose={() => setShowScannerModal(false)}
          onApply={handleScannerApply}
        />
      )}
    </div>
  );
};
