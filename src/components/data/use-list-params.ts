"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";

/**
 * URL-backed list state for server-paginated tables. Changing a filter,
 * search or sort resets to page 1; the server re-renders the list.
 */
export function useListParams() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const get = useCallback((key: string) => searchParams.get(key), [searchParams]);

  const update = useCallback(
    (patch: Record<string, string | null>, keepPage = false) => {
      const p = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === "") p.delete(k);
        else p.set(k, v);
      }
      if (!keepPage && !("page" in patch)) p.delete("page");
      startTransition(() => router.replace(`${pathname}${p.size ? `?${p}` : ""}`, { scroll: false }));
    },
    [pathname, router, searchParams],
  );

  return { get, update, pending };
}

/**
 * Search box state that writes `q` to the URL after typing pauses. It writes
 * only when the typed text differs from the URL's current query, so mounting
 * (or React's development double-mount) never rewrites the URL, and a page or
 * sort change made meanwhile is not undone by a stale update.
 */
export function useDebouncedSearch(update: (patch: Record<string, string | null>) => void, current: string, delay = 300) {
  const [value, setValue] = useState(current);
  useEffect(() => {
    if (value.trim() === current.trim()) return;
    const t = setTimeout(() => update({ q: value.trim() || null }), delay);
    return () => clearTimeout(t);
  }, [value, current, update, delay]);
  return [value, setValue] as const;
}
