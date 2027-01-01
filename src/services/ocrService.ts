import { ScannedBillData } from '../types';
import { toEnglishDigits } from '../utils/format';
import { prepareImageForLocalOCR, readFileAsCleanDataUrl } from '../utils/documentScanner';

export async function compressImageFile(
  file: File,
  maxDim = 1800,
  quality = 0.88
): Promise<{ dataUrl: string; mimeType: string }> {
  return readFileAsCleanDataUrl(file, maxDim, quality);
}

function emptyScanResult(warning: string): ScannedBillData {
  return {
    customerName: '',
    customerNumber: '',
    mobileNumber: '',
    smsAccountNumber: '',
    meterNumber: '',
    address: '',
    officeName: '',
    billMonthYear: '',
    billMonthLabel: '',
    billNumber: '',
    billAmount: null,
    lateFee: null,
    totalWithLateFee: null,
    dueDate: '',
    unitsUsed: null,
    warnings: [warning],
    confidence: 'low',
  };
}

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  january: '01',
  জানুয়ারি: '01',
  জানুয়ারী: '01',
  জানুয়ারি: '01',
  feb: '02',
  february: '02',
  ফেব্রুয়ারি: '02',
  ফেব্রুয়ারী: '02',
  ফেব্রুয়ারি: '02',
  mar: '03',
  march: '03',
  মার্চ: '03',
  apr: '04',
  april: '04',
  এপ্রিল: '04',
  may: '05',
  মে: '05',
  jun: '06',
  june: '06',
  জুন: '06',
  jul: '07',
  july: '07',
  জুলাই: '07',
  aug: '08',
  august: '08',
  আগস্ট: '08',
  আগষ্ট: '08',
  sep: '09',
  sept: '09',
  september: '09',
  সেপ্টেম্বর: '09',
  oct: '10',
  october: '10',
  অক্টোবর: '10',
  nov: '11',
  november: '11',
  নভেম্বর: '11',
  dec: '12',
  december: '12',
  ডিসেম্বর: '12',
};

function parseAmount(raw: string): number | null {
  const cleaned = toEnglishDigits(raw).replace(/,/g, '').replace(/[^\d.]/g, '');
  if (!cleaned) return null;
  const num = parseFloat(cleaned);
  if (!Number.isFinite(num) || num <= 0 || num > 500000) return null;
  return Math.round(num * 100) / 100;
}

function extractDueDate(text: string): string {
  // Prefer dates right after "last date", "due", "শেষ তারিখ"
  const labeled = text.match(
    /(?:last\s*date|due\s*date|pay(?:able)?\s*by|শেষ\s*তারিখ|পরিশোধের\s*তারিখ)[^\n]{0,30}?(\d{1,2})[\/\-.](\d{1,2})[\/\-.](20\d{2})/i
  );
  if (labeled) {
    const d = labeled[1].padStart(2, '0');
    const m = labeled[2].padStart(2, '0');
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${labeled[3]}-${m}-${d}`;
    }
  }

  // DD MMM YYYY (e.g. 25 Mar 2026)
  const namedDate = text.match(
    /(\d{1,2})[\s\-/]*(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)[\s\-/,]*(20\d{2})/i
  );
  if (namedDate) {
    const d = namedDate[1].padStart(2, '0');
    const m = MONTH_MAP[namedDate[2].toLowerCase()];
    if (m && Number(d) >= 1 && Number(d) <= 31) {
      return `${namedDate[3]}-${m}-${d}`;
    }
  }

  // Fallback: any valid DD/MM/YYYY date
  const generic = text.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](20\d{2})\b/);
  if (generic) {
    const d = generic[1].padStart(2, '0');
    const m = generic[2].padStart(2, '0');
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${generic[3]}-${m}-${d}`;
    }
  }
  return '';
}

function extractBillMonth(text: string, fallbackDueDate: string): { monthYear: string; label: string } {
  // Check labeled month in English or Bengali (e.g., March 2026, মার্চ ২০২৬)
  const lower = text.toLowerCase();
  for (const [name, mm] of Object.entries(MONTH_MAP)) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|[^a-z])${escaped}[\\s,\\-/]*(20\\d{2})`, 'i');
    const match = lower.match(re);
    if (match) {
      return { monthYear: `${match[1]}-${mm}`, label: `${name} ${match[1]}` };
    }
  }

  const ym = text.match(/(?:bill\s*month|বিলের\s*মাস)[^\n]{0,18}?(20\d{2})[\/\-](0[1-9]|1[0-2])/i);
  if (ym) {
    return { monthYear: `${ym[1]}-${ym[2]}`, label: '' };
  }

  if (fallbackDueDate && /^\d{4}-\d{2}-\d{2}$/.test(fallbackDueDate)) {
    return { monthYear: fallbackDueDate.slice(0, 7), label: '' };
  }
  return { monthYear: '', label: '' };
}

function parsePalliBidyutText(rawInput: string): ScannedBillData {
  const rawText = toEnglishDigits(rawInput || '');
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. SMS Account No (13 digits — allow spaces or dashes inside the number)
  let smsAccountNumber = '';
  const smsLabeled = rawText.match(
    /(?:sms\s*(?:a\/c|ac|account)?|এসএমএস[^\n]{0,15})[^\d]{0,15}((?:\d[\s-]?){12,14})/i
  );
  if (smsLabeled) {
    const digits = smsLabeled[1].replace(/\D/g, '');
    if (digits.length === 13) smsAccountNumber = digits;
  }
  if (!smsAccountNumber) {
    const exact13 = rawText.match(/\b(\d{13})\b/);
    if (exact13) {
      smsAccountNumber = exact13[1];
    } else {
      const grouped13 = rawText.match(/\b(\d{3,5}[\s-]\d{3,5}[\s-]\d{3,5})\b/);
      if (grouped13) {
        const digits = grouped13[1].replace(/\D/g, '');
        if (digits.length === 13) smsAccountNumber = digits;
      }
    }
  }

  // 2. Mobile No
  const mobileMatch = rawText.match(/(?:\+?88)?\b(01[3-9]\d{8})\b/);
  const mobileNumber = mobileMatch ? mobileMatch[1] : '';

  // 3. Meter No
  const meterMatch = rawText.match(
    /(?:meter\s*(?:no|number|#)?|মিটার\s*(?:নং|নম্বর)?)[:\s.\-#]*([A-Z0-9-]{5,16})/i
  );
  const meterNumber = meterMatch ? meterMatch[1].replace(/^-+|-+$/g, '') : '';

  // 4. Consumer / Account No
  const consumerMatch = rawText.match(
    /(?:consumer\s*(?:no|id|number)?|a\/c\s*(?:no)?|গ্রাহক\s*(?:নং|নম্বর)?)[:\s.\-#]*([A-Z0-9-]{5,18})/i
  );
  const consumerNumber =
    consumerMatch && consumerMatch[1] !== smsAccountNumber ? consumerMatch[1] : '';

  // 5. Bill No
  const billNoMatch = rawText.match(
    /(?:bill\s*(?:no|number|#)|বিল\s*(?:নং|নম্বর))[:\s.\-#]*([A-Z0-9-]{4,18})/i
  );
  const billNumber = billNoMatch ? billNoMatch[1] : '';

  // 6. Units / kWh
  const unitsMatch = rawText.match(
    /(?:consumed\s*unit|total\s*unit|kwh|unit(?:s)?|ইউনিট)[:\s.\-]*(\d{1,5}(?:\.\d{1,2})?)/i
  );
  const unitsUsed = unitsMatch ? parseFloat(unitsMatch[1]) : null;

  // 7. Amounts (billAmount, lateFee, totalWithLateFee)
  let billAmount: number | null = null;
  let lateFee: number | null = null;
  let totalWithLateFee: number | null = null;

  const billAmtRegexes = [
    /(?:current\s*(?:bill|total)|net\s*(?:bill|payable)|payable\s*before|total\s*payable|amount\s*payable|বিলম্ব\s*ব্যতীত|নির্ধারিত\s*তারিখের\s*মধ্যে)[^\d]{0,20}([\d,]{2,9}(?:\.\d{1,2})?)/i,
    /(?:total\s*amount|মোট\s*বিল|মূল\s*বিল)[^\d]{0,18}([\d,]{2,9}(?:\.\d{1,2})?)/i,
  ];
  for (const re of billAmtRegexes) {
    const m = rawText.match(re);
    if (m) {
      const val = parseAmount(m[1]);
      if (val !== null) {
        billAmount = val;
        break;
      }
    }
  }

  const lpsMatch = rawText.match(
    /(?:lps|late\s*(?:fee|charge|payment|surcharge)|surcharge|বিলম্ব\s*মাশুল|সারচার্জ)[^\d]{0,18}([\d,]{1,7}(?:\.\d{1,2})?)/i
  );
  if (lpsMatch) {
    const val = parseAmount(lpsMatch[1]);
    if (val !== null && val < 50000) lateFee = val;
  }

  const totalLateMatch = rawText.match(
    /(?:after\s*due|with\s*lps|with\s*late|বিলম্ব\s*সহ|বিলম্বসহ)[^\d]{0,20}([\d,]{2,9}(?:\.\d{1,2})?)/i
  );
  if (totalLateMatch) {
    const val = parseAmount(totalLateMatch[1]);
    if (val !== null) totalWithLateFee = val;
  }

  // Fallback amount: pick reasonable line with "Tk" or "BDT" or decimal .00
  if (billAmount === null) {
    const tkMatch = rawText.match(/(?:tk\.?|bdt|৳)\s*([\d,]{2,8}(?:\.\d{1,2})?)/i);
    if (tkMatch) billAmount = parseAmount(tkMatch[1]);
  }

  // 8. Due Date & Month
  const dueDate = extractDueDate(rawText);
  const { monthYear, label: billMonthLabel } = extractBillMonth(rawText, dueDate);

  // 9. Office Name (look for Palli Bidyut / PBS line)
  const officeLine =
    lines.find((l) => /palli\s*bidyut|pbs|পল্লী\s*বিদ্যুৎ/i.test(l) && l.length < 65) || '';

  // 10. Customer Name (best-effort labeled line)
  let customerName = '';
  const nameMatch = rawText.match(
    /(?:customer\s*name|name|গ্রাহকের\s*নাম|নাম)[:\s.\-]+([^\n]{3,45})/i
  );
  if (nameMatch) {
    customerName = nameMatch[1].replace(/\s{2,}/g, ' ').trim();
  }

  const warnings: string[] = [
    'লোকাল OCR থেকে পাওয়া তথ্য মূল বিলের সাথে অবশ্যই মিলিয়ে নিন।',
  ];
  if (!smsAccountNumber) warnings.push('১৩ সংখ্যার SMS অ্যাকাউন্ট নম্বর শনাক্ত হয়নি — নিজে লিখুন।');
  if (billAmount === null) warnings.push('মূল বিলের টাকার পরিমাণ পরিষ্কার পড়া যায়নি — নিজে লিখুন।');
  if (!dueDate) warnings.push('বিলের শেষ তারিখ শনাক্ত হয়নি।');
  if (!customerName) warnings.push('গ্রাহকের নাম নিজে মিলিয়ে নিন (অথবা নিচে থেকে পুরোনো গ্রাহক বাছাই করুন)।');

  const hitCount = [smsAccountNumber, meterNumber, billAmount !== null, dueDate, monthYear].filter(
    Boolean
  ).length;

  return {
    customerName,
    customerNumber: consumerNumber,
    mobileNumber,
    smsAccountNumber,
    meterNumber,
    address: '',
    officeName: officeLine,
    billMonthYear: monthYear,
    billMonthLabel,
    billNumber,
    billAmount,
    lateFee,
    totalWithLateFee,
    dueDate,
    unitsUsed,
    warnings,
    confidence: hitCount >= 4 ? 'high' : hitCount >= 2 ? 'medium' : 'low',
  };
}

/**
 * Enhanced free local OCR using Tesseract.js (100% browser-side, works offline & on static Netlify).
 * Automatically applies CamScanner adaptive B&W preprocessing and attempts English + Bengali OCR.
 */
export async function scanBillWithLocalOCR(
  imageDataUrl: string,
  onProgress?: (progress: number, statusText: string) => void,
  skipPreprocess = false
): Promise<ScannedBillData> {
  onProgress?.(5, 'ছবিটি ক্যাম-স্ক্যানারের মতো পরিষ্কার করা হচ্ছে...');
  let ocrInput = imageDataUrl;
  if (!skipPreprocess) {
    try {
      ocrInput = await prepareImageForLocalOCR(imageDataUrl);
    } catch {
      ocrInput = imageDataUrl;
    }
  }

  const Tesseract = await import('tesseract.js');
  const logger = (m: { progress?: number; status?: string }) => {
    if (onProgress && typeof m.progress === 'number') {
      const statusBn =
        m.status === 'loading tesseract core'
          ? 'OCR ইঞ্জিন লোড হচ্ছে...'
          : m.status === 'initializing tesseract'
          ? 'প্রস্তুত হচ্ছে...'
          : m.status === 'loading language traineddata'
          ? 'বাংলা ও ইংরেজি ভাষা লোড হচ্ছে...'
          : m.status === 'recognizing text'
          ? 'বিলের লেখা পড়া হচ্ছে...'
          : 'প্রসেস হচ্ছে...';
      onProgress(Math.max(10, Math.round(m.progress * 100)), statusBn);
    }
  };

  let rawText = '';
  try {
    const result = await Tesseract.recognize(ocrInput, 'eng+ben', { logger });
    rawText = result.data?.text || '';
  } catch {
    // Graceful offline fallback to English-only traineddata
    onProgress?.(20, 'ইংরেজি OCR চালু হচ্ছে...');
    const fallback = await Tesseract.recognize(ocrInput, 'eng', { logger });
    rawText = fallback.data?.text || '';
  }

  if (!rawText.trim()) {
    return emptyScanResult(
      'লেখা স্পষ্টভাবে পড়া যায়নি। "ক্যাম স্ক্যানার এডিট" থেকে ছবিটি ক্রপ/সোজা করে B&W বা ম্যাাজিক কালার দিয়ে আবার চেষ্টা করুন।'
    );
  }

  return parsePalliBidyutText(rawText);
}

/**
 * Compresses a copy of the image specifically for fast AI upload (well under Netlify Free's 6 MB & 10s limits)
 * while leaving the user's high-resolution preview untouched.
 */
async function prepareImageForAIScan(
  dataUrl: string,
  maxDim = 1400,
  quality = 0.82
): Promise<{ dataUrl: string; mimeType: string }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      if (width <= maxDim && height <= maxDim && dataUrl.length < 750_000) {
        resolve({
          dataUrl,
          mimeType: dataUrl.startsWith('data:image/png') ? 'image/png' : 'image/jpeg',
        });
        return;
      }
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ dataUrl, mimeType: 'image/jpeg' });
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      resolve({ dataUrl: canvas.toDataURL('image/jpeg', quality), mimeType: 'image/jpeg' });
    };
    img.onerror = () => resolve({ dataUrl, mimeType: 'image/jpeg' });
    img.src = dataUrl;
  });
}

/**
 * High-accuracy Bangla + English bill extraction via secure server-side Gemini AI route
 * (works on AI Studio, Node.js servers, and Netlify with Netlify Functions + GEMINI_API_KEY).
 */
export async function scanBillWithGeminiAI(
  imageDataUrl: string,
  mimeType: string
): Promise<ScannedBillData> {
  const optimized = await prepareImageForAIScan(imageDataUrl);
  const res = await fetch('/api/scan-bill', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      imageBase64: optimized.dataUrl,
      mimeType: optimized.mimeType || mimeType,
    }),
  });

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    if (res.status === 413) {
      throw new Error('ছবির সাইজ অনেক বড় (৬ MB সীমা)। ছবিটি ক্রপ বা ছোট করে আবার চেষ্টা করুন।');
    }
    if (res.status === 504) {
      throw new Error('AI স্ক্যানের সময়সীমা শেষ হয়েছে (Timeout)। ছবিটি ক্রপ করে ছোট করে আবার চেষ্টা করুন।');
    }
    if (res.status === 502 || res.status === 500) {
      throw new Error(
        `AI সার্ভার ফাংশনে ত্রুটি হয়েছে (HTTP ${res.status})। Netlify Dashboard → Logs → Functions চেক করুন।`
      );
    }
    throw new Error(
      `AI স্ক্যান রাউট (/api/scan-bill) পাওয়া যায়নি (HTTP ${res.status})। GitHub-এ netlify.toml এবং netlify/functions ফোল্ডার পুশ করে পুনরায় Deploy করুন।`
    );
  }

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || `AI বিল স্ক্যান করতে সমস্যা হয়েছে (HTTP ${res.status})।`);
  }

  const d = payload.data || {};
  return {
    customerName: String(d.customerName || '').trim(),
    customerNumber: toEnglishDigits(String(d.customerNumber || '').trim()),
    mobileNumber: toEnglishDigits(String(d.mobileNumber || '').trim()),
    smsAccountNumber: toEnglishDigits(String(d.smsAccountNumber || '').trim()),
    meterNumber: toEnglishDigits(String(d.meterNumber || '').trim()),
    address: String(d.address || '').trim(),
    officeName: String(d.officeName || '').trim(),
    billMonthYear: toEnglishDigits(String(d.billMonthYear || '').trim()),
    billMonthLabel: String(d.billMonthLabel || '').trim(),
    billNumber: toEnglishDigits(String(d.billNumber || '').trim()),
    billAmount:
      typeof d.billAmount === 'number' && Number.isFinite(d.billAmount) ? d.billAmount : null,
    lateFee: typeof d.lateFee === 'number' && Number.isFinite(d.lateFee) ? d.lateFee : null,
    totalWithLateFee:
      typeof d.totalWithLateFee === 'number' && Number.isFinite(d.totalWithLateFee)
        ? d.totalWithLateFee
        : null,
    dueDate: toEnglishDigits(String(d.dueDate || '').trim()),
    unitsUsed:
      typeof d.unitsUsed === 'number' && Number.isFinite(d.unitsUsed) ? d.unitsUsed : null,
    warnings: Array.isArray(d.warnings) ? d.warnings.map(String) : [],
    confidence: d.confidence === 'high' || d.confidence === 'medium' ? d.confidence : 'low',
  };
}
