"use client";

import { useEffect, useRef, useState } from "react";
import type { NotificationRecipientItem } from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import {
  createNotificationRecipient,
  deleteNotificationRecipient,
  fetchNotificationRecipients,
  updateNotificationRecipient,
} from "./api";

export function RecipientsTab() {
  const formDialogRef = useRef<HTMLDialogElement>(null);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);

  const [items, setItems] = useState<readonly NotificationRecipientItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<NotificationRecipientItem | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [notifySurvey, setNotifySurvey] = useState(true);
  const [notifyLowScore, setNotifyLowScore] = useState(true);
  const [notifyComplaint, setNotifyComplaint] = useState(true);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<NotificationRecipientItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchNotificationRecipients()
      .then((res) => {
        if (!cancelled) setItems(res.items);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setNotice({
            kind: "error",
            text: err instanceof Error ? err.message : "Gagal memuat daftar penerima notifikasi.",
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const el = formDialogRef.current;
    if (!el) return;
    if (dialogOpen) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [dialogOpen]);

  useEffect(() => {
    const el = deleteDialogRef.current;
    if (!el) return;
    if (deleteTarget) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [deleteTarget]);

  async function reload() {
    const res = await fetchNotificationRecipients();
    setItems(res.items);
  }

  function openCreateDialog() {
    setEditing(null);
    setName("");
    setEmail("");
    setIsActive(true);
    setNotifySurvey(true);
    setNotifyLowScore(true);
    setNotifyComplaint(true);
    setNotes("");
    setFormError(null);
    setDialogOpen(true);
  }

  function openEditDialog(item: NotificationRecipientItem) {
    setEditing(item);
    setName(item.name);
    setEmail(item.email);
    setIsActive(item.isActive);
    setNotifySurvey(item.notifySurvey);
    setNotifyLowScore(item.notifyLowScore);
    setNotifyComplaint(item.notifyComplaint);
    setNotes(item.notes ?? "");
    setFormError(null);
    setDialogOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await updateNotificationRecipient(editing.id, {
          name: name.trim(),
          email: email.trim(),
          isActive,
          notifySurvey,
          notifyLowScore,
          notifyComplaint,
          notes: notes.trim() || null,
        });
        setNotice({ kind: "success", text: `Penerima ${email.trim()} berhasil diperbarui.` });
      } else {
        await createNotificationRecipient({
          name: name.trim(),
          email: email.trim(),
          isActive,
          notifySurvey,
          notifyLowScore,
          notifyComplaint,
          notes: notes.trim() || null,
        });
        setNotice({ kind: "success", text: `Penerima ${email.trim()} berhasil ditambahkan.` });
      }
      setDialogOpen(false);
      await reload();
    } catch (err) {
      setFormError(
        err instanceof ApiError || err instanceof Error ? err.message : "Gagal menyimpan penerima.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteNotificationRecipient(deleteTarget.id);
      setNotice({ kind: "success", text: `Penerima ${deleteTarget.email} berhasil dihapus.` });
      setDeleteTarget(null);
      await reload();
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal menghapus penerima.",
      });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      {notice && (
        <div
          role="status"
          className={[
            "rounded-2xl border px-4 py-3 text-xs font-semibold",
            notice.kind === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700",
          ].join(" ")}
        >
          {notice.text}
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              Daftar Penerima Notifikasi Email ({items.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Atur penerima aktif untuk 3 event: Survei Baru, Alert Skor &lt; 4, dan Keluhan Baru / Eskalasi SLA 48 Jam.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateDialog}
            className="rounded-xl bg-[var(--c-lrs-blue)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--c-lrs-blue-dark)]"
          >
            + Tambah Penerima
          </button>
        </div>

        {loading ? (
          <p className="mt-5 text-xs text-slate-500">Memuat daftar penerima...</p>
        ) : items.length === 0 ? (
          <p className="mt-5 rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
            Belum ada penerima notifikasi terdaftar.
          </p>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase">
                    <th className="px-3 py-2.5">Nama &amp; Email</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Langganan Event</th>
                    <th className="px-3 py-2.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2.5">
                        <p className="font-bold text-slate-900">{item.name}</p>
                        <p className="text-[11px] text-slate-500">{item.email}</p>
                        {item.notes && <p className="mt-0.5 text-[10px] text-slate-400">{item.notes}</p>}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={[
                            "rounded-full border px-2.5 py-0.5 text-[10px] font-bold",
                            item.isActive
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-slate-200 bg-slate-100 text-slate-500",
                          ].join(" ")}
                        >
                          {item.isActive ? "Aktif" : "Nonaktif"}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {item.notifySurvey && (
                            <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[var(--c-lrs-blue)]">
                              Survei Baru
                            </span>
                          )}
                          {item.notifyLowScore && (
                            <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              Alert Skor &lt; 4
                            </span>
                          )}
                          {item.notifyComplaint && (
                            <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-[#D32F2F]">
                              Keluhan / SLA
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditDialog(item)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                          >
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                          >
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="mt-4 space-y-2.5 md:hidden">
              {items.map((item) => (
                <article key={item.id} className="rounded-xl border border-slate-200 p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-slate-900">{item.name}</strong>
                    <span
                      className={[
                        "rounded-full border px-2 py-0.5 text-[10px] font-bold",
                        item.isActive
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-slate-200 bg-slate-100 text-slate-500",
                      ].join(" ")}
                    >
                      {item.isActive ? "Aktif" : "Nonaktif"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">{item.email}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {item.notifySurvey && (
                      <span className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-[var(--c-lrs-blue)]">
                        Survei
                      </span>
                    )}
                    {item.notifyLowScore && (
                      <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                        Skor &lt; 4
                      </span>
                    )}
                    {item.notifyComplaint && (
                      <span className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-[#D32F2F]">
                        Keluhan
                      </span>
                    )}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => openEditDialog(item)}
                      className="flex-1 rounded-lg border border-slate-200 py-1.5 font-bold text-slate-700"
                    >
                      Ubah
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 font-bold text-rose-700"
                    >
                      Hapus
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Dialog Tambah / Ubah Penerima */}
      <dialog
        ref={formDialogRef}
        onCancel={(e) => {
          e.preventDefault();
          setDialogOpen(false);
        }}
        className="m-auto w-[calc(100%-1.5rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-2xl backdrop:bg-slate-900/60"
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <h3 className="text-sm font-extrabold text-slate-900">
            {editing ? "Ubah Penerima Notifikasi" : "Tambah Penerima Notifikasi"}
          </h3>

          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-700">
              {formError}
            </div>
          )}

          <label className="block space-y-1">
            <span className="font-bold text-slate-700">Nama Penerima *</span>
            <input
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Tim SisMan GRCMS"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-bold text-slate-700">Alamat Email *</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="sisman@lrs.co.id"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </label>

          <fieldset className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <legend className="px-1 text-[11px] font-bold text-slate-600">Event &amp; Status</legend>
            <label className="flex items-center gap-2 font-semibold text-slate-800">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              <span>Aktif menerima email</span>
            </label>
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={notifySurvey}
                onChange={(e) => setNotifySurvey(e.target.checked)}
              />
              <span>Notifikasi Survei Baru</span>
            </label>
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={notifyLowScore}
                onChange={(e) => setNotifyLowScore(e.target.checked)}
              />
              <span>Alert Skor Kepuasan &lt; 4</span>
            </label>
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={notifyComplaint}
                onChange={(e) => setNotifyComplaint(e.target.checked)}
              />
              <span>Notifikasi Keluhan Baru &amp; Eskalasi SLA 48 Jam</span>
            </label>
          </fieldset>

          <label className="block space-y-1">
            <span className="font-bold text-slate-700">Catatan (Opsional)</span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Unit / peran penerima"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </label>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setDialogOpen(false)}
              className="rounded-xl border border-slate-200 px-3.5 py-2 font-bold text-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[var(--c-lrs-blue)] px-4 py-2 font-bold text-white disabled:opacity-50"
            >
              {saving ? "Menyimpan..." : "Simpan"}
            </button>
          </div>
        </form>
      </dialog>

      {/* Dialog Konfirmasi Hapus */}
      <dialog
        ref={deleteDialogRef}
        onCancel={(e) => {
          e.preventDefault();
          setDeleteTarget(null);
        }}
        className="m-auto w-[calc(100%-1.5rem)] max-w-sm rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-2xl backdrop:bg-slate-900/60"
      >
        <div className="space-y-4">
          <h3 className="text-sm font-extrabold text-slate-900">Hapus Penerima Notifikasi?</h3>
          <p className="text-slate-600">
            <strong>{deleteTarget?.name}</strong> ({deleteTarget?.email}) tidak lagi menerima email
            otomatis dari KAWAN LRS.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="rounded-xl border border-slate-200 px-3.5 py-2 font-bold text-slate-700"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="rounded-xl bg-[#D32F2F] px-3.5 py-2 font-bold text-white disabled:opacity-50"
            >
              {deleting ? "Menghapus..." : "Hapus"}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
