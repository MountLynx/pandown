import { useCallback, useEffect, useState } from "react";

export const MRU_KEY = "pandown-symbols-mru";
export const MRU_LIMIT = 10;

function readStoredMru(): string[] {
  try {
    const raw = localStorage.getItem(MRU_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is string => typeof v === "string")
      .slice(0, MRU_LIMIT);
  } catch {
    return [];
  }
}

/**
 * Most-recently-used symbol inserts (by insert string), deduped, newest
 * first, capped at MRU_LIMIT. Persisted to localStorage on every change.
 */
export function useSymbolMru() {
  const [mru, setMru] = useState<string[]>(readStoredMru);

  useEffect(() => {
    try {
      localStorage.setItem(MRU_KEY, JSON.stringify(mru));
    } catch {
      // Quota / private-mode failures must not break insertion.
    }
  }, [mru]);

  const recordInsert = useCallback((insert: string) => {
    setMru((prev) =>
      [insert, ...prev.filter((v) => v !== insert)].slice(0, MRU_LIMIT),
    );
  }, []);

  return { mru, recordInsert };
}
