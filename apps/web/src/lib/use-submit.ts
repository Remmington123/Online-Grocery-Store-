"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { errorMessage } from "./api-client";

/** Pending/error state for a form that calls the API and then refreshes the page's server data. */
export function useSubmit() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run<T>(fn: () => Promise<T>, after?: (r: T) => void) {
    setPending(true);
    setError(null);
    try {
      const r = await fn();
      after?.(r);
      router.refresh();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setPending(false);
    }
  }
  return { pending, error, run, router };
}

/** "$12.50" / "12.5" → 1250 minor units; NaN when not a number. */
export function toMinor(v: FormDataEntryValue | null) {
  const n = Number(String(v ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}
