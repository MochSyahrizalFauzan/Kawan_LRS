import type { ReactNode } from "react";
import { AdminProtectedShell } from "@/components/admin/AdminProtectedShell";

/**
 * Layout terproteksi untuk seluruh halaman internal Portal Admin (`/admin/(protected)/**`).
 * Memverifikasi sesi `/api/auth/me`, menerapkan Focus Mode sidebar, dan guard izin RBAC.
 */
export default function AdminProtectedLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return <AdminProtectedShell>{children}</AdminProtectedShell>;
}
