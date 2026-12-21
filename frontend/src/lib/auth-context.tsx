"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  AUDIT_HARD_LOCKED_PERMISSIONS,
  type AuthSessionResponse,
  type AuthUserProfile,
  type PermissionKey,
} from "@kawan-lrs/shared";
import { apiFetch } from "./api-client";

const HARD_LOCKED_SET = new Set<string>(AUDIT_HARD_LOCKED_PERMISSIONS);

export interface AdminNavItemDefinition {
  readonly href: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly requiredAnyPermissions: readonly PermissionKey[];
}

export const ADMIN_NAV_ITEMS: readonly AdminNavItemDefinition[] = [
  {
    href: "/admin/dashboard",
    label: "Dashboard & CSI",
    shortLabel: "Dashboard",
    requiredAnyPermissions: ["dashboard.view"],
  },
  {
    href: "/admin/surveys",
    label: "Data Survei",
    shortLabel: "Survei",
    requiredAnyPermissions: ["survey.view", "survey.progress.view", "survey.import"],
  },
  {
    href: "/admin/complaints",
    label: "Keluhan & Kanban SLA",
    shortLabel: "Keluhan",
    requiredAnyPermissions: ["complaint.view"],
  },
  {
    href: "/admin/qr-links",
    label: "QR & Tautan Proyek",
    shortLabel: "QR Proyek",
    requiredAnyPermissions: ["qr.view"],
  },
  {
    href: "/admin/master-data",
    label: "Master Proyek & Personel",
    shortLabel: "Master Data",
    requiredAnyPermissions: ["master.view"],
  },
  {
    href: "/admin/settings",
    label: "Pengaturan & Notifikasi",
    shortLabel: "Pengaturan",
    requiredAnyPermissions: ["settings.notifications.manage", "settings.system.manage"],
  },
  {
    href: "/admin/rbac",
    label: "RBAC & Audit Trail",
    shortLabel: "RBAC & Audit",
    requiredAnyPermissions: ["rbac.roles.manage", "rbac.user_override.manage", "audit.view"],
  },
] as const;

/**
 * Sanitasi parameter `?redirect=` untuk mencegah Open Redirect:
 * Hanya mengizinkan path internal yang diawali `/admin/` dan bukan `/admin/login`.
 */
export function sanitizeAdminRedirect(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/admin/")) return null;
  if (trimmed.startsWith("//") || trimmed.includes("://") || trimmed.includes("\\")) return null;
  if (trimmed === "/admin/login" || trimmed.startsWith("/admin/login?")) return null;
  return trimmed;
}

export function getFirstPermittedAdminPath(permissions: readonly PermissionKey[]): string {
  const permSet = new Set<PermissionKey>(permissions);
  for (const item of ADMIN_NAV_ITEMS) {
    if (item.requiredAnyPermissions.some((key) => !HARD_LOCKED_SET.has(key) && permSet.has(key))) {
      return item.href;
    }
  }
  return "/admin/dashboard";
}

export function canAccessAdminPath(pathname: string, permissions: ReadonlySet<PermissionKey>): boolean {
  const matched = ADMIN_NAV_ITEMS.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );
  if (!matched) return true;
  return matched.requiredAnyPermissions.some((key) => !HARD_LOCKED_SET.has(key) && permissions.has(key));
}

export type AdminAuthStatus = "loading" | "authenticated" | "unauthenticated";

export interface AdminAuthContextValue {
  readonly status: AdminAuthStatus;
  readonly user: AuthUserProfile | null;
  readonly permissions: ReadonlySet<PermissionKey>;
  readonly hasPermission: (key: PermissionKey) => boolean;
  readonly hasAnyPermission: (keys: readonly PermissionKey[]) => boolean;
  readonly refreshSession: () => Promise<AuthSessionResponse | null>;
  readonly logout: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AdminAuthStatus>("loading");
  const [user, setUser] = useState<AuthUserProfile | null>(null);
  const [permissionList, setPermissionList] = useState<readonly PermissionKey[]>([]);

  const refreshSession = useCallback(async (): Promise<AuthSessionResponse | null> => {
    try {
      const session = await apiFetch<AuthSessionResponse>("/api/auth/me", { method: "GET" });
      setUser(session.user);
      setPermissionList(session.permissions);
      setStatus("authenticated");
      return session;
    } catch {
      setUser(null);
      setPermissionList([]);
      setStatus("unauthenticated");
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const session = await apiFetch<AuthSessionResponse>("/api/auth/me", { method: "GET" });
        if (!active) return;
        setUser(session.user);
        setPermissionList(session.permissions);
        setStatus("authenticated");
      } catch {
        if (!active) return;
        setUser(null);
        setPermissionList([]);
        setStatus("unauthenticated");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST", skipAuthRefresh: true });
    } catch {
      // Tetap bersihkan state sesi lokal walau server gagal merespons
    } finally {
      setUser(null);
      setPermissionList([]);
      setStatus("unauthenticated");
    }
  }, []);

  const permissions = useMemo(() => {
    const next = new Set<PermissionKey>(permissionList);
    for (const locked of AUDIT_HARD_LOCKED_PERMISSIONS) {
      next.delete(locked);
    }
    return next;
  }, [permissionList]);

  const hasPermission = useCallback(
    (key: PermissionKey) => !HARD_LOCKED_SET.has(key) && permissions.has(key),
    [permissions],
  );

  const hasAnyPermission = useCallback(
    (keys: readonly PermissionKey[]) => keys.some((k) => !HARD_LOCKED_SET.has(k) && permissions.has(k)),
    [permissions],
  );

  const value = useMemo<AdminAuthContextValue>(
    () => ({
      status,
      user,
      permissions,
      hasPermission,
      hasAnyPermission,
      refreshSession,
      logout,
    }),
    [status, user, permissions, hasPermission, hasAnyPermission, refreshSession, logout],
  );

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error("useAdminAuth harus digunakan di dalam AdminAuthProvider.");
  }
  return ctx;
}
