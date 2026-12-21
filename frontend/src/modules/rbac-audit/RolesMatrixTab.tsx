"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { PermissionKey, RbacPermissionItem, RbacRoleListItem } from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import { useAdminAuth } from "@/lib/auth-context";
import { createRole, deleteRole, fetchPermissions, fetchRoles, updateRolePermissions } from "./api";

const MODULE_LABELS: Record<string, string> = {
  "MOD-01": "Portal Publik",
  "MOD-02": "Dashboard & Analitik",
  "MOD-03": "Data Survei & CSI",
  "MOD-04": "Keluhan & Kanban SLA",
  "MOD-05": "QR Code & Tautan Proyek",
  "MOD-06": "Master Data Proyek & Personel",
  "MOD-07": "Pengaturan & Notifikasi",
  "MOD-08": "RBAC & Audit Trail",
};

const CRITICAL_SUPER_ADMIN_KEYS = new Set<string>(["rbac.roles.manage", "rbac.user_override.manage"]);

export function RolesMatrixTab() {
  const { hasPermission, refreshSession } = useAdminAuth();
  const canManageRoles = hasPermission("rbac.roles.manage");

  const [roles, setRoles] = useState<RbacRoleListItem[]>([]);
  const [permissions, setPermissions] = useState<RbacPermissionItem[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>("");
  const [draftKeys, setDraftKeys] = useState<Set<PermissionKey>>(new Set());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const createDialogRef = useRef<HTMLDialogElement>(null);
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newUnit, setNewUnit] = useState("");
  const [newDesc, setNewDesc] = useState("");

  const loadData = useCallback(async (preferredRoleId?: string) => {
    setLoading(true);
    try {
      const [roleList, permList] = await Promise.all([fetchRoles(), fetchPermissions()]);
      setRoles(roleList);
      setPermissions(permList);

      const targetRole =
        roleList.find((r) => r.id === (preferredRoleId || selectedRoleId)) ?? roleList[0] ?? null;
      if (targetRole) {
        setSelectedRoleId(targetRole.id);
        setDraftKeys(new Set(targetRole.permissionKeys));
      }
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal memuat peran dan matriks izin.",
      });
    } finally {
      setLoading(false);
    }
  }, [selectedRoleId]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchRoles(), fetchPermissions()])
      .then(([roleList, permList]) => {
        if (cancelled) return;
        setRoles(roleList);
        setPermissions(permList);
        const firstRole = roleList[0] ?? null;
        if (firstRole) {
          setSelectedRoleId(firstRole.id);
          setDraftKeys(new Set(firstRole.permissionKeys));
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setFeedback({
          type: "error",
          text: error instanceof ApiError ? error.message : "Gagal memuat peran dan matriks izin.",
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? null,
    [roles, selectedRoleId],
  );

  const permissionsByModule = useMemo(() => {
    const groups = new Map<string, RbacPermissionItem[]>();
    for (const p of permissions) {
      const arr = groups.get(p.moduleCode) ?? [];
      arr.push(p);
      groups.set(p.moduleCode, arr);
    }
    return [...groups.entries()];
  }, [permissions]);

  const isDirty = useMemo(() => {
    if (!selectedRole) return false;
    if (draftKeys.size !== selectedRole.permissionKeys.length) return true;
    return selectedRole.permissionKeys.some((k) => !draftKeys.has(k));
  }, [selectedRole, draftKeys]);

  function handleSelectRole(role: RbacRoleListItem) {
    setSelectedRoleId(role.id);
    setDraftKeys(new Set(role.permissionKeys));
    setFeedback(null);
  }

  function togglePermission(perm: RbacPermissionItem) {
    if (!canManageRoles || perm.isAuditHardLocked) return;
    setDraftKeys((prev) => {
      const next = new Set(prev);
      if (next.has(perm.key)) {
        next.delete(perm.key);
      } else {
        next.add(perm.key);
      }
      return next;
    });
  }

  async function handleSaveMatrix() {
    if (!selectedRole) return;
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await updateRolePermissions(selectedRole.id, [...draftKeys]);
      setRoles((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setDraftKeys(new Set(updated.permissionKeys));
      await refreshSession();
      setFeedback({
        type: "success",
        text: `Matriks izin peran "${updated.name}" (${updated.permissionKeys.length} izin aktif) berhasil disimpan.`,
      });
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal menyimpan matriks izin.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateRole(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const created = await createRole({
        code: newCode.trim().toUpperCase(),
        name: newName.trim(),
        unit: newUnit.trim() || null,
        description: newDesc.trim() || null,
        isInternal: true,
        permissionKeys: ["dashboard.view"],
      });
      createDialogRef.current?.close();
      setNewCode("");
      setNewName("");
      setNewUnit("");
      setNewDesc("");
      setFeedback({ type: "success", text: `Peran custom "${created.name}" (${created.code}) berhasil dibuat.` });
      await loadData(created.id);
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal membuat peran custom.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCustomRole(role: RbacRoleListItem) {
    if (!window.confirm(`Hapus peran custom "${role.name}" (${role.code})?`)) return;
    setFeedback(null);
    try {
      await deleteRole(role.id);
      setFeedback({ type: "success", text: `Peran custom "${role.name}" berhasil dihapus.` });
      await loadData();
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal menghapus peran.",
      });
    }
  }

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

      {/* Banner Invariant Keamanan RBAC */}
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-4 py-3 text-xs text-rose-900">
          <p className="font-bold">🔒 Audit Hard-Lock (ISO 9001/37001)</p>
          <p className="mt-0.5 text-rose-800">
            Izin <code className="rounded bg-rose-100 px-1 font-mono">survey.delete</code> terkunci permanen (
            <code className="rounded bg-rose-100 px-1 font-mono font-semibold">false</code>) untuk seluruh peran bawaan maupun peran custom.
          </p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
          <p className="font-bold">🛡️ Proteksi Anti-Lockout Super Admin</p>
          <p className="mt-0.5 text-amber-800">
            Sistem memblokir pencabutan izin tata kelola RBAC pada peran Super Admin aktif terakhir.
          </p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Daftar Peran (Kiri) */}
        <div className="space-y-3 lg:col-span-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-800">Daftar Peran ({roles.length})</h2>
            {canManageRoles && (
              <button
                type="button"
                onClick={() => createDialogRef.current?.showModal()}
                className="rounded-xl bg-[var(--c-lrs-blue)] px-3 py-1.5 text-xs font-bold text-white hover:bg-[var(--c-lrs-blue-dark)]"
              >
                + Peran Custom
              </button>
            )}
          </div>

          <div className="space-y-2">
            {loading ? (
              <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500">
                Memuat daftar peran...
              </div>
            ) : (
              roles.map((role) => {
                const active = role.id === selectedRoleId;
                return (
                  <div
                    key={role.id}
                    className={[
                      "rounded-xl border p-3.5 transition-colors",
                      active
                        ? "border-[var(--c-lrs-blue)] bg-[var(--c-lrs-blue-light)]/50 shadow-2xs"
                        : "border-slate-200 bg-white hover:border-slate-300",
                    ].join(" ")}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectRole(role)}
                      className="w-full text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900">{role.name}</span>
                        <span className="font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
                          {role.permissionKeys.length}/31
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">{role.code}</code>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                          {role.isSystem ? "Bawaan" : "Custom"}
                        </span>
                        {role.isSuperAdmin && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 font-bold text-amber-800">
                            Anti-Lockout
                          </span>
                        )}
                        <span className="text-slate-500 tabular-nums">{role.userCount} akun</span>
                      </div>
                    </button>

                    {!role.isSystem && canManageRoles && (
                      <div className="mt-2 flex justify-end border-t border-slate-200/70 pt-2">
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomRole(role)}
                          className="text-[11px] font-semibold text-rose-600 hover:underline"
                        >
                          Hapus Peran Custom
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Matriks 8 Modul x 31 Permission (Kanan) */}
        <div className="space-y-3 lg:col-span-8">
          <div className="flex flex-col gap-2 rounded-2xl border border-[var(--c-border-subtle)] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Matriks 31 Permission — {selectedRole?.name ?? "..."}
              </h2>
              <p className="text-xs text-slate-500">{selectedRole?.description ?? selectedRole?.unit ?? "-"}</p>
            </div>
            {canManageRoles && selectedRole && (
              <button
                type="button"
                disabled={!isDirty || saving}
                onClick={handleSaveMatrix}
                className="min-h-[40px] shrink-0 rounded-xl bg-[var(--c-lrs-blue)] px-4 text-xs font-bold text-white hover:bg-[var(--c-lrs-blue-dark)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {saving ? "Menyimpan..." : isDirty ? "Simpan Matriks Izin" : "Tersimpan"}
              </button>
            )}
          </div>

          <div className="space-y-3">
            {permissionsByModule.map(([modCode, modPerms]) => (
              <section key={modCode} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <header className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2.5">
                  <h3 className="text-xs font-extrabold tracking-wide text-[var(--c-lrs-blue)] uppercase">
                    {modCode} · {MODULE_LABELS[modCode] ?? modCode}
                  </h3>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {modPerms.filter((p) => draftKeys.has(p.key)).length}/{modPerms.length}
                  </span>
                </header>
                <div className="divide-y divide-slate-100">
                  {modPerms.map((perm) => {
                    const checked = !perm.isAuditHardLocked && draftKeys.has(perm.key);
                    const isCriticalProtected =
                      Boolean(selectedRole?.isSuperAdmin) && CRITICAL_SUPER_ADMIN_KEYS.has(perm.key);

                    return (
                      <label
                        key={perm.key}
                        className={[
                          "flex items-start gap-3 px-4 py-3 text-sm",
                          perm.isAuditHardLocked ? "bg-rose-50/40" : "cursor-pointer hover:bg-slate-50/70",
                        ].join(" ")}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!canManageRoles || perm.isAuditHardLocked}
                          onChange={() => togglePermission(perm)}
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-[var(--c-lrs-blue)] disabled:cursor-not-allowed"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <code className="text-xs font-bold text-slate-900">{perm.key}</code>
                            {perm.isAuditHardLocked && (
                              <span className="rounded border border-rose-200 bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                                🔒 Audit Hard-Lock
                              </span>
                            )}
                            {isCriticalProtected && (
                              <span className="rounded border border-amber-200 bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                🛡️ Anti-Lockout
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600">{perm.label}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </div>
      </div>

      {/* Native <dialog>: Tambah Peran Custom */}
      <dialog
        ref={createDialogRef}
        aria-labelledby="create-role-title"
        className="m-auto w-[min(94vw,460px)] rounded-2xl border border-slate-200 bg-white p-0 shadow-xl"
      >
        <div className="kawan-light-rail w-full" />
        <form onSubmit={handleCreateRole} className="space-y-3.5 p-6">
          <div className="flex items-center justify-between">
            <h1 id="create-role-title" className="text-lg font-bold text-slate-900">
              Tambah Peran Custom
            </h1>
            <button
              type="button"
              onClick={() => createDialogRef.current?.close()}
              aria-label="Tutup dialog"
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
            >
              ✕
            </button>
          </div>

          <div>
            <label htmlFor="r-code" className="mb-1 block text-xs font-semibold text-slate-700">
              Kode Peran (Huruf Besar, A-Z / 0-9 / _)
            </label>
            <input
              id="r-code"
              required
              placeholder="AUDITOR_INTERNAL"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value.toUpperCase())}
              className="min-h-[40px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm uppercase"
            />
          </div>

          <div>
            <label htmlFor="r-name" className="mb-1 block text-xs font-semibold text-slate-700">
              Nama Peran
            </label>
            <input
              id="r-name"
              required
              placeholder="Auditor Internal Mutu"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-sm"
            />
          </div>

          <div>
            <label htmlFor="r-unit" className="mb-1 block text-xs font-semibold text-slate-700">
              Unit / Bagian (Opsional)
            </label>
            <input
              id="r-unit"
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value)}
              className="min-h-[40px] w-full rounded-xl border border-slate-300 px-3 text-sm"
            />
          </div>

          <div>
            <label htmlFor="r-desc" className="mb-1 block text-xs font-semibold text-slate-700">
              Deskripsi
            </label>
            <textarea
              id="r-desc"
              rows={2}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              className="w-full rounded-xl border border-slate-300 p-2.5 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => createDialogRef.current?.close()}
              className="min-h-[40px] rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] rounded-xl bg-[var(--c-lrs-blue)] px-4 text-xs font-bold text-white disabled:opacity-60"
            >
              Buat Peran
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
