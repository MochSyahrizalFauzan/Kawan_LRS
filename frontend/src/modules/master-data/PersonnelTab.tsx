"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { PersonnelListItem } from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import { useAdminAuth } from "@/lib/auth-context";
import { createPersonnel, deletePersonnel, fetchPersonnel, updatePersonnel } from "./api";

export interface PersonnelTabProps {
  readonly onTotalChange?: (total: number) => void;
}

export function PersonnelTab({ onTotalChange }: PersonnelTabProps) {
  const { hasPermission } = useAdminAuth();
  const canManage = hasPermission("master.manage");

  const [items, setItems] = useState<PersonnelListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState<"" | "true" | "false">("");
  const [reloadTick, setReloadTick] = useState(0);

  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Dialog Tambah / Ubah Personel
  const formDialogRef = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState<PersonnelListItem | null>(null);
  const [employeeCode, setEmployeeCode] = useState("");
  const [name, setName] = useState("");
  const [division, setDivision] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [email, setEmail] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Dialog Hapus Personel
  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const [deleteTarget, setDeleteTarget] = useState<PersonnelListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchPersonnel({
      search: search.trim() || undefined,
      isActive: activeFilter,
      page,
      pageSize: 10,
    })
      .then((res) => {
        if (cancelled) return;
        setItems([...res.items]);
        setTotal(res.total);
        setTotalPages(res.totalPages);
        onTotalChange?.(res.total);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setFeedback({
          type: "error",
          text: error instanceof ApiError ? error.message : "Gagal memuat daftar Master Personel.",
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [search, activeFilter, page, reloadTick, onTotalChange]);

  function openCreateDialog() {
    setEditing(null);
    setEmployeeCode("");
    setName("");
    setDivision("");
    setWhatsapp("");
    setEmail("");
    setIsActive(true);
    setFeedback(null);
    formDialogRef.current?.showModal();
  }

  function openEditDialog(item: PersonnelListItem) {
    setEditing(item);
    setEmployeeCode(item.employeeCode ?? "");
    setName(item.name);
    setDivision(item.division);
    setWhatsapp(item.whatsapp ?? "");
    setEmail(item.email ?? "");
    setIsActive(item.isActive);
    setFeedback(null);
    formDialogRef.current?.showModal();
  }

  async function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const payload = {
        employeeCode: employeeCode.trim() || null,
        name: name.trim(),
        division: division.trim(),
        whatsapp: whatsapp.trim() || null,
        email: email.trim() || null,
        isActive,
      };
      if (editing) {
        await updatePersonnel(editing.id, payload);
        setFeedback({ type: "success", text: `Data personel "${name.trim()}" berhasil diperbarui.` });
      } else {
        await createPersonnel(payload);
        setFeedback({ type: "success", text: `Personel baru "${name.trim()}" berhasil ditambahkan.` });
      }
      formDialogRef.current?.close();
      setReloadTick((n) => n + 1);
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal menyimpan data personel.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleActive(item: PersonnelListItem) {
    setFeedback(null);
    try {
      await updatePersonnel(item.id, { isActive: !item.isActive });
      setFeedback({
        type: "success",
        text: `Status personel "${item.name}" diubah menjadi ${!item.isActive ? "Aktif" : "Nonaktif"}.`,
      });
      setReloadTick((n) => n + 1);
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal memperbarui status personel.",
      });
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback(null);
    try {
      await deletePersonnel(deleteTarget.id);
      deleteDialogRef.current?.close();
      setFeedback({ type: "success", text: `Personel "${deleteTarget.name}" berhasil dihapus.` });
      setReloadTick((n) => n + 1);
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal menghapus personel.",
      });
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
              <label htmlFor="personnel-search" className="sr-only">
                Cari nama, kode, divisi, atau email personel
              </label>
              <input
                id="personnel-search"
                name="personnelSearch"
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari nama personel, kode, divisi, atau email LRS..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[var(--c-lrs-blue)] focus:ring-2 focus:ring-blue-100 focus:outline-none"
              />
            </div>

            <div className="sm:w-44">
              <label htmlFor="personnel-active-filter" className="sr-only">
                Filter status aktif personel
              </label>
              <select
                id="personnel-active-filter"
                name="personnelActiveFilter"
                value={activeFilter}
                onChange={(e) => {
                  setActiveFilter(e.target.value as "" | "true" | "false");
                  setPage(1);
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 focus:border-[var(--c-lrs-blue)] focus:outline-none"
              >
                <option value="">Semua Status</option>
                <option value="true">Aktif</option>
                <option value="false">Nonaktif</option>
              </select>
            </div>
          </div>

          {canManage ? (
            <button
              type="button"
              onClick={openCreateDialog}
              className="kawan-btn-primary inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-bold text-white"
            >
              <span>+ Tambah Personel Baru</span>
            </button>
          ) : (
            <span className="inline-flex shrink-0 items-center rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600">
              Mode Baca (Read-Only)
            </span>
          )}
        </div>
      </div>

      {/* Tabel Desktop */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-bold tracking-wider text-slate-600 uppercase">
                <th className="px-4 py-3">Nama & Kode</th>
                <th className="px-4 py-3">Divisi / Unit Kerja</th>
                <th className="px-4 py-3">Kontak (WA & Email)</th>
                <th className="px-4 py-3 text-center">Survei / QR</th>
                <th className="px-4 py-3 text-center">Status</th>
                {canManage && <th className="px-4 py-3 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={canManage ? 6 : 5} className="px-4 py-8 text-center text-sm text-slate-500">
                    Memuat Direktori Personel...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 6 : 5} className="px-4 py-8 text-center text-sm text-slate-500">
                    Tidak ada personel yang sesuai filter.
                  </td>
                </tr>
              ) : (
                items.map((person) => (
                  <tr key={person.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 align-top">
                      <div className="font-semibold text-slate-900">{person.name}</div>
                      <div className="mt-0.5 font-mono text-xs text-slate-400">
                        {person.employeeCode ?? "Tanpa kode"}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top text-slate-700">{person.division}</td>
                    <td className="px-4 py-3 align-top text-xs text-slate-600">
                      <div className="font-mono">{person.whatsapp ?? "—"}</div>
                      <div className="mt-0.5 text-slate-500">{person.email ?? "—"}</div>
                    </td>
                    <td className="px-4 py-3 text-center align-top font-mono text-xs text-slate-700 tabular-nums">
                      {person.surveyCount} / {person.qrLinkCount}
                    </td>
                    <td className="px-4 py-3 text-center align-top">
                      <span
                        className={[
                          "inline-flex rounded-full border px-2.5 py-0.5 text-xs font-bold",
                          person.isActive
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 bg-slate-100 text-slate-600",
                        ].join(" ")}
                      >
                        {person.isActive ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-right align-top">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditDialog(person)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(person)}
                            className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            {person.isActive ? "Nonaktifkan" : "Aktifkan"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteTarget(person);
                              deleteDialogRef.current?.showModal();
                            }}
                            className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            Hapus
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Kartu Mobile */}
        <div className="divide-y divide-slate-100 md:hidden">
          {loading ? (
            <p className="p-4 text-center text-sm text-slate-500">Memuat Direktori Personel...</p>
          ) : items.length === 0 ? (
            <p className="p-4 text-center text-sm text-slate-500">Tidak ada personel yang sesuai filter.</p>
          ) : (
            items.map((person) => (
              <div key={person.id} className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900">{person.name}</p>
                    <p className="text-xs text-slate-500">{person.division}</p>
                  </div>
                  <span
                    className={[
                      "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold",
                      person.isActive
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : "border-slate-200 bg-slate-100 text-slate-600",
                    ].join(" ")}
                  >
                    {person.isActive ? "Aktif" : "Nonaktif"}
                  </span>
                </div>
                <div className="text-xs text-slate-600">
                  <p className="font-mono">{person.whatsapp ?? "—"} · {person.email ?? "—"}</p>
                </div>
                {canManage && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => openEditDialog(person)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                    >
                      Ubah
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(person)}
                      className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800"
                    >
                      {person.isActive ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteTarget(person);
                        deleteDialogRef.current?.showModal();
                      }}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700"
                    >
                      Hapus
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Paginasi */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-3 text-xs text-slate-600">
          <span className="tabular-nums">Total {total} personel pendamping</span>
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

      {/* Native <dialog> Tambah / Ubah Personel */}
      <dialog
        ref={formDialogRef}
        aria-labelledby="personnel-dialog-title"
        className="m-auto w-[min(94vw,34rem)] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-900/50"
      >
        <form onSubmit={handleFormSubmit} className="flex flex-col">
          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-5 py-4">
            <h3 id="personnel-dialog-title" className="text-base font-bold text-slate-900">
              {editing ? "Ubah Personel Pendamping" : "Tambah Personel Pendamping Baru"}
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
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="personnel-code" className="mb-1 block text-xs font-bold text-slate-700">
                  Kode Personel
                </label>
                <input
                  id="personnel-code"
                  name="employeeCode"
                  type="text"
                  value={employeeCode}
                  onChange={(e) => setEmployeeCode(e.target.value)}
                  placeholder="LRS-PIC-009"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="personnel-name" className="mb-1 block text-xs font-bold text-slate-700">
                  Nama Lengkap & Gelar <span className="text-rose-500">*</span>
                </label>
                <input
                  id="personnel-name"
                  name="name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Ir. Dwi Suryanto, S.T."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="personnel-division" className="mb-1 block text-xs font-bold text-slate-700">
                Divisi / Unit Kerja <span className="text-rose-500">*</span>
              </label>
              <input
                id="personnel-division"
                name="division"
                type="text"
                required
                value={division}
                onChange={(e) => setDivision(e.target.value)}
                placeholder="Contoh: Divisi Rekayasa & Sistem Persinyalan"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="personnel-whatsapp" className="mb-1 block text-xs font-bold text-slate-700">
                  No. WhatsApp
                </label>
                <input
                  id="personnel-whatsapp"
                  name="whatsapp"
                  type="tel"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="081234567890"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="personnel-email" className="mb-1 block text-xs font-bold text-slate-700">
                  Email Korporat LRS
                </label>
                <input
                  id="personnel-email"
                  name="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@lrs.co.id"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                id="personnel-active"
                name="isActive"
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[var(--c-lrs-blue)]"
              />
              <span>Personel aktif (muncul di dropdown Generator QR & formulir penugasan)</span>
            </label>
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
              {submitting ? "Menyimpan..." : editing ? "Simpan Perubahan" : "Simpan Personel"}
            </button>
          </div>
        </form>
      </dialog>

      {/* Native <dialog> Konfirmasi Hapus Personel */}
      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-personnel-title"
        className="m-auto w-[min(94vw,28rem)] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-900/50"
      >
        <div className="space-y-4 p-5">
          <div>
            <h3 id="delete-personnel-title" className="text-base font-bold text-slate-900">
              Hapus Personel Pendamping?
            </h3>
            {deleteTarget && (
              <p className="mt-1.5 text-sm text-slate-600">
                Personel <strong className="text-slate-900">{deleteTarget.name}</strong> akan dihapus dari Master
                Personel. Riwayat survei historis tetap aman tanpa terhapus.
              </p>
            )}
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => deleteDialogRef.current?.close()}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {deleting ? "Menghapus..." : "Hapus Personel"}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
