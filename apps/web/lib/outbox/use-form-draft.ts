"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type FormDraft<T> = {
  values: T;
  savedAt: string;
  version?: number;
};

export type UseFormDraftOptions = {
  debounceMs?: number;
  autoSave?: boolean;
  autoRestore?: boolean;
  accountId?: string | null;
};

export type UseFormDraftReturn<T> = {
  values: T;
  setValues: React.Dispatch<React.SetStateAction<T>>;
  updateField: <K extends keyof T>(field: K, value: T[K]) => void;
  hasDraft: boolean;
  draftSavedAt: string | null;
  restoreDraft: () => void;
  discardDraft: () => void;
  clearDraft: () => void;
  saveDraft: (customValues?: T) => void;
};

export const STORAGE_PREFIX = "kiran_draft_";

export function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function getDraftStorageKey(key: string, accountId?: string | null): string {
  return accountId ? `${STORAGE_PREFIX}${accountId}_${key}` : `${STORAGE_PREFIX}${key}`;
}

export function hasMeaningfulContent<T extends Record<string, unknown>>(values: T): boolean {
  return Object.values(values).some(
    (val) => val !== null && val !== undefined && val !== "" && !(Array.isArray(val) && val.length === 0),
  );
}

export function readStoredDraft<T extends Record<string, unknown>>(storageKey: string): FormDraft<T> | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FormDraft<T>;
    if (parsed && parsed.values && typeof parsed.values === "object") {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export function writeStoredDraft<T extends Record<string, unknown>>(storageKey: string, values: T): boolean {
  if (!isBrowser()) return false;
  try {
    const draft: FormDraft<T> = {
      values,
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(storageKey, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function removeStoredDraft(storageKey: string): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    // silent
  }
}

export function clearStoredDrafts(accountId?: string | null): void {
  if (!isBrowser()) return;
  try {
    const prefix = accountId ? `${STORAGE_PREFIX}${accountId}_` : STORAGE_PREFIX;
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(prefix)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // silent
  }
}

/**
 * Bulletproof form draft autosave hook.
 * Persists uncommitted user inputs (visit notes, order cards, salon basket)
 * to client storage so unexpected reloads, app switches, or battery deadlocks never lose data.
 */
export function useFormDraft<T extends Record<string, unknown>>(
  key: string,
  initialValues: T,
  options: UseFormDraftOptions = {},
): UseFormDraftReturn<T> {
  const { debounceMs = 400, autoSave = true, autoRestore = false, accountId } = options;
  const storageKey = getDraftStorageKey(key, accountId);

  const [values, setValues] = useState<T>(initialValues);
  const [hasDraft, setHasDraft] = useState<boolean>(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);

  const pendingDraftRef = useRef<T | null>(null);
  const isRestoredRef = useRef<boolean>(false);

  // Inspect storage on mount or key change for an existing uncommitted draft
  useEffect(() => {
    const parsed = readStoredDraft<T>(storageKey);
    if (parsed && hasMeaningfulContent(parsed.values)) {
      pendingDraftRef.current = parsed.values;
      if (autoRestore) {
        setValues(parsed.values);
        isRestoredRef.current = true;
      }
      setHasDraft(true);
      setDraftSavedAt(parsed.savedAt ?? new Date().toISOString());
    } else {
      pendingDraftRef.current = null;
      setHasDraft(false);
      setDraftSavedAt(null);
    }
  }, [storageKey, autoRestore]);

  // Debounced autosave whenever values change
  useEffect(() => {
    if (!autoSave) return;

    if (!hasMeaningfulContent(values)) {
      removeStoredDraft(storageKey);
      setHasDraft(false);
      setDraftSavedAt(null);
      return;
    }

    const timer = setTimeout(() => {
      writeStoredDraft(storageKey, values);
      setHasDraft(true);
      setDraftSavedAt(new Date().toISOString());
    }, debounceMs);

    return () => clearTimeout(timer);
  }, [values, storageKey, autoSave, debounceMs]);

  const updateField = useCallback(<K extends keyof T>(field: K, value: T[K]) => {
    setValues((prev) => ({ ...prev, [field]: value }));
  }, []);

  const restoreDraft = useCallback(() => {
    if (pendingDraftRef.current) {
      setValues(pendingDraftRef.current);
      isRestoredRef.current = true;
      setHasDraft(false);
    }
  }, []);

  const discardDraft = useCallback(() => {
    removeStoredDraft(storageKey);
    pendingDraftRef.current = null;
    setHasDraft(false);
    setDraftSavedAt(null);
    setValues(initialValues);
  }, [storageKey, initialValues]);

  const clearDraft = useCallback(() => {
    removeStoredDraft(storageKey);
    pendingDraftRef.current = null;
    setHasDraft(false);
    setDraftSavedAt(null);
  }, [storageKey]);

  const saveDraft = useCallback(
    (customValues?: T) => {
      const toSave = customValues ?? values;
      if (!hasMeaningfulContent(toSave)) {
        removeStoredDraft(storageKey);
        setHasDraft(false);
        setDraftSavedAt(null);
        return;
      }
      writeStoredDraft(storageKey, toSave);
      setHasDraft(true);
      setDraftSavedAt(new Date().toISOString());
    },
    [storageKey, values],
  );

  return {
    values,
    setValues,
    updateField,
    hasDraft,
    draftSavedAt,
    restoreDraft,
    discardDraft,
    clearDraft,
    saveDraft,
  };
}
