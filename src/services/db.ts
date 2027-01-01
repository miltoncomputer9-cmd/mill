import {
  AppSettings,
  AppSnapshot,
  Bill,
  CollectionEntry,
  Customer,
  DEFAULT_SETTINGS,
  ExpenseEntry,
  OfficePaymentEntry,
  PendingScanRecord,
  PowerAccount,
  SyncQueueItem,
} from '../types';

const DB_NAME = 'palli_bazar_bill_seba_db';
const DB_VERSION = 1;

export type StoreName =
  | 'customers'
  | 'powerAccounts'
  | 'bills'
  | 'collections'
  | 'officePayments'
  | 'expenses'
  | 'pendingScans'
  | 'syncQueue'
  | 'meta';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      const stores: StoreName[] = [
        'customers',
        'powerAccounts',
        'bills',
        'collections',
        'officePayments',
        'expenses',
        'pendingScans',
        'syncQueue',
        'meta',
      ];
      for (const s of stores) {
        if (!db.objectStoreNames.contains(s)) {
          db.createObjectStore(s, { keyPath: 'id' });
        }
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

export async function getAllFromStore<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

export async function putInStore<T extends { id: string }>(storeName: StoreName, value: T): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.put(value);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function putManyInStore<T extends { id: string }>(storeName: StoreName, values: T[]): Promise<void> {
  if (values.length === 0) return;
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const val of values) {
      store.put(val);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteFromStore(storeName: StoreName, id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function clearStore(storeName: StoreName): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function loadSettings(): Promise<AppSettings> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('meta', 'readonly');
    const req = tx.objectStore('meta').get('settings');
    req.onsuccess = () => {
      const result = req.result as { id: string; value: Partial<AppSettings> } | undefined;
      resolve({
        ...DEFAULT_SETTINGS,
        ...(result?.value || {}),
        openingBalances: {
          ...DEFAULT_SETTINGS.openingBalances,
          ...(result?.value?.openingBalances || {}),
        },
      });
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await putInStore('meta', { id: 'settings', value: settings });
}

export async function loadFullSnapshot(): Promise<AppSnapshot> {
  const [customers, powerAccounts, bills, collections, officePayments, expenses, pendingScans, settings] =
    await Promise.all([
      getAllFromStore<Customer>('customers'),
      getAllFromStore<PowerAccount>('powerAccounts'),
      getAllFromStore<Bill>('bills'),
      getAllFromStore<CollectionEntry>('collections'),
      getAllFromStore<OfficePaymentEntry>('officePayments'),
      getAllFromStore<ExpenseEntry>('expenses'),
      getAllFromStore<PendingScanRecord>('pendingScans'),
      loadSettings(),
    ]);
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
}

export async function loadSyncQueue(): Promise<SyncQueueItem[]> {
  return getAllFromStore<SyncQueueItem>('syncQueue');
}

export async function enqueueSyncItem(item: SyncQueueItem): Promise<void> {
  await putInStore('syncQueue', item);
}

export async function removeSyncItem(id: string): Promise<void> {
  await deleteFromStore('syncQueue', id);
}

export async function replaceAllFromBackup(snapshot: Partial<AppSnapshot>): Promise<void> {
  if (Array.isArray(snapshot.customers)) {
    await clearStore('customers');
    await putManyInStore('customers', snapshot.customers);
  }
  if (Array.isArray(snapshot.powerAccounts)) {
    await clearStore('powerAccounts');
    await putManyInStore('powerAccounts', snapshot.powerAccounts);
  }
  if (Array.isArray(snapshot.bills)) {
    await clearStore('bills');
    await putManyInStore('bills', snapshot.bills);
  }
  if (Array.isArray(snapshot.collections)) {
    await clearStore('collections');
    await putManyInStore('collections', snapshot.collections);
  }
  if (Array.isArray(snapshot.officePayments)) {
    await clearStore('officePayments');
    await putManyInStore('officePayments', snapshot.officePayments);
  }
  if (Array.isArray(snapshot.expenses)) {
    await clearStore('expenses');
    await putManyInStore('expenses', snapshot.expenses);
  }
  if (Array.isArray(snapshot.pendingScans)) {
    await clearStore('pendingScans');
    await putManyInStore('pendingScans', snapshot.pendingScans);
  }
  if (snapshot.settings) {
    await saveSettings({
      ...DEFAULT_SETTINGS,
      ...snapshot.settings,
      openingBalances: {
        ...DEFAULT_SETTINGS.openingBalances,
        ...(snapshot.settings.openingBalances || {}),
      },
    });
  }
}

export async function clearAllLocalData(): Promise<void> {
  const stores: StoreName[] = [
    'customers',
    'powerAccounts',
    'bills',
    'collections',
    'officePayments',
    'expenses',
    'pendingScans',
    'syncQueue',
  ];
  await Promise.all(stores.map((s) => clearStore(s)));
}
