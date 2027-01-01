import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AppSettings,
  AppSnapshot,
  Bill,
  CollectionEntry,
  Customer,
  DEFAULT_SETTINGS,
  ExpenseEntry,
  OfficePaymentEntry,
  PageId,
  PaymentMethod,
  PendingScanRecord,
  PowerAccount,
} from '../types';
import {
  clearAllLocalData,
  deleteFromStore,
  loadFullSnapshot,
  putInStore,
  putManyInStore,
  replaceAllFromBackup,
  saveSettings as saveSettingsToIDB,
} from '../services/db';
import { googleSignIn, initAuth, logout, clearAccessToken } from '../services/auth';
import {
  AuthExpiredError,
  findOrCreateDriveFolder,
  findOrCreateSpreadsheet,
  mergeByUUID,
  pullSnapshotFromSheets,
  pushSnapshotToSheets,
  rebuildBanglaSpreadsheet,
  uploadImageToDrive,
} from '../services/googleSheets';
import {
  computeBillTotals,
  generateUUID,
  getCustomerAdvanceBalance,
  getDhakaTodayISO,
  nextBillCode,
  nextCustomerCode,
  nextReceiptCode,
  roundMoney,
  toEnglishDigits,
} from '../utils/format';
import { useOnlineStatus } from '../services/usePWAInstall';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export interface CollectMoneyInput {
  customerId: string;
  billId?: string;
  amountReceived: number;
  advanceUsed?: number;
  keepExcessAsAdvance: boolean;
  paymentMethod: PaymentMethod;
  dateTime?: string;
  comment?: string;
}

export interface OfficePaymentInput {
  billId: string;
  amountPaid: number;
  paymentCharge: number;
  paymentMethod: PaymentMethod;
  transactionId: string;
  paidDate: string;
  comment?: string;
  proofImageDataUrl?: string;
}

interface AppContextValue {
  // Navigation
  activePage: PageId;
  setActivePage: (page: PageId) => void;
  selectedCustomerId: string | null;
  setSelectedCustomerId: (id: string | null) => void;
  selectedReceiptId: string | null;
  setSelectedReceiptId: (id: string | null) => void;
  selectedBillForAction: string | null;
  setSelectedBillForAction: (id: string | null) => void;

  // Auth
  user: User | null;
  accessToken: string | null;
  isCheckingAuth: boolean;
  needsAuth: boolean;
  isLoggingIn: boolean;
  authNotice: string | null;
  handleLogin: () => Promise<void>;
  handleLogout: () => Promise<void>;

  // Data
  isLoadingData: boolean;
  customers: Customer[];
  powerAccounts: PowerAccount[];
  bills: Bill[];
  collections: CollectionEntry[];
  officePayments: OfficePaymentEntry[];
  expenses: ExpenseEntry[];
  pendingScans: PendingScanRecord[];
  settings: AppSettings;

  // Sync & Connectivity
  isOnline: boolean;
  isSyncing: boolean;
  pendingSyncCount: number;
  syncError: string | null;
  syncNow: (silent?: boolean) => Promise<boolean>;
  pullFromSheets: () => Promise<boolean>;
  resetAndRebuildSheet: () => Promise<boolean>;

  // CRUD
  findDuplicateCustomers: (smsAccountNumber: string, meterNumber: string) => Customer[];
  addCustomer: (data: {
    name: string;
    mobile: string;
    altMobile?: string;
    smsAccountNumber: string;
    meterNumber: string;
    consumerNumber: string;
    village: string;
    address: string;
    officeName: string;
    registrationDate?: string;
    note?: string;
    status?: Customer['status'];
  }) => Promise<Customer>;
  updateCustomer: (id: string, patch: Partial<Customer>) => Promise<void>;
  archiveCustomer: (id: string) => Promise<void>;
  addPowerAccount: (data: {
    customerId: string;
    smsAccountNumber: string;
    meterNumber: string;
    consumerNumber: string;
    officeName: string;
    label?: string;
  }) => Promise<PowerAccount>;
  togglePowerAccountActive: (id: string) => Promise<void>;

  addBill: (data: {
    customerId: string;
    powerAccountId: string;
    monthYear: string;
    billNumber?: string;
    billAmount: number;
    lateFee: number;
    serviceCharge: number;
    unitsUsed?: number | null;
    dueDate: string;
    comment?: string;
    billImageDataUrl?: string;
    billImageFileName?: string;
    allowRevision?: boolean;
    revisionNote?: string;
  }) => Promise<{ bill: Bill; error?: string }>;
  updateBill: (id: string, patch: Partial<Bill>) => Promise<void>;
  deleteOrCancelBill: (id: string, note: string) => Promise<void>;
  bulkAddBills: (rows: Array<{
    smsAccountNumber: string;
    meterNumber?: string;
    customerName?: string;
    mobile?: string;
    village?: string;
    officeName?: string;
    monthYear: string;
    billNumber?: string;
    billAmount: number;
    lateFee?: number;
    serviceCharge?: number;
    dueDate?: string;
    unitsUsed?: number | null;
    comment?: string;
  }>) => Promise<{ added: number; skipped: number; createdCustomers: number }>;

  collectMoney: (input: CollectMoneyInput) => Promise<CollectionEntry>;
  recordAdvanceDeposit: (customerId: string, amount: number, paymentMethod: PaymentMethod, comment?: string) => Promise<CollectionEntry>;
  refundAdvance: (customerId: string, amount: number, paymentMethod: PaymentMethod, comment?: string) => Promise<CollectionEntry>;
  recordOfficePayment: (input: OfficePaymentInput) => Promise<{ ok: boolean; error?: string }>;

  addExpense: (data: Omit<ExpenseEntry, 'id' | 'createdAt' | 'updatedAt' | 'syncStatus'>) => Promise<ExpenseEntry>;
  deleteExpense: (id: string) => Promise<void>;

  addPendingScan: (scan: PendingScanRecord) => Promise<void>;
  updatePendingScan: (id: string, patch: Partial<PendingScanRecord>) => Promise<void>;
  deletePendingScan: (id: string) => Promise<void>;

  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  toggleTheme: () => Promise<void>;
  restoreFromBackup: (snapshot: Partial<AppSnapshot>) => Promise<void>;
  clearLocalDatabase: () => Promise<void>;
  exportSnapshot: () => AppSnapshot;

  // UI feedback
  toasts: ToastMessage[];
  showToast: (text: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;
  confirmState: (ConfirmOptions & { resolve: (ok: boolean) => void }) | null;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isOnline = useOnlineStatus();

  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [selectedReceiptId, setSelectedReceiptId] = useState<string | null>(null);
  const [selectedBillForAction, setSelectedBillForAction] = useState<string | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [isLoadingData, setIsLoadingData] = useState(true);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [powerAccounts, setPowerAccounts] = useState<PowerAccount[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [collections, setCollections] = useState<CollectionEntry[]>([]);
  const [officePayments, setOfficePayments] = useState<OfficePaymentEntry[]>([]);
  const [expenses, setExpenses] = useState<ExpenseEntry[]>([]);
  const [pendingScans, setPendingScans] = useState<PendingScanRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmState, setConfirmState] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);

  const syncInFlightRef = useRef(false);

  const showToast = useCallback((text: string, type: ToastMessage['type'] = 'success') => {
    const id = generateUUID();
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const confirm = useCallback((options: ConfirmOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      setConfirmState({
        ...options,
        resolve: (ok: boolean) => {
          setConfirmState(null);
          resolve(ok);
        },
      });
    });
  }, []);

  // Load IndexedDB immediately so offline app data is always ready
  const reloadFromIDB = useCallback(async () => {
    setIsLoadingData(true);
    try {
      const snap = await loadFullSnapshot();
      setCustomers(snap.customers);
      setPowerAccounts(snap.powerAccounts);
      setBills(snap.bills);
      setCollections(snap.collections);
      setOfficePayments(snap.officePayments);
      setExpenses(snap.expenses);
      setPendingScans(snap.pendingScans);
      setSettings(snap.settings);
    } catch (err) {
      console.error('Failed loading IndexedDB:', err);
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  useEffect(() => {
    reloadFromIDB();
  }, [reloadFromIDB]);

  // Apply Dark / Light mode class on documentElement
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  // Auth listener — keeps the user logged in on this device until explicit logout
  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, token) => {
        setUser(signedInUser);
        setAccessToken(token);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setAccessToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  const syncWithToken = useCallback(
    async (token: string, silent = false, pullFirst = false): Promise<boolean> => {
      if (syncInFlightRef.current) return false;
      if (!navigator.onLine) {
        if (!silent) showToast('ইন্টারনেট সংযোগ নেই। তথ্য আপনার ডিভাইসে নিরাপদে সংরক্ষিত আছে।', 'info');
        return false;
      }

      syncInFlightRef.current = true;
      setIsSyncing(true);
      setSyncError(null);
      try {
        const localSnap = await loadFullSnapshot();
        const { spreadsheetId, created, migratedToBangla } = await findOrCreateSpreadsheet(
          token,
          localSnap.settings.spreadsheetId || undefined
        );

        let mergedCustomers = localSnap.customers;
        let mergedAccounts = localSnap.powerAccounts;
        let mergedBills = localSnap.bills;
        let mergedCollections = localSnap.collections;
        let mergedPayments = localSnap.officePayments;
        let mergedExpenses = localSnap.expenses;
        let mergedSettings: AppSettings = { ...localSnap.settings, spreadsheetId };

        if (!created && !migratedToBangla) {
          const remote = await pullSnapshotFromSheets(token, spreadsheetId);
          mergedCustomers = mergeByUUID(localSnap.customers, remote.customers || []);
          mergedAccounts = mergeByUUID(localSnap.powerAccounts, remote.powerAccounts || []);
          mergedBills = mergeByUUID(localSnap.bills, remote.bills || []);
          mergedCollections = mergeByUUID(localSnap.collections, remote.collections || []);
          mergedPayments = mergeByUUID(localSnap.officePayments, remote.officePayments || []);
          mergedExpenses = mergeByUUID(localSnap.expenses, remote.expenses || []);
          if (remote.settings) {
            const localTime = localSnap.settings.updatedAt
              ? new Date(localSnap.settings.updatedAt).getTime()
              : 0;
            const remoteTime = remote.settings.updatedAt
              ? new Date(remote.settings.updatedAt).getTime()
              : 0;
            const shouldTakeRemote =
              !localSnap.settings.settingsDirty &&
              ((pullFirst && remoteTime > localTime) ||
                (!localSnap.settings.updatedAt &&
                  (remote.settings.ownerName || remote.settings.shopMobile || remoteTime > 0)));

            if (shouldTakeRemote) {
              mergedSettings = {
                ...mergedSettings,
                ...remote.settings,
                spreadsheetId,
                settingsDirty: false,
                openingBalances: {
                  ...mergedSettings.openingBalances,
                  ...(remote.settings.openingBalances || {}),
                },
              };
            }
          }
        }

        const pushedSettingsUpdatedAt = mergedSettings.updatedAt || '';
        const mergedSnapshot: AppSnapshot = {
          customers: mergedCustomers,
          powerAccounts: mergedAccounts,
          bills: mergedBills,
          collections: mergedCollections,
          officePayments: mergedPayments,
          expenses: mergedExpenses,
          pendingScans: localSnap.pendingScans,
          settings: { ...mergedSettings, settingsDirty: false },
        };

        const { syncedAt } = await pushSnapshotToSheets(token, spreadsheetId, mergedSnapshot);

        const markSynced = <T extends { syncStatus: any; lastSyncedAt?: string }>(items: T[]): T[] =>
          items.map((item) => ({ ...item, syncStatus: 'synced' as const, lastSyncedAt: syncedAt }));

        // Re-read IndexedDB so any record or settings saved while Google Sheets HTTP calls
        // were in flight is preserved and kept pending for the next auto-sync cycle.
        const latestLocal = await loadFullSnapshot();
        const mergePreservingLocal = <T extends { id: string; updatedAt: string; syncStatus: any; lastSyncedAt?: string }>(
          syncedItems: T[],
          currentItems: T[]
        ): T[] => {
          const syncedIds = new Map(syncedItems.map((i) => [i.id, i]));
          const result = mergeByUUID(currentItems, syncedItems);
          return result.map((item) => {
            const s = syncedIds.get(item.id);
            if (!s) return item; // newly created while sync was in flight
            if (item.syncStatus === 'pending' && item.updatedAt !== s.updatedAt) {
              return item; // edited while sync was in flight
            }
            return s;
          });
        };

        const finalCustomers = mergePreservingLocal(markSynced(mergedCustomers), latestLocal.customers);
        const finalAccounts = mergePreservingLocal(markSynced(mergedAccounts), latestLocal.powerAccounts);
        const finalBills = mergePreservingLocal(markSynced(mergedBills), latestLocal.bills);
        const finalCollections = mergePreservingLocal(markSynced(mergedCollections), latestLocal.collections);
        const finalPayments = mergePreservingLocal(markSynced(mergedPayments), latestLocal.officePayments);
        const finalExpenses = mergePreservingLocal(markSynced(mergedExpenses), latestLocal.expenses);

        const settingsChangedDuringSync =
          latestLocal.settings.settingsDirty &&
          (latestLocal.settings.updatedAt || '') !== pushedSettingsUpdatedAt;

        const finalSettings: AppSettings = settingsChangedDuringSync
          ? {
              ...latestLocal.settings,
              spreadsheetId,
              lastFullSyncAt: syncedAt,
            }
          : {
              ...mergedSettings,
              spreadsheetId,
              settingsDirty: false,
              lastFullSyncAt: syncedAt,
            };

        await Promise.all([
          putManyInStore('customers', finalCustomers),
          putManyInStore('powerAccounts', finalAccounts),
          putManyInStore('bills', finalBills),
          putManyInStore('collections', finalCollections),
          putManyInStore('officePayments', finalPayments),
          putManyInStore('expenses', finalExpenses),
          saveSettingsToIDB(finalSettings),
        ]);

        setCustomers(finalCustomers);
        setPowerAccounts(finalAccounts);
        setBills(finalBills);
        setCollections(finalCollections);
        setOfficePayments(finalPayments);
        setExpenses(finalExpenses);
        setSettings(finalSettings);

        if (!silent) {
          showToast(
            created
              ? 'বাংলায় নতুন Google Sheet ডেটাবেজ তৈরি ও সিঙ্ক সম্পন্ন হয়েছে।'
              : migratedToBangla
              ? 'পুরোনো ট্যাব মুছে বাংলায় ৪টি নতুন Google Sheet ট্যাব তৈরি ও সিঙ্ক হয়েছে।'
              : 'Google Sheets-এর সাথে সকল হিসাব সফলভাবে সিঙ্ক হয়েছে।'
          );
        }
        return true;
      } catch (err: unknown) {
        if (err instanceof AuthExpiredError) {
          clearAccessToken();
          setAccessToken(null);
          if (!silent) {
            showToast(
              'Google Sheets অনুমতি নবায়ন করতে আবার "সিঙ্ক" বাটনে ক্লিক করুন।',
              'info'
            );
          }
          return false;
        }
        const msg = err instanceof Error ? err.message : 'সিঙ্ক করতে সমস্যা হয়েছে।';
        setSyncError(msg);
        if (!silent) showToast(msg, 'error');
        return false;
      } finally {
        syncInFlightRef.current = false;
        setIsSyncing(false);
      }
    },
    [showToast]
  );

  const handleLogin = useCallback(async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      const email = result.user.email?.toLowerCase() || '';
      const currentSettings = await loadFullSnapshot().then((s) => s.settings);

      // Owner-only lock if user configured an allowed owner email
      if (
        currentSettings.allowedOwnerEmail &&
        currentSettings.allowedOwnerEmail.trim().toLowerCase() !== '' &&
        currentSettings.allowedOwnerEmail.trim().toLowerCase() !== email
      ) {
        await logout();
        setAuthNotice('এই অ্যাকাউন্টটি অনুমোদিত দোকানের মালিকের অ্যাকাউন্ট নয়।');
        return;
      }

      setUser(result.user);
      setAccessToken(result.accessToken);
      setNeedsAuth(false);

      // Initial sync with Google Sheets
      await syncWithToken(result.accessToken, false, true);
    } catch (err: unknown) {
      console.error('Login error:', err);
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setAuthNotice(
          `এই ডোমেইন (${host}) Firebase-এ অনুমোদিত নয়। Firebase Console → Authentication → Settings → Authorized domains-এ "${host}" যোগ করুন।`
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthNotice('ব্রাউজার পপ-আপ ব্লক করেছে। পপ-আপ অনুমতি দিয়ে আবার চেষ্টা করুন।');
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthNotice('লগইন উইন্ডোটি বন্ধ হয়ে গেছে। আবার "Google দিয়ে লগইন" বাটনে চাপ দিন।');
      } else if (code === 'auth/network-request-failed') {
        setAuthNotice('ইন্টারনেট সংযোগে সমস্যা হচ্ছে। নেটওয়ার্ক চেক করে আবার চেষ্টা করুন।');
      } else {
        setAuthNotice(
          `লগইন করা যায়নি${code ? ` (${code})` : ''}। অনুগ্রহ করে আবার চেষ্টা করুন।`
        );
      }
    } finally {
      setIsLoggingIn(false);
    }
  }, [syncWithToken]);

  const handleLogout = useCallback(async () => {
    await logout();
    setUser(null);
    setAccessToken(null);
    setNeedsAuth(true);
    showToast('আপনি সফলভাবে সাইন আউট করেছেন।', 'info');
  }, [showToast]);

  const ensureSheetsToken = useCallback(
    async (interactive: boolean): Promise<string | null> => {
      if (accessToken) return accessToken;
      if (!interactive) return null;
      try {
        const res = await googleSignIn();
        setUser(res.user);
        setAccessToken(res.accessToken);
        setNeedsAuth(false);
        return res.accessToken;
      } catch (err: unknown) {
        console.error('Sheets reconnect error:', err);
        showToast('Google Sheets অনুমতি নেওয়া যায়নি। আবার চেষ্টা করুন।', 'error');
        return null;
      }
    },
    [accessToken, showToast]
  );

  const syncNow = useCallback(
    async (silent = false) => {
      const token = await ensureSheetsToken(!silent);
      if (!token) return false;
      return syncWithToken(token, silent, false);
    },
    [ensureSheetsToken, syncWithToken]
  );

  const pullFromSheets = useCallback(async () => {
    const token = await ensureSheetsToken(true);
    if (!token) return false;
    return syncWithToken(token, false, true);
  }, [ensureSheetsToken, syncWithToken]);

  const resetAndRebuildSheet = useCallback(async () => {
    if (!navigator.onLine) {
      showToast('ইন্টারনেট সংযোগ নেই।', 'error');
      return false;
    }
    const token = await ensureSheetsToken(true);
    if (!token) return false;
    if (syncInFlightRef.current) return false;
    syncInFlightRef.current = true;
    setIsSyncing(true);
    setSyncError(null);
    try {
      const localSnap = await loadFullSnapshot();
      const { spreadsheetId, syncedAt } = await rebuildBanglaSpreadsheet(
        token,
        localSnap.settings.spreadsheetId || undefined,
        {
          ...localSnap,
          settings: { ...localSnap.settings, settingsDirty: false },
        }
      );

      const syncedCustomers = localSnap.customers.map((x) => ({
        ...x,
        syncStatus: 'synced' as const,
        lastSyncedAt: syncedAt,
      }));
      const syncedAccounts = localSnap.powerAccounts.map((x) => ({
        ...x,
        syncStatus: 'synced' as const,
        lastSyncedAt: syncedAt,
      }));
      const syncedBills = localSnap.bills.map((x) => ({
        ...x,
        syncStatus: 'synced' as const,
        lastSyncedAt: syncedAt,
      }));
      const updatedSettings: AppSettings = {
        ...localSnap.settings,
        spreadsheetId,
        settingsDirty: false,
        lastFullSyncAt: syncedAt,
      };

      await Promise.all([
        putManyInStore('customers', syncedCustomers),
        putManyInStore('powerAccounts', syncedAccounts),
        putManyInStore('bills', syncedBills),
        saveSettingsToIDB(updatedSettings),
      ]);

      setCustomers(syncedCustomers);
      setPowerAccounts(syncedAccounts);
      setBills(syncedBills);
      setSettings(updatedSettings);

      showToast('পুরোনো শিট মুছে বাংলায় ৪টি নতুন ট্যাব সফলভাবে তৈরি হয়েছে!');
      return true;
    } catch (err: unknown) {
      if (err instanceof AuthExpiredError) {
        clearAccessToken();
        setAccessToken(null);
        showToast(
          'Google Sheets অনুমতি নবায়ন করতে আবার বাটনে ক্লিক করুন।',
          'info'
        );
        return false;
      }
      const msg = err instanceof Error ? err.message : 'Google Sheet নতুন করে তৈরি করা যায়নি।';
      setSyncError(msg);
      showToast(msg, 'error');
      return false;
    } finally {
      syncInFlightRef.current = false;
      setIsSyncing(false);
    }
  }, [ensureSheetsToken, showToast]);

  // Auto-sync when internet comes back online
  const pendingSyncCount = useMemo(() => {
    return (
      customers.filter((x) => x.syncStatus === 'pending').length +
      powerAccounts.filter((x) => x.syncStatus === 'pending').length +
      bills.filter((x) => x.syncStatus === 'pending').length +
      collections.filter((x) => x.syncStatus === 'pending').length +
      officePayments.filter((x) => x.syncStatus === 'pending').length +
      expenses.filter((x) => x.syncStatus === 'pending').length +
      (settings.settingsDirty ? 1 : 0)
    );
  }, [customers, powerAccounts, bills, collections, officePayments, expenses, settings.settingsDirty]);

  useEffect(() => {
    if (isOnline && accessToken && settings.autoSyncOnOnline && pendingSyncCount > 0 && !isSyncing) {
      const t = window.setTimeout(() => {
        syncWithToken(accessToken, true, false);
      }, 2500);
      return () => window.clearTimeout(t);
    }
  }, [isOnline, accessToken, settings.autoSyncOnOnline, pendingSyncCount, isSyncing, syncWithToken]);

  const findDuplicateCustomers = useCallback(
    (smsAccountNumber: string, meterNumber: string): Customer[] => {
      const cleanSms = toEnglishDigits(smsAccountNumber || '').trim().toLowerCase();
      const cleanMeter = toEnglishDigits(meterNumber || '').trim().toLowerCase();
      if (!cleanSms && !cleanMeter) return [];

      const matchedIds = new Set<string>();
      for (const c of customers) {
        if (cleanSms && toEnglishDigits(c.smsAccountNumber || '').trim().toLowerCase() === cleanSms) {
          matchedIds.add(c.id);
        }
        if (cleanMeter && toEnglishDigits(c.meterNumber || '').trim().toLowerCase() === cleanMeter) {
          matchedIds.add(c.id);
        }
      }
      for (const pa of powerAccounts) {
        if (cleanSms && toEnglishDigits(pa.smsAccountNumber || '').trim().toLowerCase() === cleanSms) {
          matchedIds.add(pa.customerId);
        }
        if (cleanMeter && toEnglishDigits(pa.meterNumber || '').trim().toLowerCase() === cleanMeter) {
          matchedIds.add(pa.customerId);
        }
      }
      return customers.filter((c) => matchedIds.has(c.id));
    },
    [customers, powerAccounts]
  );

  const addCustomer = useCallback(
    async (data: {
      name: string;
      mobile: string;
      altMobile?: string;
      smsAccountNumber: string;
      meterNumber: string;
      consumerNumber: string;
      village: string;
      address: string;
      officeName: string;
      registrationDate?: string;
      note?: string;
      status?: Customer['status'];
    }) => {
      const now = new Date().toISOString();
      const customerId = generateUUID();
      const customer: Customer = {
        id: customerId,
        customerCode: nextCustomerCode(customers),
        name: data.name.trim(),
        mobile: toEnglishDigits(data.mobile.trim()),
        altMobile: data.altMobile ? toEnglishDigits(data.altMobile.trim()) : '',
        smsAccountNumber: toEnglishDigits(data.smsAccountNumber.trim()),
        meterNumber: toEnglishDigits(data.meterNumber.trim()),
        consumerNumber: toEnglishDigits(data.consumerNumber.trim()),
        village: data.village.trim(),
        address: data.address.trim(),
        officeName: data.officeName.trim() || settings.defaultOfficeName,
        registrationDate: data.registrationDate || getDhakaTodayISO(),
        note: data.note?.trim() || '',
        status: data.status || 'active',
        createdAt: now,
        updatedAt: now,
        syncStatus: 'pending',
      };

      const account: PowerAccount = {
        id: generateUUID(),
        customerId,
        smsAccountNumber: customer.smsAccountNumber,
        meterNumber: customer.meterNumber,
        consumerNumber: customer.consumerNumber,
        officeName: customer.officeName,
        label: 'প্রধান মিটার',
        isActive: true,
        createdAt: now,
        updatedAt: now,
        syncStatus: 'pending',
      };

      await Promise.all([putInStore('customers', customer), putInStore('powerAccounts', account)]);
      setCustomers((prev) => [customer, ...prev]);
      setPowerAccounts((prev) => [account, ...prev]);
      showToast(`গ্রাহক "${customer.name}" (${customer.customerCode}) সফলভাবে সংরক্ষিত হয়েছে।`);
      return customer;
    },
    [customers, settings.defaultOfficeName, showToast]
  );

  const updateCustomer = useCallback(
    async (id: string, patch: Partial<Customer>) => {
      const existing = customers.find((c) => c.id === id);
      if (!existing) return;
      const sanitizedPatch: Partial<Customer> = { ...patch };
      if (sanitizedPatch.name !== undefined) sanitizedPatch.name = sanitizedPatch.name.trim();
      if (sanitizedPatch.mobile !== undefined) sanitizedPatch.mobile = toEnglishDigits(sanitizedPatch.mobile.trim());
      if (sanitizedPatch.altMobile !== undefined) sanitizedPatch.altMobile = toEnglishDigits(sanitizedPatch.altMobile.trim());
      if (sanitizedPatch.smsAccountNumber !== undefined) {
        sanitizedPatch.smsAccountNumber = toEnglishDigits(sanitizedPatch.smsAccountNumber.trim());
      }
      if (sanitizedPatch.meterNumber !== undefined) {
        sanitizedPatch.meterNumber = toEnglishDigits(sanitizedPatch.meterNumber.trim());
      }
      const updated: Customer = {
        ...existing,
        ...sanitizedPatch,
        updatedAt: new Date().toISOString(),
        syncStatus: 'pending',
      };
      await putInStore('customers', updated);
      setCustomers((prev) => prev.map((c) => (c.id === id ? updated : c)));
      showToast('গ্রাহকের তথ্য আপডেট হয়েছে।');
    },
    [customers, showToast]
  );

  const archiveCustomer = useCallback(
    async (id: string) => {
      const existing = customers.find((c) => c.id === id);
      if (!existing) return;
      const updated: Customer = {
        ...existing,
        status: 'archived',
        updatedAt: new Date().toISOString(),
        syncStatus: 'pending',
      };
      await putInStore('customers', updated);
      setCustomers((prev) => prev.map((c) => (c.id === id ? updated : c)));
      showToast('গ্রাহককে নিরাপদে আর্কাইভ করা হয়েছে (আর্থিক ইতিহাস সংরক্ষিত আছে)।');
    },
    [customers, showToast]
  );

  const addPowerAccount = useCallback(
    async (data: {
      customerId: string;
      smsAccountNumber: string;
      meterNumber: string;
      consumerNumber: string;
      officeName: string;
      label?: string;
    }) => {
      const now = new Date().toISOString();
      const pa: PowerAccount = {
        id: generateUUID(),
        customerId: data.customerId,
        smsAccountNumber: toEnglishDigits(data.smsAccountNumber.trim()),
        meterNumber: toEnglishDigits(data.meterNumber.trim()),
        consumerNumber: toEnglishDigits(data.consumerNumber.trim()),
        officeName: data.officeName.trim() || settings.defaultOfficeName,
        label: data.label?.trim() || 'অতিরিক্ত মিটার',
        isActive: true,
        createdAt: now,
        updatedAt: now,
        syncStatus: 'pending',
      };
      await putInStore('powerAccounts', pa);
      setPowerAccounts((prev) => [...prev, pa]);
      showToast('নতুন বিদ্যুৎ অ্যাকাউন্ট/মিটার যুক্ত করা হয়েছে।');
      return pa;
    },
    [settings.defaultOfficeName, showToast]
  );

  const togglePowerAccountActive = useCallback(
    async (id: string) => {
      const existing = powerAccounts.find((p) => p.id === id);
      if (!existing) return;
      const updated: PowerAccount = {
        ...existing,
        isActive: !existing.isActive,
        updatedAt: new Date().toISOString(),
        syncStatus: 'pending',
      };
      await putInStore('powerAccounts', updated);
      setPowerAccounts((prev) => prev.map((p) => (p.id === id ? updated : p)));
    },
    [powerAccounts]
  );

  const uploadImageIfEnabled = useCallback(
    async (dataUrl: string, fileName: string): Promise<string | undefined> => {
      if (!settings.saveImagesToDrive || !accessToken || !navigator.onLine) return undefined;
      try {
        const folderId = await findOrCreateDriveFolder(accessToken, settings.driveFolderId || undefined);
        if (folderId !== settings.driveFolderId) {
          const latest = await loadFullSnapshot();
          const newSettings: AppSettings = { ...latest.settings, driveFolderId: folderId };
          setSettings(newSettings);
          await saveSettingsToIDB(newSettings);
        }
        return await uploadImageToDrive(accessToken, folderId, dataUrl, fileName);
      } catch (err) {
        console.error('Drive upload skipped:', err);
        return undefined;
      }
    },
    [settings, accessToken]
  );

  const addBill = useCallback(
    async (data: {
      customerId: string;
      powerAccountId: string;
      monthYear: string;
      billNumber?: string;
      billAmount: number;
      lateFee: number;
      serviceCharge: number;
      unitsUsed?: number | null;
      dueDate: string;
      comment?: string;
      billImageDataUrl?: string;
      billImageFileName?: string;
      allowRevision?: boolean;
      revisionNote?: string;
    }) => {
      const dup = bills.find(
        (b) =>
          b.powerAccountId === data.powerAccountId &&
          b.monthYear === data.monthYear &&
          b.officeStatus !== 'cancelled_or_revision'
      );
      if (dup && !data.allowRevision) {
        return {
          bill: dup,
          error: `এই মিটার/অ্যাকাউন্টের ${data.monthYear} মাসের বিল ইতিমধ্যেই (${dup.billCode}) যুক্ত আছে। সংশোধন করতে চাইলে আগের বিলটি এডিট করুন।`,
        };
      }

      const now = new Date().toISOString();
      let driveFileId: string | undefined;
      if (data.billImageDataUrl) {
        driveFileId = await uploadImageIfEnabled(
          data.billImageDataUrl,
          data.billImageFileName || `bill-${data.monthYear}-${Date.now()}.jpg`
        );
      }

      const totals = computeBillTotals({
        billAmount: roundMoney(data.billAmount),
        lateFee: roundMoney(data.lateFee),
        serviceCharge: roundMoney(data.serviceCharge),
        totalCollected: 0,
        advanceAdjusted: 0,
      });

      const bill: Bill = {
        id: generateUUID(),
        billCode: nextBillCode(data.monthYear, bills),
        customerId: data.customerId,
        powerAccountId: data.powerAccountId,
        monthYear: data.monthYear,
        billNumber: data.billNumber?.trim() || '',
        billAmount: roundMoney(data.billAmount),
        lateFee: roundMoney(data.lateFee),
        serviceCharge: roundMoney(data.serviceCharge),
        totalPayable: totals.totalPayable,
        totalCollected: 0,
        advanceAdjusted: 0,
        dueAmount: totals.dueAmount,
        unitsUsed: data.unitsUsed ?? null,
        dueDate: data.dueDate,
        collectionStatus: totals.collectionStatus,
        officeStatus: 'unpaid',
        officePaidAmount: 0,
        officePaymentCharge: 0,
        billImageDriveFileId: driveFileId,
        comment: data.comment?.trim() || '',
        isRevision: Boolean(data.allowRevision),
        revisionNote: data.revisionNote?.trim() || '',
        createdAt: now,
        updatedAt: now,
        syncStatus: 'pending',
      };

      await putInStore('bills', bill);
      setBills((prev) => [bill, ...prev]);
      showToast(`নতুন বিল (${bill.billCode}) সফলভাবে যুক্ত হয়েছে।`);
      return { bill };
    },
    [bills, showToast, uploadImageIfEnabled]
  );

  const updateBill = useCallback(
    async (id: string, patch: Partial<Bill>) => {
      const existing = bills.find((b) => b.id === id);
      if (!existing) return;
      const merged: Bill = { ...existing, ...patch };
      const totals = computeBillTotals({
        billAmount: merged.billAmount,
        lateFee: merged.lateFee,
        serviceCharge: merged.serviceCharge,
        totalCollected: merged.totalCollected,
        advanceAdjusted: merged.advanceAdjusted,
      });
      const updated: Bill = {
        ...merged,
        ...totals,
        updatedAt: new Date().toISOString(),
        syncStatus: 'pending',
      };
      await putInStore('bills', updated);
      setBills((prev) => prev.map((b) => (b.id === id ? updated : b)));
      showToast('বিলের তথ্য সফলভাবে সংশোধন করা হয়েছে।');
    },
    [bills, showToast]
  );

  const deleteOrCancelBill = useCallback(
    async (id: string, note: string) => {
      const existing = bills.find((b) => b.id === id);
      if (!existing) return;
      const updated: Bill = {
        ...existing,
        officeStatus: 'cancelled_or_revision',
        revisionNote: note || 'মালিক কর্তৃক বাতিল/সংশোধনের জন্য চিহ্নিত',
        updatedAt: new Date().toISOString(),
        syncStatus: 'pending',
      };
      await putInStore('bills', updated);
      setBills((prev) => prev.map((b) => (b.id === id ? updated : b)));
      showToast('বিলটি "বাতিল বা সংশোধন প্রয়োজন" হিসেবে চিহ্নিত হয়েছে।');
    },
    [bills, showToast]
  );

  const bulkAddBills = useCallback(
    async (
      rows: Array<{
        smsAccountNumber: string;
        meterNumber?: string;
        customerName?: string;
        mobile?: string;
        village?: string;
        officeName?: string;
        monthYear: string;
        billNumber?: string;
        billAmount: number;
        lateFee?: number;
        serviceCharge?: number;
        dueDate?: string;
        unitsUsed?: number | null;
        comment?: string;
      }>
    ) => {
      const now = new Date().toISOString();
      const newCustomers: Customer[] = [];
      const newAccounts: PowerAccount[] = [];
      const newBills: Bill[] = [];
      const currentCustomers = [...customers];
      const currentAccounts = [...powerAccounts];
      const currentBills = [...bills];

      let skipped = 0;

      for (const row of rows) {
        const sms = toEnglishDigits(row.smsAccountNumber || '').trim();
        const meter = toEnglishDigits(row.meterNumber || '').trim();
        if (!sms && !meter) {
          skipped++;
          continue;
        }
        if (!row.monthYear || !/^\d{4}-\d{2}$/.test(row.monthYear) || !(row.billAmount > 0)) {
          skipped++;
          continue;
        }

        let acc = currentAccounts.find(
          (a) =>
            (sms && toEnglishDigits(a.smsAccountNumber) === sms) ||
            (meter && toEnglishDigits(a.meterNumber) === meter)
        );
        let cust = acc ? currentCustomers.find((c) => c.id === acc!.customerId) : undefined;

        if (!cust) {
          cust = currentCustomers.find(
            (c) =>
              (sms && toEnglishDigits(c.smsAccountNumber) === sms) ||
              (meter && toEnglishDigits(c.meterNumber) === meter)
          );
        }

        if (!cust) {
          const cid = generateUUID();
          cust = {
            id: cid,
            customerCode: nextCustomerCode(currentCustomers),
            name: row.customerName?.trim() || `গ্রাহক ${sms || meter}`,
            mobile: toEnglishDigits(row.mobile || ''),
            altMobile: '',
            smsAccountNumber: sms,
            meterNumber: meter,
            consumerNumber: '',
            village: row.village?.trim() || '',
            address: row.village?.trim() || '',
            officeName: row.officeName?.trim() || settings.defaultOfficeName,
            registrationDate: getDhakaTodayISO(),
            note: 'Excel/CSV ইমপোর্ট থেকে তৈরি',
            status: 'active',
            createdAt: now,
            updatedAt: now,
            syncStatus: 'pending',
          };
          newCustomers.push(cust);
          currentCustomers.push(cust);
        }

        if (!acc) {
          acc = {
            id: generateUUID(),
            customerId: cust.id,
            smsAccountNumber: sms || cust.smsAccountNumber,
            meterNumber: meter || cust.meterNumber,
            consumerNumber: cust.consumerNumber,
            officeName: row.officeName?.trim() || cust.officeName || settings.defaultOfficeName,
            label: 'প্রধান মিটার',
            isActive: true,
            createdAt: now,
            updatedAt: now,
            syncStatus: 'pending',
          };
          newAccounts.push(acc);
          currentAccounts.push(acc);
        }

        const dup = currentBills.find(
          (b) =>
            b.powerAccountId === acc!.id &&
            b.monthYear === row.monthYear &&
            b.officeStatus !== 'cancelled_or_revision'
        );
        if (dup) {
          skipped++;
          continue;
        }

        const billAmount = roundMoney(row.billAmount);
        const lateFee = roundMoney(row.lateFee || 0);
        const serviceCharge = roundMoney(
          row.serviceCharge !== undefined ? row.serviceCharge : settings.defaultServiceCharge
        );
        const totals = computeBillTotals({
          billAmount,
          lateFee,
          serviceCharge,
          totalCollected: 0,
          advanceAdjusted: 0,
        });

        const b: Bill = {
          id: generateUUID(),
          billCode: nextBillCode(row.monthYear, currentBills),
          customerId: cust.id,
          powerAccountId: acc.id,
          monthYear: row.monthYear,
          billNumber: row.billNumber || '',
          billAmount,
          lateFee,
          serviceCharge,
          totalPayable: totals.totalPayable,
          totalCollected: 0,
          advanceAdjusted: 0,
          dueAmount: totals.dueAmount,
          unitsUsed: row.unitsUsed ?? null,
          dueDate: row.dueDate || `${row.monthYear}-25`,
          collectionStatus: totals.collectionStatus,
          officeStatus: 'unpaid',
          officePaidAmount: 0,
          officePaymentCharge: 0,
          comment: row.comment || 'Bulk Import',
          createdAt: now,
          updatedAt: now,
          syncStatus: 'pending',
        };
        newBills.push(b);
        currentBills.push(b);
      }

      if (newCustomers.length) await putManyInStore('customers', newCustomers);
      if (newAccounts.length) await putManyInStore('powerAccounts', newAccounts);
      if (newBills.length) await putManyInStore('bills', newBills);

      if (newCustomers.length) setCustomers((prev) => [...newCustomers, ...prev]);
      if (newAccounts.length) setPowerAccounts((prev) => [...newAccounts, ...prev]);
      if (newBills.length) setBills((prev) => [...newBills, ...prev]);

      showToast(`${newBills.length}টি বিল ইমপোর্ট হয়েছে (${skipped}টি বাদ পড়েছে)।`);
      return { added: newBills.length, skipped, createdCustomers: newCustomers.length };
    },
    [customers, powerAccounts, bills, settings.defaultOfficeName, settings.defaultServiceCharge, showToast]
  );

  const collectMoney = useCallback(
    async (input: CollectMoneyInput): Promise<CollectionEntry> => {
      const now = new Date().toISOString();
      const amountReceived = Math.max(0, roundMoney(input.amountReceived));
      const availableAdvance = getCustomerAdvanceBalance(input.customerId, collections);
      const advanceRequested = Math.min(availableAdvance, Math.max(0, roundMoney(input.advanceUsed || 0)));

      let appliedToBill = 0;
      let returnedChange = 0;
      let addedToAdvance = 0;
      let advanceAdjustedUsed = 0;

      if (input.billId) {
        const bill = bills.find((b) => b.id === input.billId);
        if (bill) {
          const currentDue = bill.dueAmount;
          advanceAdjustedUsed = Math.min(advanceRequested, currentDue);
          const remainingAfterAdv = roundMoney(currentDue - advanceAdjustedUsed);
          appliedToBill = Math.min(amountReceived, remainingAfterAdv);
          const excess = Math.max(0, roundMoney(amountReceived - appliedToBill));
          if (excess > 0) {
            if (input.keepExcessAsAdvance) {
              addedToAdvance = excess;
            } else {
              returnedChange = excess;
            }
          }

          const newTotalCollected = roundMoney(bill.totalCollected + appliedToBill);
          const newAdvanceAdjusted = roundMoney(bill.advanceAdjusted + advanceAdjustedUsed);
          const totals = computeBillTotals({
            billAmount: bill.billAmount,
            lateFee: bill.lateFee,
            serviceCharge: bill.serviceCharge,
            totalCollected: newTotalCollected,
            advanceAdjusted: newAdvanceAdjusted,
          });
          const updatedBill: Bill = {
            ...bill,
            totalCollected: newTotalCollected,
            advanceAdjusted: newAdvanceAdjusted,
            ...totals,
            updatedAt: now,
            syncStatus: 'pending',
          };
          await putInStore('bills', updatedBill);
          setBills((prev) => prev.map((b) => (b.id === bill.id ? updatedBill : b)));
        }
      } else {
        addedToAdvance = amountReceived;
      }

      const entry: CollectionEntry = {
        id: generateUUID(),
        receiptCode: nextReceiptCode(collections),
        customerId: input.customerId,
        billId: input.billId,
        amountReceived,
        appliedToBill,
        advanceAdjustedUsed,
        returnedChange,
        addedToAdvance,
        paymentMethod: input.paymentMethod,
        dateTime: input.dateTime || now,
        comment: input.comment?.trim() || '',
        type: input.billId ? 'collection' : 'advance_deposit',
        createdAt: now,
        updatedAt: now,
        syncStatus: 'pending',
      };

      await putInStore('collections', entry);
      setCollections((prev) => [entry, ...prev]);
      showToast(`টাকা সংগ্রহ সম্পন্ন হয়েছে। রসিদ নম্বর: ${entry.receiptCode}`);
      return entry;
    },
    [bills, collections, showToast]
  );

  const recordAdvanceDeposit = useCallback(
    async (customerId: string, amount: number, paymentMethod: PaymentMethod, comment?: string) => {
      return collectMoney({
        customerId,
        amountReceived: amount,
        keepExcessAsAdvance: true,
        paymentMethod,
        comment: comment || 'অগ্রিম জমা',
      });
    },
    [collectMoney]
  );

  const refundAdvance = useCallback(
    async (customerId: string, amount: number, paymentMethod: PaymentMethod, comment?: string) => {
      const now = new Date().toISOString();
      const entry: CollectionEntry = {
        id: generateUUID(),
        receiptCode: nextReceiptCode(collections),
        customerId,
        amountReceived: roundMoney(amount),
        appliedToBill: 0,
        advanceAdjustedUsed: 0,
        returnedChange: 0,
        addedToAdvance: 0,
        paymentMethod,
        dateTime: now,
        comment: comment?.trim() || 'অগ্রিম টাকা ফেরত',
        type: 'advance_refund',
        createdAt: now,
        updatedAt: now,
        syncStatus: 'pending',
      };
      await putInStore('collections', entry);
      setCollections((prev) => [entry, ...prev]);
      showToast(`অগ্রিম টাকা ফেরত রেকর্ড করা হয়েছে (${entry.receiptCode})।`);
      return entry;
    },
    [collections, showToast]
  );

  const recordOfficePayment = useCallback(
    async (input: OfficePaymentInput): Promise<{ ok: boolean; error?: string }> => {
      const bill = bills.find((b) => b.id === input.billId);
      if (!bill) return { ok: false, error: 'বিলটি খুঁজে পাওয়া যায়নি।' };
      if (bill.officeStatus === 'paid') {
        return { ok: false, error: 'এই বিলটি ইতিমধ্যেই বিদ্যুৎ অফিসে পরিশোধিত হিসেবে রেকর্ড করা হয়েছে!' };
      }

      const now = new Date().toISOString();
      let proofDriveFileId: string | undefined;
      if (input.proofImageDataUrl) {
        proofDriveFileId = await uploadImageIfEnabled(
          input.proofImageDataUrl,
          `proof-${bill.billCode}-${Date.now()}.jpg`
        );
      }

      const payment: OfficePaymentEntry = {
        id: generateUUID(),
        billId: bill.id,
        customerId: bill.customerId,
        amountPaid: roundMoney(input.amountPaid),
        paymentCharge: roundMoney(input.paymentCharge || 0),
        paymentMethod: input.paymentMethod,
        transactionId: input.transactionId.trim(),
        paidDate: input.paidDate,
        proofDriveFileId,
        comment: input.comment?.trim() || '',
        createdAt: now,
        updatedAt: now,
        syncStatus: 'pending',
      };

      const updatedBill: Bill = {
        ...bill,
        officeStatus: 'paid',
        officePaidAmount: payment.amountPaid,
        officePaidDate: payment.paidDate,
        officePaymentMethod: payment.paymentMethod,
        officeTransactionId: payment.transactionId,
        officePaymentCharge: payment.paymentCharge,
        officeProofDriveFileId: proofDriveFileId,
        updatedAt: now,
        syncStatus: 'pending',
      };

      await Promise.all([putInStore('officePayments', payment), putInStore('bills', updatedBill)]);
      setOfficePayments((prev) => [payment, ...prev]);
      setBills((prev) => prev.map((b) => (b.id === bill.id ? updatedBill : b)));
      showToast(`বিল (${bill.billCode}) পরিশোধের তথ্য সফলভাবে সংরক্ষিত হয়েছে।`);
      return { ok: true };
    },
    [bills, showToast, uploadImageIfEnabled]
  );

  const addExpense = useCallback(
    async (data: Omit<ExpenseEntry, 'id' | 'createdAt' | 'updatedAt' | 'syncStatus'>) => {
      const now = new Date().toISOString();
      const entry: ExpenseEntry = {
        ...data,
        id: generateUUID(),
        amount: roundMoney(data.amount),
        createdAt: now,
        updatedAt: now,
        syncStatus: 'pending',
      };
      await putInStore('expenses', entry);
      setExpenses((prev) => [entry, ...prev]);
      showToast('ব্যবসায়িক খরচ রেকর্ড করা হয়েছে।');
      return entry;
    },
    [showToast]
  );

  const deleteExpense = useCallback(
    async (id: string) => {
      await deleteFromStore('expenses', id);
      setExpenses((prev) => prev.filter((e) => e.id !== id));
      showToast('খরচের এন্ট্রি মুছে ফেলা হয়েছে।', 'info');
    },
    [showToast]
  );

  const addPendingScan = useCallback(async (scan: PendingScanRecord) => {
    await putInStore('pendingScans', scan);
    setPendingScans((prev) => [scan, ...prev]);
  }, []);

  const updatePendingScan = useCallback(
    async (id: string, patch: Partial<PendingScanRecord>) => {
      const existing = pendingScans.find((p) => p.id === id);
      if (!existing) return;
      const updated = { ...existing, ...patch, updatedAt: new Date().toISOString() };
      await putInStore('pendingScans', updated);
      setPendingScans((prev) => prev.map((p) => (p.id === id ? updated : p)));
    },
    [pendingScans]
  );

  const deletePendingScan = useCallback(async (id: string) => {
    await deleteFromStore('pendingScans', id);
    setPendingScans((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const now = new Date().toISOString();
      const latest = await loadFullSnapshot();
      const next: AppSettings = {
        ...latest.settings,
        ...patch,
        openingBalances: {
          ...latest.settings.openingBalances,
          ...(patch.openingBalances || {}),
        },
        updatedAt: now,
        settingsDirty: true,
      };
      await saveSettingsToIDB(next);
      setSettings(next);
      showToast('সেটিংস সংরক্ষিত হয়েছে।');
    },
    [showToast]
  );

  const toggleTheme = useCallback(async () => {
    const latest = await loadFullSnapshot();
    const nextTheme = latest.settings.theme === 'dark' ? 'light' : 'dark';
    const next: AppSettings = {
      ...latest.settings,
      theme: nextTheme as 'light' | 'dark',
    };
    await saveSettingsToIDB(next);
    setSettings(next);
  }, []);

  const exportSnapshot = useCallback((): AppSnapshot => {
    return {
      customers,
      powerAccounts,
      bills,
      collections,
      officePayments,
      expenses,
      pendingScans,
      settings,
    };
  }, [customers, powerAccounts, bills, collections, officePayments, expenses, pendingScans, settings]);

  const restoreFromBackup = useCallback(
    async (snapshot: Partial<AppSnapshot>) => {
      await replaceAllFromBackup(snapshot);
      await reloadFromIDB();
      showToast('ব্যাকআপ থেকে সকল তথ্য সফলভাবে রিস্টোর হয়েছে।');
    },
    [reloadFromIDB, showToast]
  );

  const clearLocalDatabase = useCallback(async () => {
    await clearAllLocalData();
    await reloadFromIDB();
    showToast('ডিভাইসের স্থানীয় ক্যাশ মুছে ফেলা হয়েছে।', 'info');
  }, [reloadFromIDB, showToast]);

  const value: AppContextValue = {
    activePage,
    setActivePage,
    selectedCustomerId,
    setSelectedCustomerId,
    selectedReceiptId,
    setSelectedReceiptId,
    selectedBillForAction,
    setSelectedBillForAction,

    user,
    accessToken,
    isCheckingAuth,
    needsAuth,
    isLoggingIn,
    authNotice,
    handleLogin,
    handleLogout,

    isLoadingData,
    customers,
    powerAccounts,
    bills,
    collections,
    officePayments,
    expenses,
    pendingScans,
    settings,

    isOnline,
    isSyncing,
    pendingSyncCount,
    syncError,
    syncNow,
    pullFromSheets,
    resetAndRebuildSheet,

    findDuplicateCustomers,
    addCustomer,
    updateCustomer,
    archiveCustomer,
    addPowerAccount,
    togglePowerAccountActive,

    addBill,
    updateBill,
    deleteOrCancelBill,
    bulkAddBills,

    collectMoney,
    recordAdvanceDeposit,
    refundAdvance,
    recordOfficePayment,

    addExpense,
    deleteExpense,

    addPendingScan,
    updatePendingScan,
    deletePendingScan,

    updateSettings,
    toggleTheme,
    restoreFromBackup,
    clearLocalDatabase,
    exportSnapshot,

    toasts,
    showToast,
    dismissToast,
    confirmState,
    confirm,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
