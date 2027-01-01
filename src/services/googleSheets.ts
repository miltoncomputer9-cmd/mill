import {
  AppSettings,
  AppSnapshot,
  Bill,
  Customer,
  PowerAccount,
} from '../types';

export class AuthExpiredError extends Error {
  constructor(message = 'সেশনের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার Google অ্যাকাউন্টে লগইন করুন।') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

const SPREADSHEET_TITLE = 'পল্লী বাজার বিল সেবা — ডেটাবেজ';
const DRIVE_FOLDER_NAME = 'PalliBazar_Bill_Images';

// শুধু বর্তমান সিস্টেমের ৪টি পরিষ্কার বাংলা ট্যাব
export const SHEET_TABS = {
  customers: 'গ্রাহক তালিকা',
  powerAccounts: 'মিটার তালিকা',
  bills: 'মাসিক বিল',
  settings: 'সেটিংস',
} as const;

type SheetTabKey = keyof typeof SHEET_TABS;
const TAB_KEYS: SheetTabKey[] = ['customers', 'powerAccounts', 'bills', 'settings'];

const HEADERS: Record<SheetTabKey, string[]> = {
  customers: [
    'আইডি',
    'কোড',
    'গ্রাহকের নাম',
    'মোবাইল নম্বর',
    'SMS অ্যাকাউন্ট',
    'মিটার নম্বর',
    'গ্রাহক নম্বর',
    'গ্রাম/ঠিকানা',
    'অফিসের নাম',
    'নোট',
    'স্ট্যাটাস',
    'তৈরির সময়',
    'আপডেটের সময়',
  ],
  powerAccounts: [
    'আইডি',
    'গ্রাহক আইডি',
    'বিবরণ',
    'SMS অ্যাকাউন্ট',
    'মিটার নম্বর',
    'গ্রাহক নম্বর',
    'অফিসের নাম',
    'সক্রিয়',
    'তৈরির সময়',
    'আপডেটের সময়',
  ],
  bills: [
    'আইডি',
    'বিল কোড',
    'গ্রাহক আইডি',
    'গ্রাহকের নাম',
    'মোবাইল নম্বর',
    'মিটার আইডি',
    'SMS অ্যাকাউন্ট',
    'বিলের মাস',
    'মূল বিল',
    'বিলম্ব মাশুল',
    'সার্ভিস চার্জ',
    'মোট টাকা',
    'শেষ তারিখ',
    'অফিস পরিশোধ স্ট্যাটাস',
    'অফিসে পরিশোধিত টাকা',
    'পরিশোধের তারিখ',
    'পরিশোধ মাধ্যম',
    'TrxID',
    'মন্তব্য',
    'ছবি ফাইল আইডি',
    'তৈরির সময়',
    'আপডেটের সময়',
  ],
  settings: ['তথ্য', 'মান', 'আপডেটের সময়'],
};

interface SheetMetaInfo {
  sheetId: number;
  title: string;
}

async function googleFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  });
  if (res.status === 401) {
    throw new AuthExpiredError();
  }
  return res;
}

const num = (v: string | undefined, fallback = 0): number => {
  if (v === undefined || v === '') return fallback;
  const n = parseFloat(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : fallback;
};

const toCustomerStatusBN = (status: Customer['status']): string => {
  if (status === 'archived') return 'আর্কাইভকৃত';
  if (status === 'inactive') return 'নিষ্ক্রিয়';
  return 'সক্রিয়';
};

const fromCustomerStatusBN = (val: string | undefined): Customer['status'] => {
  if (val === 'আর্কাইভকৃত' || val === 'archived') return 'archived';
  if (val === 'নিষ্ক্রিয়' || val === 'inactive') return 'inactive';
  return 'active';
};

const toOfficeStatusBN = (status: Bill['officeStatus']): string => {
  if (status === 'paid') return 'অফিসে পরিশোধিত';
  if (status === 'cancelled_or_revision') return 'বাতিল বা সংশোধন';
  return 'অফিসে বাকি';
};

const fromOfficeStatusBN = (val: string | undefined): Bill['officeStatus'] => {
  if (val === 'অফিসে পরিশোধিত' || val === 'পরিশোধিত' || val === 'paid') return 'paid';
  if (val === 'বাতিল বা সংশোধন' || val === 'cancelled_or_revision') {
    return 'cancelled_or_revision';
  }
  return 'unpaid';
};

const toBoolBN = (val: boolean): string => (val ? 'হ্যাঁ' : 'না');
const fromBoolBN = (val: string | undefined, fallback = true): boolean => {
  if (!val) return fallback;
  const v = val.trim().toUpperCase();
  if (val.trim() === 'হ্যাঁ' || v === 'TRUE' || v === '1') return true;
  if (val.trim() === 'না' || v === 'FALSE' || v === '0') return false;
  return fallback;
};

async function getSpreadsheetMeta(
  token: string,
  spreadsheetId: string
): Promise<{ sheets: SheetMetaInfo[] }> {
  const res = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,properties.title,sheets.properties(sheetId,title)`,
    token
  );
  if (!res.ok) {
    const errText = await res.text();
    throw Object.assign(new Error(`Google Sheets অ্যাক্সেস করতে সমস্যা হয়েছে: ${errText}`), {
      status: res.status,
    });
  }
  const meta = await res.json();
  const sheets: SheetMetaInfo[] = (meta.sheets || []).map((s: any) => ({
    sheetId: Number(s.properties?.sheetId ?? 0),
    title: String(s.properties?.title || ''),
  }));
  return { sheets };
}

/**
 * পুরোনো সব ইংরেজি বা অপ্রয়োজনীয় ট্যাব মুছে ফেলে শুধু ৪টি বাংলা ট্যাব রাখে
 * এবং প্রথম সারিটি সুন্দর সবুজ হেডারসহ ফ্রিজ করে দেয়।
 */
async function ensureBanglaTabsAndRemoveOld(
  token: string,
  spreadsheetId: string,
  existingSheets: SheetMetaInfo[]
): Promise<{ removedOldTabs: boolean }> {
  const wantedTitles = Object.values(SHEET_TABS) as string[];
  const existingTitles = existingSheets.map((s) => s.title);

  // ১. যেসব বাংলা ট্যাব এখনো নেই সেগুলো আগে তৈরি করি
  const missingTabs = wantedTitles.filter((t) => !existingTitles.includes(t));
  const oldTabs = existingSheets.filter((s) => !wantedTitles.includes(s.title));

  const requests: any[] = [];
  for (const title of missingTabs) {
    requests.push({
      addSheet: {
        properties: {
          title,
          gridProperties: { frozenRowCount: 1 },
        },
      },
    });
  }

  // ২. পুরোনো সব ইংরেজি/অপ্রয়োজনীয় ট্যাব ডিলিট করি (নতুন ট্যাব যোগ হওয়ার পর)
  for (const old of oldTabs) {
    requests.push({
      deleteSheet: { sheetId: old.sheetId },
    });
  }

  if (requests.length > 0) {
    const res = await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}:batchUpdate`,
      token,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requests }),
      }
    );
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`পুরোনো শিট পরিষ্কার করে বাংলা ট্যাব তৈরি করা যায়নি: ${errText}`);
    }
  }

  // ৩. হেডারগুলো বাংলায় সুন্দর ফরম্যাট করি (বোল্ড, সাদা লেখা, সবুজ ব্যাকগ্রাউন্ড, ফ্রিজ রো ১)
  const freshMeta = await getSpreadsheetMeta(token, spreadsheetId);
  await styleHeaderRows(token, spreadsheetId, freshMeta.sheets);

  return { removedOldTabs: oldTabs.length > 0 };
}

async function styleHeaderRows(
  token: string,
  spreadsheetId: string,
  sheets: SheetMetaInfo[]
): Promise<void> {
  const requests: any[] = [];
  for (const s of sheets) {
    const tabKey = TAB_KEYS.find((k) => SHEET_TABS[k] === s.title);
    if (!tabKey) continue;
    const colCount = HEADERS[tabKey].length;
    requests.push({
      updateSheetProperties: {
        properties: {
          sheetId: s.sheetId,
          gridProperties: { frozenRowCount: 1 },
        },
        fields: 'gridProperties.frozenRowCount',
      },
    });
    requests.push({
      repeatCell: {
        range: {
          sheetId: s.sheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: colCount,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.016, green: 0.47, blue: 0.34 }, // Emerald-700
            textFormat: {
              foregroundColor: { red: 1, green: 1, blue: 1 },
              bold: true,
              fontSize: 10,
            },
            horizontalAlignment: 'LEFT',
            verticalAlignment: 'MIDDLE',
          },
        },
        fields:
          'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment)',
      },
    });
  }

  if (requests.length > 0) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}:batchUpdate`,
      token,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requests }),
      }
    );
  }
}

async function writeHeadersBatch(token: string, spreadsheetId: string): Promise<void> {
  const data = TAB_KEYS.map((k) => ({
    range: `'${SHEET_TABS[k]}'!A1`,
    values: [HEADERS[k]],
  }));
  const res = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data,
      }),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`বাংলা হেডার লেখা যায়নি: ${errText}`);
  }
}

export async function findOrCreateSpreadsheet(
  token: string,
  existingId?: string
): Promise<{ spreadsheetId: string; created: boolean; migratedToBangla: boolean }> {
  // ১. আগের স্প্রেডশিট আইডি থাকলে সেটি যাচাই করি
  if (existingId) {
    try {
      const meta = await getSpreadsheetMeta(token, existingId);
      const { removedOldTabs } = await ensureBanglaTabsAndRemoveOld(
        token,
        existingId,
        meta.sheets
      );
      if (removedOldTabs) {
        await writeHeadersBatch(token, existingId);
      }
      return { spreadsheetId: existingId, created: false, migratedToBangla: removedOldTabs };
    } catch (err: any) {
      if (err instanceof AuthExpiredError) throw err;
      if (err?.status !== 404) throw err;
    }
  }

  // ২. Google Drive-এ এই অ্যাপের তৈরি আগের স্প্রেডশিট খুঁজি
  const q = encodeURIComponent(
    `name = '${SPREADSHEET_TITLE.replace(/'/g, "\\'")}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`
  );
  const searchRes = await googleFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`,
    token
  );
  if (searchRes.ok) {
    const searchData = await searchRes.json();
    const first = searchData.files?.[0];
    if (first?.id) {
      const meta = await getSpreadsheetMeta(token, first.id);
      const { removedOldTabs } = await ensureBanglaTabsAndRemoveOld(
        token,
        first.id,
        meta.sheets
      );
      if (removedOldTabs) {
        await writeHeadersBatch(token, first.id);
      }
      return { spreadsheetId: first.id, created: false, migratedToBangla: removedOldTabs };
    }
  }

  // ৩. নতুন ব্যক্তিগত স্প্রেডশিট তৈরি করি (শুধু ৪টি বাংলা ট্যাব)
  const createBody = {
    properties: {
      title: SPREADSHEET_TITLE,
      locale: 'en_US',
      timeZone: 'Asia/Dhaka',
    },
    sheets: TAB_KEYS.map((k) => ({
      properties: {
        title: SHEET_TABS[k],
        gridProperties: { frozenRowCount: 1 },
      },
    })),
  };

  const createRes = await googleFetch('https://sheets.googleapis.com/v4/spreadsheets', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(createBody),
  });
  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`নতুন বাংলা Google Sheet তৈরি করা যায়নি: ${errText}`);
  }
  const created = await createRes.json();
  const spreadsheetId = created.spreadsheetId as string;

  await writeHeadersBatch(token, spreadsheetId);
  const freshMeta = await getSpreadsheetMeta(token, spreadsheetId);
  await styleHeaderRows(token, spreadsheetId, freshMeta.sheets);

  return { spreadsheetId, created: true, migratedToBangla: true };
}

/**
 * পুরোনো সব শিট/ট্যাব/ডেটা সম্পূর্ণ মুছে ফেলে নতুন করে ৪টি বাংলা ট্যাব ও হেডার তৈরি করে
 * এবং বর্তমান অ্যাপের ডেটা সুন্দরভাবে বাংলায় লিখে দেয়।
 */
export async function rebuildBanglaSpreadsheet(
  token: string,
  existingId: string | undefined,
  snapshot: AppSnapshot
): Promise<{ spreadsheetId: string; syncedAt: string }> {
  const { spreadsheetId } = await findOrCreateSpreadsheet(token, existingId);
  const meta = await getSpreadsheetMeta(token, spreadsheetId);
  await ensureBanglaTabsAndRemoveOld(token, spreadsheetId, meta.sheets);

  // সম্পূর্ণ শিট ক্লিয়ার করি (হেডারসহ) যাতে কোনো পুরোনো অবশিষ্টাংশ না থাকে
  const clearRanges = TAB_KEYS.map((k) => `'${SHEET_TABS[k]}'!A:AZ`);
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchClear`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ranges: clearRanges }),
    }
  );

  const { syncedAt } = await pushSnapshotToSheets(token, spreadsheetId, snapshot);
  const freshMeta = await getSpreadsheetMeta(token, spreadsheetId);
  await styleHeaderRows(token, spreadsheetId, freshMeta.sheets);

  return { spreadsheetId, syncedAt };
}

function rowsToRecords(rows: string[][], fallbackHeaders: string[]): Array<Record<string, string>> {
  if (!rows || rows.length <= 1) return [];
  const fileHeaders = rows[0].length ? rows[0] : fallbackHeaders;
  const out: Array<Record<string, string>> = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0 || !row[0]) continue;
    const obj: Record<string, string> = {};
    fileHeaders.forEach((h, idx) => {
      obj[h] = row[idx] ?? '';
    });
    out.push(obj);
  }
  return out;
}

export async function pullSnapshotFromSheets(
  token: string,
  spreadsheetId: string
): Promise<Partial<AppSnapshot>> {
  const ranges = TAB_KEYS.map((k) => `ranges=${encodeURIComponent(`'${SHEET_TABS[k]}'!A:AZ`)}`).join(
    '&'
  );
  const res = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchGet?${ranges}`,
    token
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Sheets থেকে তথ্য পড়া যায়নি: ${errText}`);
  }
  const json = await res.json();
  const valueRanges: Array<{ values?: string[][] }> = json.valueRanges || [];
  const byKey: Record<SheetTabKey, string[][]> = {
    customers: valueRanges[0]?.values || [],
    powerAccounts: valueRanges[1]?.values || [],
    bills: valueRanges[2]?.values || [],
    settings: valueRanges[3]?.values || [],
  };

  const now = new Date().toISOString();

  const customers: Customer[] = rowsToRecords(byKey.customers, HEADERS.customers).map((r) => ({
    id: r['আইডি'] || r.id,
    customerCode: r['কোড'] || r.customerCode || '',
    name: r['গ্রাহকের নাম'] || r.name || '',
    mobile: r['মোবাইল নম্বর'] || r.mobile || '',
    altMobile: '',
    village: r['গ্রাম/ঠিকানা'] || r.village || '',
    address: r['গ্রাম/ঠিকানা'] || r.address || '',
    officeName: r['অফিসের নাম'] || r.officeName || '',
    smsAccountNumber: r['SMS অ্যাকাউন্ট'] || r.smsAccountNumber || '',
    meterNumber: r['মিটার নম্বর'] || r.meterNumber || '',
    consumerNumber: r['গ্রাহক নম্বর'] || r.consumerNumber || '',
    registrationDate: (r['তৈরির সময়'] || now).slice(0, 10),
    note: r['নোট'] || r.note || '',
    status: fromCustomerStatusBN(r['স্ট্যাটাস'] || r.status),
    createdAt: r['তৈরির সময়'] || r.createdAt || now,
    updatedAt: r['আপডেটের সময়'] || r.updatedAt || now,
    syncStatus: 'synced',
    lastSyncedAt: now,
  }));

  const powerAccounts: PowerAccount[] = rowsToRecords(
    byKey.powerAccounts,
    HEADERS.powerAccounts
  ).map((r) => ({
    id: r['আইডি'] || r.id,
    customerId: r['গ্রাহক আইডি'] || r.customerId || '',
    label: r['বিবরণ'] || r.label || '',
    smsAccountNumber: r['SMS অ্যাকাউন্ট'] || r.smsAccountNumber || '',
    meterNumber: r['মিটার নম্বর'] || r.meterNumber || '',
    consumerNumber: r['গ্রাহক নম্বর'] || r.consumerNumber || '',
    officeName: r['অফিসের নাম'] || r.officeName || '',
    isActive: fromBoolBN(r['সক্রিয়'] || r.isActive, true),
    createdAt: r['তৈরির সময়'] || r.createdAt || now,
    updatedAt: r['আপডেটের সময়'] || r.updatedAt || now,
    syncStatus: 'synced',
    lastSyncedAt: now,
  }));

  const bills: Bill[] = rowsToRecords(byKey.bills, HEADERS.bills).map((r) => {
    const billAmount = num(r['মূল বিল'] ?? r.billAmount);
    const lateFee = num(r['বিলম্ব মাশুল'] ?? r.lateFee);
    const serviceCharge = num(r['সার্ভিস চার্জ'] ?? r.serviceCharge);
    const totalPayable = num(r['মোট টাকা'] ?? r.totalPayable, billAmount + lateFee + serviceCharge);
    const officeStatus = fromOfficeStatusBN(r['অফিস পরিশোধ স্ট্যাটাস'] || r.officeStatus);
    return {
      id: r['আইডি'] || r.id,
      billCode: r['বিল কোড'] || r.billCode || '',
      customerId: r['গ্রাহক আইডি'] || r.customerId || '',
      powerAccountId: r['মিটার আইডি'] || r.powerAccountId || '',
      monthYear: r['বিলের মাস'] || r.monthYear || '',
      billNumber: '',
      billAmount,
      lateFee,
      serviceCharge,
      totalPayable,
      totalCollected: officeStatus === 'paid' ? totalPayable : 0,
      advanceAdjusted: 0,
      dueAmount: officeStatus === 'paid' ? 0 : totalPayable,
      unitsUsed: null,
      dueDate: r['শেষ তারিখ'] || r.dueDate || '',
      collectionStatus: officeStatus === 'paid' ? 'paid' : 'unpaid',
      officeStatus,
      officePaidAmount: num(r['অফিসে পরিশোধিত টাকা'] ?? r.officePaidAmount),
      officePaidDate: r['পরিশোধের তারিখ'] || r.officePaidDate || '',
      officePaymentMethod: (r['পরিশোধ মাধ্যম'] || r.officePaymentMethod || undefined) as
        | Bill['officePaymentMethod']
        | undefined,
      officeTransactionId: r['TrxID'] || r.officeTransactionId || '',
      officePaymentCharge: 0,
      officeProofDriveFileId: '',
      billImageDriveFileId: r['ছবি ফাইল আইডি'] || r.billImageDriveFileId || '',
      comment: r['মন্তব্য'] || r.comment || '',
      isRevision: false,
      revisionNote: '',
      createdAt: r['তৈরির সময়'] || r.createdAt || now,
      updatedAt: r['আপডেটের সময়'] || r.updatedAt || now,
      syncStatus: 'synced',
      lastSyncedAt: now,
    };
  });

  let remoteSettings: Partial<AppSettings> | undefined;
  const settingsRows = rowsToRecords(byKey.settings, HEADERS.settings);
  const configRow = settingsRows.find(
    (r) => (r['তথ্য'] || r.key) === '_অ্যাপ_কনফিগ' || (r['তথ্য'] || r.key) === 'appSettings'
  );
  const configVal = configRow?.['মান'] || configRow?.value;
  if (configVal) {
    try {
      remoteSettings = JSON.parse(configVal);
    } catch {
      remoteSettings = undefined;
    }
  }

  return {
    customers,
    powerAccounts,
    bills,
    collections: [],
    officePayments: [],
    expenses: [],
    settings: remoteSettings as AppSettings | undefined,
  };
}

/**
 * Deduplicating merge by UUID: newest updatedAt wins!
 * Prevents duplicate sync records even if offline retries fire multiple times.
 */
export function mergeByUUID<T extends { id: string; updatedAt: string; syncStatus?: string }>(
  local: T[],
  remote: T[]
): T[] {
  const map = new Map<string, T>();
  for (const r of remote) {
    map.set(r.id, r);
  }
  for (const l of local) {
    const existing = map.get(l.id);
    if (!existing) {
      map.set(l.id, l);
    } else if (l.syncStatus === 'pending') {
      map.set(l.id, l);
    } else {
      const lTime = new Date(l.updatedAt || 0).getTime();
      const rTime = new Date(existing.updatedAt || 0).getTime();
      if (lTime >= rTime) {
        map.set(l.id, l);
      }
    }
  }
  return Array.from(map.values());
}

export async function pushSnapshotToSheets(
  token: string,
  spreadsheetId: string,
  snapshot: AppSnapshot
): Promise<{ syncedAt: string }> {
  const syncedAt = new Date().toISOString();

  // ডেটা সারিগুলো পরিষ্কার করে নতুন করে বাংলায় লিখি
  const clearRanges = TAB_KEYS.map((k) => `'${SHEET_TABS[k]}'!A2:AZ`);
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchClear`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ranges: clearRanges }),
    }
  );

  const dedup = <T extends { id: string }>(arr: T[]): T[] => {
    const m = new Map<string, T>();
    for (const item of arr) {
      if (item.id) m.set(item.id, item);
    }
    return Array.from(m.values());
  };

  const uniqueCustomers = dedup(snapshot.customers);
  const uniqueAccounts = dedup(snapshot.powerAccounts);
  const uniqueBills = dedup(snapshot.bills);

  const custMap = new Map(uniqueCustomers.map((c) => [c.id, c]));
  const accMap = new Map(uniqueAccounts.map((a) => [a.id, a]));

  const customerRows = uniqueCustomers.map((c) => [
    c.id,
    c.customerCode || '',
    c.name || '',
    c.mobile || '',
    c.smsAccountNumber || '',
    c.meterNumber || '',
    c.consumerNumber || '',
    c.village || c.address || '',
    c.officeName || '',
    c.note || '',
    toCustomerStatusBN(c.status),
    c.createdAt || syncedAt,
    c.updatedAt || syncedAt,
  ]);

  const accountRows = uniqueAccounts.map((a) => [
    a.id,
    a.customerId || '',
    a.label || '',
    a.smsAccountNumber || '',
    a.meterNumber || '',
    a.consumerNumber || '',
    a.officeName || '',
    toBoolBN(a.isActive),
    a.createdAt || syncedAt,
    a.updatedAt || syncedAt,
  ]);

  const billRows = uniqueBills.map((b) => {
    const c = custMap.get(b.customerId);
    const a = accMap.get(b.powerAccountId);
    return [
      b.id,
      b.billCode || '',
      b.customerId || '',
      c?.name || '',
      c?.mobile || '',
      b.powerAccountId || '',
      a?.smsAccountNumber || c?.smsAccountNumber || '',
      b.monthYear || '',
      String(b.billAmount ?? 0),
      String(b.lateFee ?? 0),
      String(b.serviceCharge ?? 0),
      String(b.totalPayable ?? b.billAmount + (b.lateFee || 0) + (b.serviceCharge || 0)),
      b.dueDate || '',
      toOfficeStatusBN(b.officeStatus),
      String(b.officePaidAmount ?? 0),
      b.officePaidDate || '',
      b.officePaymentMethod || '',
      b.officeTransactionId || '',
      b.comment || '',
      b.billImageDriveFileId || '',
      b.createdAt || syncedAt,
      b.updatedAt || syncedAt,
    ];
  });

  const cleanSettings = {
    ...snapshot.settings,
    settingsDirty: false,
    spreadsheetId,
    lastFullSyncAt: syncedAt,
  };

  const settingsRows = [
    ['দোকানের নাম', cleanSettings.shopName || '', syncedAt],
    ['মালিকের নাম', cleanSettings.ownerName || '', syncedAt],
    ['দোকানের মোবাইল', cleanSettings.shopMobile || '', syncedAt],
    ['পল্লী বিদ্যুৎ অফিস', cleanSettings.defaultOfficeName || '', syncedAt],
    ['ডিফল্ট সার্ভিস চার্জ', String(cleanSettings.defaultServiceCharge ?? 20), syncedAt],
    ['রসিদের নিচের বার্তা', cleanSettings.receiptFooterNote || '', syncedAt],
    ['_অ্যাপ_কনফিগ', JSON.stringify(cleanSettings), syncedAt],
  ];

  const data = [
    {
      range: `'${SHEET_TABS.customers}'!A1`,
      values: [HEADERS.customers, ...customerRows],
    },
    {
      range: `'${SHEET_TABS.powerAccounts}'!A1`,
      values: [HEADERS.powerAccounts, ...accountRows],
    },
    {
      range: `'${SHEET_TABS.bills}'!A1`,
      values: [HEADERS.bills, ...billRows],
    },
    {
      range: `'${SHEET_TABS.settings}'!A1`,
      values: [HEADERS.settings, ...settingsRows],
    },
  ];

  const res = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchUpdate`,
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data,
      }),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Sheets-এ সিঙ্ক ব্যর্থ হয়েছে: ${errText}`);
  }
  return { syncedAt };
}

export async function findOrCreateDriveFolder(token: string, existingId?: string): Promise<string> {
  if (existingId) {
    const res = await googleFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(existingId)}?fields=id,trashed`,
      token
    );
    if (res.ok) {
      const f = await res.json();
      if (!f.trashed) return f.id;
    }
  }

  const q = encodeURIComponent(
    `name = '${DRIVE_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const search = await googleFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`,
    token
  );
  if (search.ok) {
    const data = await search.json();
    if (data.files?.[0]?.id) return data.files[0].id;
  }

  const createRes = await googleFetch('https://www.googleapis.com/drive/v3/files', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error('Google Drive ফোল্ডার তৈরি করা যায়নি।');
  }
  const created = await createRes.json();
  return created.id as string;
}

export async function uploadImageToDrive(
  token: string,
  folderId: string,
  dataUrl: string,
  fileName: string
): Promise<string> {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
  if (!match) {
    throw new Error('ছবির ফরম্যাট সঠিক নয়।');
  }
  const mimeType = match[1];
  const base64Data = match[2];
  const byteChars = atob(base64Data);
  const byteArr = new Uint8Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    byteArr[i] = byteChars.charCodeAt(i);
  }
  const blob = new Blob([byteArr], { type: mimeType });

  const metadata = {
    name: fileName,
    parents: [folderId],
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', blob);

  const res = await googleFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
    token,
    {
      method: 'POST',
      body: form,
    }
  );
  if (!res.ok) {
    throw new Error('Google Drive-এ ছবি আপলোড করা যায়নি।');
  }
  const uploaded = await res.json();
  return uploaded.id as string;
}
