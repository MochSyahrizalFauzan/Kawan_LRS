"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type {
  PermissionKey,
  RbacPermissionItem,
  RbacRoleListItem,
  RbacUserListItem,
  UserOverridesResponse,
} from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import { useAdminAuth } from "@/lib/auth-context";
import {
  createUser,
  deleteUser,
  deleteUserOverride,
  fetchPermissions,
  fetchRoles,
  fetchUserOverrides,
  fetchUsers,
  resetUserPassword,
  updateUser,
  upsertUserOverride,
} from "./api";

const MODULE_LABELS: Record<string, string> = {
  "MOD-01": "Portal Publik",
  "MOD-02": "Dashboard & Analitik",
  "MOD-03": "Data Survei & CSI",
  "MOD-04": "Keluhan & SLA",
  "MOD-05": "QR & Tautan Proyek",
  "MOD-06": "Master Data",
  "MOD-07": "Pengaturan & Notifikasi",
  "MOD-08": "RBAC & Audit Trail",
};

export function UsersTab() {
  const { user: currentUser, hasPermission } = useAdminAuth();
  const canManageRoles = hasPermission("rbac.roles.manage");
  const canManageOverrides = hasPermission("rbac.user_override.manage");

  const [users, setUsers] = useState<RbacUserListItem[]>([]);
  const [roles, setRoles] = useState<RbacRoleListItem[]>([]);
  const [permissions, setPermissions] = useState<RbacPermissionItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [activeFilter, setActiveFilter] = useState<"" | "true" | "false">("");

  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Dialog refs (native <dialog> sesuai Modern Web Guidance)
  const userDialogRef = useRef<HTMLDialogElement>(null);
  const resetDialogRef = useRef<HTMLDialogElement>(null);
  const overrideDialogRef = useRef<HTMLDialogElement>(null);

  // Form Create/Edit User
  const [editingUser, setEditingUser] = useState<RbacUserListItem | null>(null);
  const [formUsername, setFormUsername] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formFullName, setFormFullName] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [formRoleId, setFormRoleId] = useState("");
  const [formUnit, setFormUnit] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formSubmitting, setFormSubmitting] = useState(false);

  // Form Reset Password
  const [resetTarget, setResetTarget] = useState<RbacUserListItem | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState("");

  // Override Dialog State
  const [overrideData, setOverrideData] = useState<UserOverridesResponse | null>(null);
  const [overrideReason, setOverrideReason] = useState("");
  const [overrideBusyKey, setOverrideBusyKey] = useState<string | null>(null);

  const internalRoles = useMemo(() => roles.filter((r) => r.isInternal), [roles]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [userRes, roleList, permList] = await Promise.all([
        fetchUsers({ search: search.trim() || undefined, roleId: roleFilter || undefined, isActive: activeFilter, page, pageSize: 15 }),
        fetchRoles(),
        fetchPermissions(),
      ]);
      setUsers([...userRes.items]);
      setTotal(userRes.total);
      setTotalPages(userRes.totalPages);
      setRoles(roleList);
      setPermissions(permList);
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal memuat daftar akun pengguna.",
      });
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, activeFilter, page]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchUsers({
        search: search.trim() || undefined,
        roleId: roleFilter || undefined,
        isActive: activeFilter,
        page,
        pageSize: 15,
      }),
      fetchRoles(),
      fetchPermissions(),
    ])
      .then(([userRes, roleList, permList]) => {
        if (cancelled) return;
        setUsers([...userRes.items]);
        setTotal(userRes.total);
        setTotalPages(userRes.totalPages);
        setRoles(roleList);
        setPermissions(permList);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setFeedback({
          type: "error",
          text: error instanceof ApiError ? error.message : "Gagal memuat daftar akun pengguna.",
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [search, roleFilter, activeFilter, page]);

  function openCreateDialog() {
    setEditingUser(null);
    setFormUsername("");
    setFormEmail("");
    setFormFullName("");
    setFormPassword("");
    setFormRoleId(internalRoles[0]?.id ?? "");
    setFormUnit("");
    setFormPhone("");
    setFeedback(null);
    userDialogRef.current?.showModal();
  }

  function openEditDialog(target: RbacUserListItem) {
    setEditingUser(target);
    setFormUsername(target.username);
    setFormEmail(target.email);
    setFormFullName(target.fullName);
    setFormPassword("");
    setFormRoleId(target.role.id);
    setFormUnit(target.unit ?? "");
    setFormPhone(target.phone ?? "");
    setFeedback(null);
    userDialogRef.current?.showModal();
  }

  async function handleUserFormSubmit(e: FormEvent) {
    e.preventDefault();
    setFormSubmitting(true);
    setFeedback(null);
    try {
      if (editingUser) {
        await updateUser(editingUser.id, {
          username: formUsername.trim(),
          email: formEmail.trim(),
          fullName: formFullName.trim(),
          roleId: formRoleId,
          unit: formUnit.trim() || null,
          phone: formPhone.trim() || null,
        });
        setFeedback({ type: "success", text: `Akun "${formUsername.trim()}" berhasil diperbarui.` });
      } else {
        await createUser({
          username: formUsername.trim(),
          email: formEmail.trim(),
          fullName: formFullName.trim(),
          password: formPassword,
          roleId: formRoleId,
          unit: formUnit.trim() || null,
          phone: formPhone.trim() || null,
          isActive: true,
        });
        setFeedback({ type: "success", text: `Akun internal "${formUsername.trim()}" berhasil dibuat.` });
      }
      userDialogRef.current?.close();
      await loadData();
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal menyimpan data akun.",
      });
    } finally {
      setFormSubmitting(false);
    }
  }

  async function handleToggleActive(target: RbacUserListItem) {
    setFeedback(null);
    try {
      await updateUser(target.id, { isActive: !target.isActive });
      setFeedback({
        type: "success",
        text: `Status akun "${target.username}" diubah menjadi ${!target.isActive ? "Aktif" : "Nonaktif"}.`,
      });
      await loadData();
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal mengubah status akun.",
      });
    }
  }

  async function handleDeleteUser(target: RbacUserListItem) {
    if (!window.confirm(`Hapus permanen akun "${target.fullName}" (${target.username})?`)) return;
    setFeedback(null);
    try {
      await deleteUser(target.id);
      setFeedback({ type: "success", text: `Akun "${target.username}" berhasil dihapus.` });
      await loadData();
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal menghapus akun.",
      });
    }
  }

  function openResetDialog(target: RbacUserListItem) {
    setResetTarget(target);
    setResetPasswordVal("");
    resetDialogRef.current?.showModal();
  }

  async function handleResetSubmit(e: FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    setFormSubmitting(true);
    try {
      const res = await resetUserPassword(resetTarget.id, resetPasswordVal);
      setFeedback({
        type: "success",
        text: `Kata sandi "${resetTarget.username}" direset (${res.sessionsRevoked} sesi aktif dicabut).`,
      });
      resetDialogRef.current?.close();
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal mereset kata sandi.",
      });
    } finally {
      setFormSubmitting(false);
    }
  }

  async function openOverrideDialog(target: RbacUserListItem) {
    setFeedback(null);
    setOverrideReason("");
    try {
      const data = await fetchUserOverrides(target.id);
      setOverrideData(data);
      overrideDialogRef.current?.showModal();
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal memuat override izin akun.",
      });
    }
  }

  async function handleSetOverride(permissionKey: PermissionKey, mode: "ALLOW" | "DENY" | "DEFAULT") {
    if (!overrideData) return;
    setOverrideBusyKey(permissionKey);
    try {
      const next =
        mode === "DEFAULT"
          ? await deleteUserOverride(overrideData.user.id, permissionKey)
          : await upsertUserOverride(overrideData.user.id, {
              permissionKey,
              allowed: mode === "ALLOW",
              reason: overrideReason.trim() || null,
            });
      setOverrideData(next);
      await loadData();
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal memperbarui override izin.",
      });
    } finally {
      setOverrideBusyKey(null);
    }
  }

  const permissionsByModule = useMemo(() => {
    const groups = new Map<string, RbacPermissionItem[]>();
    for (const p of permissions) {
      const list = groups.get(p.moduleCode) ?? [];
      list.push(p);
      groups.set(p.moduleCode, list);
    }
    return [...groups.entries()];
  }, [permissions]);

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          role="alert"
          className={[
            "rounded-xl border px-4 py-3 text-xs font-medium sm:text-sm",
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700",
          ].join(" ")}
        >
          {feedback.text}
        </div>
      )}

      {/* Bar Filter & Aksi */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--c-border-subtle)] bg-white p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Cari nama, email, username, unit..."
            aria-label="Cari akun pengguna"
            className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3 py-2 text-sm focus:border-[var(--c-lrs-blue)] focus:bg-white focus:outline-none sm:max-w-xs"
          />
          <select
            value={roleFilter}
            onChange={(e) => {
              setPage(1);
              setRoleFilter(e.target.value);
            }}
            aria-label="Filter peran"
            className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="">Semua Peran</option>
            {internalRoles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <select
            value={activeFilter}
            onChange={(e) => {
              setPage(1);
              setActiveFilter(e.target.value as "" | "true" | "false");
            }}
            aria-label="Filter status aktif"
            className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="">Semua Status</option>
            <option value="true">Aktif</option>
            <option value="false">Nonaktif</option>
          </select>
        </div>

        {canManageRoles && (
          <button
            type="button"
            onClick={openCreateDialog}
            className="min-h-[42px] shrink-0 rounded-xl bg-[var(--c-lrs-blue)] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[var(--c-lrs-blue-dark)]"
          >
            + Tambah Akun Internal
          </button>
        )}
      </div>

      {/* Tabel Responsif Desktop + Kartu Mobile */}
      <div className="overflow-hidden rounded-2xl border border-[var(--c-border-subtle)] bg-white shadow-2xs">
        <div
          tabIndex={0}
          role="region"
          aria-label="Daftar Akun Pengguna Internal"
          className="hidden overflow-x-auto md:block"
        >
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 uppercase">
                <th className="px-4 py-3">Pengguna</th>
                <th className="px-4 py-3">Peran &amp; Unit</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Override</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">
                    Memuat data akun internal...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">
                    Tidak ada akun yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{u.fullName}</div>
                      <div className="text-xs text-slate-500">
                        <span className="font-mono">{u.username}</span> · {u.email}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-bold text-[var(--c-lrs-blue)]">
                          {u.role.name}
                        </span>
                        {u.role.isSuperAdmin && (
                          <span className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                            Anti-Lockout
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">{u.unit ?? "-"}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={[
                          "inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold",
                          u.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700",
                        ].join(" ")}
                      >
                        {u.isActive ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                      {u.overrideCount > 0 ? (
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-bold text-indigo-700">
                          {u.overrideCount} izin
                        </span>
                      ) : (
                        <span className="text-slate-400">Default</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        {canManageOverrides && (
                          <button
                            type="button"
                            onClick={() => openOverrideDialog(u)}
                            className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                          >
                            Override
                          </button>
                        )}
                        {canManageRoles && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditDialog(u)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              Ubah
                            </button>
                            <button
                              type="button"
                              onClick={() => openResetDialog(u)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              Reset Sandi
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(u)}
                              className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                            >
                              {u.isActive ? "Nonaktifkan" : "Aktifkan"}
                            </button>
                            {u.id !== currentUser?.id && (
                              <button
                                type="button"
                                onClick={() => handleDeleteUser(u)}
                                className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                Hapus
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Tampilan Kartu Mobile (< md) */}
        <div className="divide-y divide-slate-100 md:hidden">
          {loading ? (
            <p className="p-4 text-center text-sm text-slate-500">Memuat data akun internal...</p>
          ) : users.length === 0 ? (
            <p className="p-4 text-center text-sm text-slate-500">Tidak ada akun yang cocok.</p>
          ) : (
            users.map((u) => (
              <div key={u.id} className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">{u.fullName}</p>
                    <p className="truncate text-xs text-slate-500">{u.email}</p>
                  </div>
                  <span
                    className={[
                      "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold",
                      u.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700",
                    ].join(" ")}
                  >
                    {u.isActive ? "Aktif" : "Nonaktif"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="rounded border border-blue-200 bg-blue-50 px-2 py-0.5 font-bold text-[var(--c-lrs-blue)]">
                    {u.role.name}
                  </span>
                  {u.role.isSuperAdmin && (
                    <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                      Anti-Lockout
                    </span>
                  )}
                  <span className="text-slate-500">Override: {u.overrideCount}</span>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {canManageOverrides && (
                    <button
                      type="button"
                      onClick={() => openOverrideDialog(u)}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700"
                    >
                      Override
                    </button>
                  )}
                  {canManageRoles && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditDialog(u)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                      >
                        Ubah
                      </button>
                      <button
                        type="button"
                        onClick={() => openResetDialog(u)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                      >
                        Reset Sandi
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleActive(u)}
                        className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800"
                      >
                        {u.isActive ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Paginasi */}
        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-600">
          <span className="tabular-nums">Total {total} akun internal</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold disabled:opacity-40"
            >
              Prev
            </button>
            <span className="tabular-nums">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Native <dialog>: Tambah / Edit User */}
      <dialog
        ref={userDialogRef}
        aria-labelledby="user-dialog-title"
        className="m-auto w-[min(94vw,480px)] rounded-2xl border border-slate-200 bg-white p-0 shadow-xl"
      >
        <div className="kawan-light-rail w-full" />
        <form onSubmit={handleUserFormSubmit} className="space-y-3.5 p-6">
          <div className="flex items-center justify-between">
            <h1 id="user-dialog-title" className="text-lg font-bold text-slate-900">
              {editingUser ? "Ubah Akun Internal" : "Tambah Akun Internal"}
            </h1>
            <button
              type="button"
              onClick={() => userDialogRef.current?.close()}
              aria-label="Tutup dialog"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              ✕
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="u-username" className="mb-1 block text-xs font-semibold text-slate-700">
                Username
              </label>
              <input
                id="u-username"
                required
                value={formUsername}
                onChange={(e) => setFormUsername(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="u-email" className="mb-1 block text-xs font-semibold text-slate-700">
                Email Korporat
              </label>
              <input
                id="u-email"
                type="email"
                required
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="u-fullname" className="mb-1 block text-xs font-semibold text-slate-700">
              Nama Lengkap
            </label>
            <input
              id="u-fullname"
              required
              value={formFullName}
              onChange={(e) => setFormFullName(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-sm"
            />
          </div>

          {!editingUser && (
            <div>
              <label htmlFor="u-password" className="mb-1 block text-xs font-semibold text-slate-700">
                Kata Sandi Awal (min. 8 karakter)
              </label>
              <input
                id="u-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={formPassword}
                onChange={(e) => setFormPassword(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
          )}

          <div>
            <label htmlFor="u-role" className="mb-1 block text-xs font-semibold text-slate-700">
              Peran Internal
            </label>
            <select
              id="u-role"
              required
              value={formRoleId}
              onChange={(e) => setFormRoleId(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
            >
              {internalRoles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.code})
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="u-unit" className="mb-1 block text-xs font-semibold text-slate-700">
                Unit / Divisi
              </label>
              <input
                id="u-unit"
                value={formUnit}
                onChange={(e) => setFormUnit(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="u-phone" className="mb-1 block text-xs font-semibold text-slate-700">
                No. Telepon / WA
              </label>
              <input
                id="u-phone"
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                className="min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => userDialogRef.current?.close()}
              className="min-h-[40px] rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={formSubmitting}
              className="min-h-[40px] rounded-xl bg-[var(--c-lrs-blue)] px-4 text-xs font-bold text-white hover:bg-[var(--c-lrs-blue-dark)] disabled:opacity-60"
            >
              {formSubmitting ? "Menyimpan..." : "Simpan Akun"}
            </button>
          </div>
        </form>
      </dialog>

      {/* Native <dialog>: Reset Kata Sandi */}
      <dialog
        ref={resetDialogRef}
        aria-labelledby="reset-dialog-title"
        className="m-auto w-[min(94vw,420px)] rounded-2xl border border-slate-200 bg-white p-0 shadow-xl"
      >
        <div className="kawan-light-rail w-full" />
        <form onSubmit={handleResetSubmit} className="space-y-4 p-6">
          <h1 id="reset-dialog-title" className="text-lg font-bold text-slate-900">
            Reset Kata Sandi
          </h1>
          <p className="text-xs text-slate-600">
            Reset sandi untuk <strong>{resetTarget?.fullName}</strong> ({resetTarget?.username}). Seluruh sesi refresh
            token aktif akun ini akan otomatis dicabut.
          </p>
          <div>
            <label htmlFor="reset-pwd-input" className="mb-1 block text-xs font-semibold text-slate-700">
              Kata Sandi Baru (min. 8 karakter)
            </label>
            <input
              id="reset-pwd-input"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={resetPasswordVal}
              onChange={(e) => setResetPasswordVal(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => resetDialogRef.current?.close()}
              className="min-h-[40px] rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={formSubmitting}
              className="min-h-[40px] rounded-xl bg-[var(--c-lrs-blue)] px-4 text-xs font-bold text-white disabled:opacity-60"
            >
              Simpan Sandi Baru
            </button>
          </div>
        </form>
      </dialog>

      {/* Native <dialog>: Override Izin Per-User */}
      <dialog
        ref={overrideDialogRef}
        aria-labelledby="override-dialog-title"
        className="m-auto max-h-[88dvh] w-[min(96vw,780px)] overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 shadow-xl"
      >
        <div className="kawan-light-rail w-full" />
        <div className="flex max-h-[calc(88dvh-3px)] flex-col">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
            <div>
              <h1 id="override-dialog-title" className="text-lg font-bold text-slate-900">
                Override Izin Per-User — {overrideData?.user.fullName}
              </h1>
              <p className="mt-0.5 text-xs text-slate-500">
                Peran induk: <strong>{overrideData?.user.role.name}</strong> · Izin <code>survey.delete</code>{" "}
                terkunci permanen (Audit Hard-Lock).
              </p>
            </div>
            <button
              type="button"
              onClick={() => overrideDialogRef.current?.close()}
              aria-label="Tutup dialog override"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              ✕
            </button>
          </div>

          <div className="border-b border-slate-100 bg-slate-50/70 px-6 py-3">
            <label htmlFor="override-reason" className="mb-1 block text-xs font-semibold text-slate-700">
              Alasan Override (dicatat di Audit Trail)
            </label>
            <input
              id="override-reason"
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="Contoh: Penugasan sementara audit proyek Triwulan II"
              className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
            />
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
            {overrideData &&
              permissionsByModule.map(([modCode, modPerms]) => (
                <div key={modCode} className="rounded-xl border border-slate-200">
                  <div className="border-b border-slate-100 bg-slate-50 px-3.5 py-2 text-xs font-bold text-[var(--c-lrs-blue)]">
                    {modCode} · {MODULE_LABELS[modCode] ?? modCode}
                  </div>
                  <div className="divide-y divide-slate-100">
                    {modPerms.map((perm) => {
                      const roleHas = overrideData.rolePermissions.includes(perm.key);
                      const overrideEntry = overrideData.overrides.find((o) => o.permissionKey === perm.key);
                      const effective = overrideData.effectivePermissions.includes(perm.key);
                      const busy = overrideBusyKey === perm.key;

                      return (
                        <div
                          key={perm.key}
                          className="flex flex-col gap-2 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <code className="text-xs font-bold text-slate-800">{perm.key}</code>
                              <span
                                className={[
                                  "rounded px-1.5 py-0.5 text-[10px] font-bold",
                                  effective ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500",
                                ].join(" ")}
                              >
                                {effective ? "Efektif: IZIN" : "Efektif: TOLAK"}
                              </span>
                              {roleHas && (
                                <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                                  Default Peran
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-slate-500">{perm.label}</p>
                          </div>

                          {perm.isAuditHardLocked ? (
                            <span className="shrink-0 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700">
                              🔒 Audit Hard-Lock
                            </span>
                          ) : (
                            <div className="inline-flex shrink-0 gap-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSetOverride(perm.key, "DEFAULT")}
                                className={[
                                  "rounded-lg border px-2 py-1 text-[11px] font-semibold",
                                  !overrideEntry
                                    ? "border-slate-700 bg-slate-800 text-white"
                                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                                ].join(" ")}
                              >
                                Default
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSetOverride(perm.key, "ALLOW")}
                                className={[
                                  "rounded-lg border px-2 py-1 text-[11px] font-semibold",
                                  overrideEntry?.allowed === true
                                    ? "border-emerald-600 bg-emerald-600 text-white"
                                    : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100",
                                ].join(" ")}
                              >
                                Allow
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSetOverride(perm.key, "DENY")}
                                className={[
                                  "rounded-lg border px-2 py-1 text-[11px] font-semibold",
                                  overrideEntry?.allowed === false
                                    ? "border-rose-600 bg-rose-600 text-white"
                                    : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100",
                                ].join(" ")}
                              >
                                Deny
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
          </div>

          <div className="flex justify-end border-t border-slate-100 px-6 py-3">
            <button
              type="button"
              onClick={() => overrideDialogRef.current?.close()}
              className="min-h-[40px] rounded-xl bg-slate-900 px-4 text-xs font-bold text-white"
            >
              Selesai
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
