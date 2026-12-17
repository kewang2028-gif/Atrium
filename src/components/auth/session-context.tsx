"use client";

import { createContext, type ReactNode, useContext } from "react";
import type { PermissionCode } from "@/lib/auth/permissions";

interface ClientSession {
  organizationId: string;
  isSample: boolean;
  permissions: PermissionCode[];
  /** "assigned": the role reaches only properties the user manages. */
  propertyScope: "organization" | "assigned";
}

const SessionContext = createContext<ClientSession | null>(null);

/**
 * Exposes the active organization and the role's permissions to client
 * components so they can hide actions the user cannot take. This is a UI
 * convenience only; the database (RLS) and server actions enforce access.
 */
export function SessionProvider({ value, children }: { value: ClientSession; children: ReactNode }) {
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useClientSession(): ClientSession {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useClientSession must be used inside SessionProvider");
  return value;
}

export function useCan(permission: PermissionCode): boolean {
  return useContext(SessionContext)?.permissions.includes(permission) ?? false;
}

/** Returns a checker for several permissions in one component. */
export function usePermissions(): (permission: PermissionCode) => boolean {
  const permissions = useContext(SessionContext)?.permissions ?? [];
  return (permission) => permissions.includes(permission);
}
