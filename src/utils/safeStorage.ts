type StorageBlockedListener = (blocked: boolean) => void;

const listeners = new Set<StorageBlockedListener>();
let storageBlocked = false;

function notifyStorageBlocked(blocked: boolean) {
  if (storageBlocked === blocked) return;
  storageBlocked = blocked;
  listeners.forEach((listener) => {
    try {
      listener(blocked);
    } catch {
      // Ignore listener errors
    }
  });
}

export function isStorageBlocked(): boolean {
  return storageBlocked;
}

export function subscribeStorageBlocked(listener: StorageBlockedListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function probeStorageWritable(): boolean {
  if (typeof window === 'undefined') return true;
  const probeKey = '__gitstart_storage_probe__';
  try {
    const storage = window.localStorage;
    storage.setItem(probeKey, '1');
    const readBack = storage.getItem(probeKey);
    storage.removeItem(probeKey);
    const ok = readBack === '1';
    notifyStorageBlocked(!ok);
    return ok;
  } catch {
    notifyStorageBlocked(true);
    return false;
  }
}

export function safeLocalStorageGet(key: string): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeLocalStorageSet(
  key: string,
  value: string,
  options?: { trackFailure?: boolean }
): boolean {
  try {
    if (typeof window === 'undefined') return false;
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    if (options?.trackFailure !== false) {
      notifyStorageBlocked(true);
    }
    return false;
  }
}

export function safeLocalStorageRemove(key: string): boolean {
  try {
    if (typeof window === 'undefined') return false;
    window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function safeLocalStorageKeys(): string[] {
  try {
    if (typeof window === 'undefined') return [];
    const storage = window.localStorage;
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (typeof k === 'string') {
        keys.push(k);
      }
    }
    return keys;
  } catch {
    return [];
  }
}
