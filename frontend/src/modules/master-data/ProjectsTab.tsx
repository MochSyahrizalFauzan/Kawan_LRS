"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ProjectListItem, ProjectStatus } from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import { useAdminAuth } from "@/lib/auth-context";
import { createProject, deleteProject, fetchProjects, updateProject } from "./api";

const STATUS_BADGES: Record<ProjectStatus, { label: string; className: string }> = {
  ACTIVE: {
    label: "Aktif",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  COMPLETED: {
    label: "Selesai",
    className: "border-blue-200 bg-blue-50 text-[var(--c-lrs-blue)]",
  },
  ARCHIVED: {
    label: "Diarsipkan",
    className: "border-slate-200 bg-slate-100 text-slate-600",
  },
};

export interface ProjectsTabProps {
  readonly onTotalChange?: (total: number) => void;
}

export function ProjectsTab({ onTotalChange }: ProjectsTabProps) {
  const { hasPermission } = useAdminAuth();
  const canManage = hasPermission("master.manage");

  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ProjectStatus | "">("");
  const [reloadTick, setReloadTick] = useState(0);

  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Dialog Tambah/Ubah Proyek
  const formDialogRef = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState<ProjectListItem | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [clientName, setClientName] = useState("");
  const [contractNumber, setContractNumber] = useState("");
  const [targetRespondentCount, setTargetRespondentCount] = useState("6");
  const [status, setStatus] = useState<ProjectStatus>("ACTIVE");
  const [submitting, setSubmitting] = useState(false);

  // Dialog Konfirmasi Hapus / Arsip
  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectListItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchProjects({
      search: search.trim() || undefined,
      status: statusFilter,
      page,
      pageSize: 10,
    })
      .then((res) => {
        if (cancelled) return;
        setProjects([...res.items]);
        setTotal(res.total);
        setTotalPages(res.totalPages);
        onTotalChange?.(res.total);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setFeedback({
          type: "error",
          text: error instanceof ApiError ? error.message : "Gagal memuat daftar Master Proyek.",
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [search, statusFilter, page, reloadTick, onTotalChange]);

  function openCreateDialog() {
    setEditing(null);
    setCode("");
    setName("");
    setClientName("");
    setContractNumber("");
    setTargetRespondentCount("10");
    setStatus("ACTIVE");
    setFeedback(null);
    formDialogRef.current?.showModal();
  }

  function openEditDialog(item: ProjectListItem) {
    setEditing(item);
    setCode(item.code);
    setName(item.name);
    setClientName(item.clientName);
    setContractNumber(item.contractNumber ?? "");
    setTargetRespondentCount(String(item.targetRespondentCount));
    setStatus(item.status);
    setFeedback(null);
    formDialogRef.current?.showModal();
  }

  function openDeleteDialog(item: ProjectListItem) {
    setDeleteTarget(item);
    setDeleteError(null);
    deleteDialogRef.current?.showModal();
  }

  async function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const targetNum = Number.parseInt(targetRespondentCount, 10) || 6;
      if (editing) {
        await updateProject(editing.id, {
          code: code.trim(),
          name: name.trim(),
          clientName: clientName.trim(),
          contractNumber: contractNumber.trim() || null,
          targetRespondentCount: targetNum,
          status,
        });
        setFeedback({ type: "success", text: `Proyek "${name.trim()}" berhasil diperbarui.` });
      } else {
        await createProject({
          code: code.trim(),
          name: name.trim(),
          clientName: clientName.trim(),
          contractNumber: contractNumber.trim() || null,
          targetRespondentCount: targetNum,
          status,
        });
        setFeedback({ type: "success", text: `Proyek baru "${name.trim()}" berhasil ditambahkan.` });
      }
      formDialogRef.current?.close();
      setReloadTick((n) => n + 1);
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal menyimpan data proyek.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteProject(deleteTarget.id);
      deleteDialogRef.current?.close();
      setFeedback({ type: "success", text: `Proyek "${deleteTarget.name}" berhasil dihapus.` });
      setReloadTick((n) => n + 1);
    } catch (error) {
      setDeleteError(error instanceof ApiError ? error.message : "Gagal menghapus proyek.");
    } finally {
      setDeleting(false);
    }
  }

  async function handleQuickArchive() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await updateProject(deleteTarget.id, { status: "ARCHIVED" });
      deleteDialogRef.current?.close();
      setFeedback({
        type: "success",
        text: `Proyek "${deleteTarget.name}" berhasil diubah menjadi Diarsipkan (ARCHIVED).`,
      });
      setReloadTick((n) => n + 1);
    } catch (error) {
      setDeleteError(error instanceof ApiError ? error.message : "Gagal mengarsipkan proyek.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          role="status"
          className={[
            "rounded-xl border px-4 py-3 text-sm font-medium",
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900",
          ].join(" ")}
        >
          {feedback.text}
        </div>
      )}

      {/* Toolbar Pencarian, Filter Status & Aksi */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <label htmlFor="projects-search" className="sr-only">
                Cari kode, nama proyek, atau instansi klien
              </label>
              <input
                id="projects-search"
                name="projectsSearch"
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari kode kontrak, nama proyek, atau instansi klien..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[var(--c-lrs-blue)] focus:ring-2 focus:ring-blue-100 focus:outline-none"
              />
            </div>

            <div className="sm:w-44">
              <label htmlFor="projects-status-filter" className="sr-only">
                Filter status proyek
              </label>
              <select
                id="projects-status-filter"
                name="projectsStatusFilter"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as ProjectStatus | "");
                  setPage(1);
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 focus:border-[var(--c-lrs-blue)] focus:outline-none"
              >
                <option value="">Semua Status</option>
                <option value="ACTIVE">Aktif</option>
                <option value="COMPLETED">Selesai</option>
                <option value="ARCHIVED">Diarsipkan</option>
              </select>
            </div>
          </div>

          {canManage ? (
            <button
              type="button"
              onClick={openCreateDialog}
              className="kawan-btn-primary inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-bold text-white"
            >
              <span>+ Tambah Proyek Baru</span>
            </button>
          ) : (
            <span className="inline-flex shrink-0 items-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600">
              Mode Baca (Read-Only)
            </span>
          )}
        </div>
      </div>

      {/* Tabel Desktop (>= md) */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-bold tracking-wider text-slate-600 uppercase">
                <th className="px-4 py-3">Kode Kontrak</th>
                <th className="px-4 py-3">Nama Proyek & Klien</th>
                <th className="px-4 py-3 text-right">Target / Realisasi</th>
                <th className="px-4 py-3 text-center">QR Aktif</th>
                <th className="px-4 py-3 text-center">Status</th>
                {canManage && <th className="px-4 py-3 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={canManage ? 6 : 5} className="px-4 py-8 text-center text-sm text-slate-500">
                    Memuat Master Proyek...
                  </td>
                </tr>
              ) : projects.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 6 : 5} className="px-4 py-8 text-center text-sm text-slate-500">
                    Tidak ada proyek yang sesuai filter.
                  </td>
                </tr>
              ) : (
                projects.map((p) => {
                  const badge = STATUS_BADGES[p.status];
                  const pct = Math.min(100, Math.round((p.surveyCount / Math.max(1, p.targetRespondentCount)) * 100));
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 align-top">
                        <span className="font-mono text-xs font-bold text-[var(--c-lrs-blue)]">{p.code}</span>
                        {p.contractNumber && p.contractNumber !== p.code && (
                          <div className="mt-0.5 font-mono text-[11px] text-slate-400">{p.contractNumber}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="font-semibold text-slate-900">{p.name}</div>
                        <div className="mt-0.5 text-xs text-slate-500">{p.clientName}</div>
                      </td>
                      <td className="px-4 py-3 text-right align-top">
                        <div className="font-mono text-xs font-bold text-slate-800 tabular-nums">
                          {p.surveyCount} / {p.targetRespondentCount} ({pct}%)
                        </div>
                        <div className="mt-1 ml-auto h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-[var(--c-lrs-blue)]" style={{ width: `${pct}%` }} />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center align-top font-mono text-xs font-bold text-slate-700 tabular-nums">
                        {p.activeQrCount}
                      </td>
                      <td className="px-4 py-3 text-center align-top">
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold ${badge.className}`}>
                          {badge.label}
                        </span>
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right align-top">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditDialog(p)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              Ubah
                            </button>
                            <button
                              type="button"
                              onClick={() => openDeleteDialog(p)}
                              className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              Hapus
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Kartu Mobile (< md) */}
        <div className="divide-y divide-slate-100 md:hidden">
          {loading ? (
            <p className="p-4 text-center text-sm text-slate-500">Memuat Master Proyek...</p>
          ) : projects.length === 0 ? (
            <p className="p-4 text-center text-sm text-slate-500">Tidak ada proyek yang sesuai filter.</p>
          ) : (
            projects.map((p) => {
              const badge = STATUS_BADGES[p.status];
              return (
                <div key={p.id} className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-bold text-[var(--c-lrs-blue)]">{p.code}</p>
                      <p className="mt-0.5 text-sm font-bold text-slate-900">{p.name}</p>
                      <p className="text-xs text-slate-500">{p.clientName}</p>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold ${badge.className}`}>
                      {badge.label}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 tabular-nums">
                    <span>
                      Survei: <strong>{p.surveyCount}/{p.targetRespondentCount}</strong>
                    </span>
                    <span>
                      QR Aktif: <strong>{p.activeQrCount}</strong>
                    </span>
                  </div>
                  {canManage && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => openEditDialog(p)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
                      >
                        Ubah
                      </button>
                      <button
                        type="button"
                        onClick={() => openDeleteDialog(p)}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700"
                      >
                        Hapus
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Paginasi */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-3 text-xs text-slate-600">
          <span className="tabular-nums">Total {total} proyek terdaftar</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold disabled:opacity-50"
            >
              Sebelumnya
            </button>
            <span className="font-mono tabular-nums">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold disabled:opacity-50"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>

      {/* Native <dialog> Tambah / Ubah Proyek */}
      <dialog
        ref={formDialogRef}
        aria-labelledby="project-dialog-title"
        className="m-auto w-[min(94vw,34rem)] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-900/50"
      >
        <form onSubmit={handleFormSubmit} className="flex flex-col">
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-5 py-4">
            <h3 id="project-dialog-title" className="text-base font-bold text-slate-900">
              {editing ? "Ubah Master Proyek" : "Tambah Master Proyek Baru"}
            </h3>
            <button
              type="button"
              onClick={() => formDialogRef.current?.close()}
              aria-label="Tutup dialog"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
            >
              ✕
            </button>
          </div>

          <div className="space-y-3.5 p-5 text-sm">
            <div>
              <label htmlFor="project-code" className="mb-1 block text-xs font-bold text-slate-700">
                Kode Proyek / Kontrak <span className="text-rose-500">*</span>
              </label>
              <input
                id="project-code"
                name="code"
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Contoh: CTR-LRS-2026-099"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="project-name" className="mb-1 block text-xs font-bold text-slate-700">
                Nama Proyek Pekerjaan <span className="text-rose-500">*</span>
              </label>
              <input
                id="project-name"
                name="name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Sistem Persinyalan Elektrik Lintas Manggarai - Bekasi"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="project-client" className="mb-1 block text-xs font-bold text-slate-700">
                Instansi / Perusahaan Klien <span className="text-rose-500">*</span>
              </label>
              <input
                id="project-client"
                name="clientName"
                type="text"
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Contoh: PT Kereta Api Indonesia (Persero)"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="project-contract" className="mb-1 block text-xs font-bold text-slate-700">
                Nomor Kontrak Resmi (Opsional)
              </label>
              <input
                id="project-contract"
                name="contractNumber"
                type="text"
                value={contractNumber}
                onChange={(e) => setContractNumber(e.target.value)}
                placeholder="Otomatis mengikuti kode jika dikosongkan"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="project-target" className="mb-1 block text-xs font-bold text-slate-700">
                  Target Responden PIC <span className="text-rose-500">*</span>
                </label>
                <input
                  id="project-target"
                  name="targetRespondentCount"
                  type="number"
                  min={1}
                  max={1000}
                  required
                  value={targetRespondentCount}
                  onChange={(e) => setTargetRespondentCount(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-[var(--c-lrs-blue)] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="project-status" className="mb-1 block text-xs font-bold text-slate-700">
                  Status Proyek
                </label>
                <select
                  id="project-status"
                  name="status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--c-lrs-blue)] focus:outline-none"
                >
                  <option value="ACTIVE">Aktif (ACTIVE)</option>
                  <option value="COMPLETED">Selesai (COMPLETED)</option>
                  <option value="ARCHIVED">Diarsipkan (ARCHIVED)</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5">
            <button
              type="button"
              onClick={() => formDialogRef.current?.close()}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="kawan-btn-primary rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
            >
              {submitting ? "Menyimpan..." : editing ? "Simpan Perubahan" : "Simpan Proyek"}
            </button>
          </div>
        </form>
      </dialog>

      {/* Native <dialog> Konfirmasi Hapus / Arsip Proyek */}
      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-project-title"
        className="m-auto w-[min(94vw,30rem)] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-900/50"
      >
        <div className="space-y-4 p-5">
          <div>
            <h3 id="delete-project-title" className="text-base font-bold text-slate-900">
              Hapus atau Arsipkan Proyek?
            </h3>
            {deleteTarget && (
              <p className="mt-1.5 text-sm text-slate-600">
                Proyek <strong className="text-slate-900">{deleteTarget.name}</strong> (
                <code className="font-mono text-xs">{deleteTarget.code}</code>).
              </p>
            )}
          </div>

          {deleteTarget && (deleteTarget.surveyCount > 0 || deleteTarget.complaintCount > 0) && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <p className="font-bold">🔒 Audit Hard-Lock Aktif</p>
              <p className="mt-0.5">
                Proyek ini sudah memiliki {deleteTarget.surveyCount} survei dan {deleteTarget.complaintCount} keluhan.
                Demi kepatuhan ISO 9001/37001, proyek tidak dapat dihapus permanen — gunakan tombol{" "}
                <strong>Arsipkan (ARCHIVED)</strong>.
              </p>
            </div>
          )}

          {deleteError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-900">
              {deleteError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => deleteDialogRef.current?.close()}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              Batal
            </button>
            {deleteTarget && deleteTarget.status !== "ARCHIVED" && (
              <button
                type="button"
                disabled={deleting}
                onClick={handleQuickArchive}
                className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
              >
                Arsipkan (ARCHIVED)
              </button>
            )}
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {deleting ? "Memproses..." : "Hapus Permanen"}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
