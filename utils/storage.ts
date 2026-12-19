import { scheduleIdleWork } from "@/utils/performance";

const memoryStore = new Map<string, string>();
const deferredWriteCancels = new Map<string, () => void>();

export interface PersistedEnvelope<T> {
  data: T;
  updatedAt: number;
}

function getNativeWebLocalStorage(): Storage | null {
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage;
    if (
      ls &&
      typeof ls.getItem === "function" &&
      typeof ls.setItem === "function"
    ) {
      return ls;
    }
  } catch {}
  return null;
}

export function getString(key: string): string | null {
  if (memoryStore.has(key)) {
    return memoryStore.get(key) ?? null;
  }
  const ls = getNativeWebLocalStorage();
  if (ls) {
    try {
      const value = ls.getItem(key);
      if (value !== null) {
        memoryStore.set(key, value);
        return value;
      }
    } catch {}
  }
  return null;
}

export function setString(key: string, value: string): void {
  memoryStore.set(key, value);
  const ls = getNativeWebLocalStorage();
  if (ls) {
    try {
      ls.setItem(key, value);
    } catch {}
  }
}

export function removeKey(key: string): void {
  const pendingCancel = deferredWriteCancels.get(key);
  if (pendingCancel) {
    pendingCancel();
    deferredWriteCancels.delete(key);
  }
  memoryStore.delete(key);
  const ls = getNativeWebLocalStorage();
  if (ls) {
    try {
      ls.removeItem(key);
    } catch {}
  }
}

export function getJson<T>(key: string): T | null {
  const raw = getString(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function setJson<T>(key: string, value: T): void {
  try {
    setString(key, JSON.stringify(value));
  } catch {}
}

export function setJsonDeferred<T>(key: string, value: T): void {
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    return;
  }

  memoryStore.set(key, serialized);

  const prevCancel = deferredWriteCancels.get(key);
  if (prevCancel) {
    prevCancel();
  }
  const cancel = scheduleIdleWork(() => {
    deferredWriteCancels.delete(key);
    const ls = getNativeWebLocalStorage();
    if (ls) {
      try {
        ls.setItem(key, serialized);
      } catch {}
    }
  }, 48);
  deferredWriteCancels.set(key, cancel);
}

export function getPersistedEnvelope<T>(
  key: string,
): PersistedEnvelope<T> | null {
  const parsed = getJson<unknown>(key);
  if (!parsed) return null;
  if (
    typeof parsed === "object" &&
    parsed !== null &&
    "data" in parsed &&
    "updatedAt" in parsed &&
    typeof (parsed as PersistedEnvelope<T>).updatedAt === "number"
  ) {
    return parsed as PersistedEnvelope<T>;
  }
  return { data: parsed as T, updatedAt: 0 };
}

export function setPersistedEnvelopeDeferred<T>(
  key: string,
  data: T,
  updatedAt: number = Date.now(),
): void {
  setJsonDeferred<PersistedEnvelope<T>>(key, { data, updatedAt });
}

export function clearMemoryStorage(): void {
  for (const cancel of deferredWriteCancels.values()) {
    cancel();
  }
  deferredWriteCancels.clear();
  memoryStore.clear();
}
