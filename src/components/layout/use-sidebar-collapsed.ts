"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Sidebar collapsed preference. A UI preference only (never business data),
 * persisted in localStorage and shared across components via an external
 * store so server and client render the same initial markup.
 */
const KEY = "atrium.sidebar.collapsed";
const EVENT = "atrium:sidebar";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(EVENT, callback);
  };
}

function getSnapshot() {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function getServerSnapshot() {
  return false;
}

export function useSidebarCollapsed() {
  const collapsed = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const setCollapsed = useCallback((next: boolean) => {
    try {
      window.localStorage.setItem(KEY, next ? "1" : "0");
    } catch {
      // Storage unavailable (private mode); the preference simply won't persist.
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [collapsed, setCollapsed] as const;
}
