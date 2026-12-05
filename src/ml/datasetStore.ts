import type { GestureSample, SerializedCnnModel } from './types.ts';

const DB_NAME = 'spidy_gesture_ml_db';
const DB_VERSION = 1;
const SAMPLES_STORE = 'samples';
const MODELS_STORE = 'models';
const ACTIVE_MODEL_KEY = 'active_temporal_1d_cnn';
const LEGACY_LOCALSTORAGE_KEY = 'spidy_gesture_dataset_v1';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(SAMPLES_STORE)) {
          db.createObjectStore(SAMPLES_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(MODELS_STORE)) {
          db.createObjectStore(MODELS_STORE, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function txPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Loads all persisted gesture samples from IndexedDB (migrating any legacy localStorage samples once).
 */
export async function loadPersistedSamples(): Promise<GestureSample[]> {
  const db = await openDb();
  if (!db) {
    try {
      const raw = localStorage.getItem(LEGACY_LOCALSTORAGE_KEY);
      return raw ? (JSON.parse(raw) as GestureSample[]) : [];
    } catch {
      return [];
    }
  }

  try {
    const tx = db.transaction(SAMPLES_STORE, 'readonly');
    const items = (await txPromise(tx.objectStore(SAMPLES_STORE).getAll())) as GestureSample[];

    // One-time migration from legacy localStorage if IndexedDB is empty
    if (items.length === 0) {
      const legacyRaw = localStorage.getItem(LEGACY_LOCALSTORAGE_KEY);
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw);
        if (Array.isArray(legacy) && legacy.length > 0) {
          await replacePersistedSamples(legacy as GestureSample[]);
          localStorage.removeItem(LEGACY_LOCALSTORAGE_KEY);
          return legacy as GestureSample[];
        }
      }
    }

    return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch {
    return [];
  } finally {
    db.close();
  }
}

export async function savePersistedSample(sample: GestureSample): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(SAMPLES_STORE, 'readwrite');
    tx.objectStore(SAMPLES_STORE).put(sample);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function deletePersistedSample(sampleId: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(SAMPLES_STORE, 'readwrite');
    tx.objectStore(SAMPLES_STORE).delete(sampleId);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function replacePersistedSamples(samples: GestureSample[]): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(SAMPLES_STORE, 'readwrite');
    const store = tx.objectStore(SAMPLES_STORE);
    store.clear();
    for (const s of samples) {
      store.put(s);
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function clearPersistedSamples(): Promise<void> {
  await replacePersistedSamples([]);
}

export async function savePersistedModel(model: SerializedCnnModel): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(MODELS_STORE, 'readwrite');
    tx.objectStore(MODELS_STORE).put({ key: ACTIVE_MODEL_KEY, model });
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function loadPersistedModel(): Promise<SerializedCnnModel | null> {
  const db = await openDb();
  if (!db) return null;
  try {
    const tx = db.transaction(MODELS_STORE, 'readonly');
    const rec = (await txPromise(tx.objectStore(MODELS_STORE).get(ACTIVE_MODEL_KEY))) as
      | { key: string; model: SerializedCnnModel }
      | undefined;
    return rec?.model ?? null;
  } catch {
    return null;
  } finally {
    db.close();
  }
}

export async function clearPersistedModel(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(MODELS_STORE, 'readwrite');
    tx.objectStore(MODELS_STORE).delete(ACTIVE_MODEL_KEY);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
