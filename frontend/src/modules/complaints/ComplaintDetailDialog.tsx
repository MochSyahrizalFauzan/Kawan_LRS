"use client";

import { useEffect, useRef, useState } from "react";
import type {
  ComplaintDetailResponse,
  ComplaintUrgencyValue,
  PersonnelListItem,
} from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import {
  fetchAttachmentDownloadUrl,
  fetchComplaintDetail,
  updateComplaintWorkflow,
} from "./api";
import { slaBadgeClasses } from "./ComplaintKanbanView";

export interface ComplaintDetailDialogProps {
  readonly complaintId: string | null;
  readonly presetStatus?: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  readonly canManage: boolean;
  readonly personnelOptions: readonly PersonnelListItem[];
  readonly onClose: () => void;
  readonly onSaved: (updated: ComplaintDetailResponse) => void;
}

export function ComplaintDetailDialog({
  complaintId,
  presetStatus,
  canManage,
  personnelOptions,
  onClose,
  onSaved,
}: ComplaintDetailDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [detail, setDetail] = useState<ComplaintDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [status, setStatus] = useState<"OPEN" | "IN_PROGRESS" | "RESOLVED">("OPEN");
  const [urgency, setUrgency] = useState<ComplaintUrgencyValue>("SEDANG");
  const [assignedPersonnelId, setAssignedPersonnelId] = useState("");
  const [picName, setPicName] = useState("");
  const [projectManagerName, setProjectManagerName] = useState("");
  const [siteManagerName, setSiteManagerName] = useState("");
  const [projectAdminName, setProjectAdminName] = useState("");
  const [rootCauseAnalysis, setRootCauseAnalysis] = useState("");
  const [correctiveAction, setCorrectiveAction] = useState("");
  const [preventiveAction, setPreventiveAction] = useState("");
  const [timelineNote, setTimelineNote] = useState("");

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [downloadingAttId, setDownloadingAttId] = useState<string | null>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (complaintId) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [complaintId]);

  useEffect(() => {
    if (!complaintId) return;
    let cancelled = false;
    fetchComplaintDetail(complaintId)
      .then((res) => {
        if (cancelled) return;
        setDetail(res);
        setLoadError(null);
        setSaveError(null);
        setStatus(presetStatus ?? res.status);
        setUrgency(res.urgency);
        setAssignedPersonnelId(res.assignedPersonnelId ?? "");
        setPicName(res.picName ?? "");
        setProjectManagerName(res.projectManagerName ?? "");
        setSiteManagerName(res.siteManagerName ?? "");
        setProjectAdminName(res.projectAdminName ?? "");
        setRootCauseAnalysis(res.rootCauseAnalysis ?? "");
        setCorrectiveAction(res.correctiveAction ?? "");
        setPreventiveAction(res.preventiveAction ?? "");
        setTimelineNote("");
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : "Gagal memuat detail keluhan.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [complaintId, presetStatus]);

  async function handleDownloadAttachment(attachmentId: string) {
    if (!detail) return;
    setDownloadingAttId(attachmentId);
    setSaveError(null);
    try {
      const res = await fetchAttachmentDownloadUrl(detail.id, attachmentId);
      window.open(res.downloadUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Gagal membuat tautan unduhan lampiran.");
    } finally {
      setDownloadingAttId(null);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!detail || !canManage) return;
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await updateComplaintWorkflow(detail.id, {
        status,
        urgency,
        assignedPersonnelId: assignedPersonnelId || null,
        picName: picName.trim() || null,
        projectManagerName: projectManagerName.trim() || null,
        siteManagerName: siteManagerName.trim() || null,
        projectAdminName: projectAdminName.trim() || null,
        rootCauseAnalysis: rootCauseAnalysis.trim() || null,
        correctiveAction: correctiveAction.trim() || null,
        preventiveAction: preventiveAction.trim() || null,
        timelineNote: timelineNote.trim() || undefined,
      });
      setDetail(updated);
      setTimelineNote("");
      onSaved(updated);
    } catch (err) {
      if (err instanceof ApiError) {
        setSaveError(err.message);
      } else {
        setSaveError(err instanceof Error ? err.message : "Gagal menyimpan pembaruan keluhan.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[calc(100%-1.5rem)] max-w-3xl rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/60"
    >
      <div className="flex max-h-[88dvh] flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-black text-[var(--c-lrs-blue)]">
                {detail?.ticketNo ?? "Memuat Tiket..."}
              </span>
              {detail && (
                <span
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${slaBadgeClasses(detail.sla.state)}`}
                >
                  {detail.sla.label}
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-xs font-semibold text-slate-600">
              {detail?.projectName ?? "PT Len Railway Systems"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog detail keluhan"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
          {loading && !detail && (
            <p className="py-6 text-center text-slate-500">Memuat rincian tiket keluhan...</p>
          )}
          {loadError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 font-semibold text-rose-700">
              {loadError}
            </div>
          )}

          {detail && (
            <>
              {presetStatus === "RESOLVED" && !detail.hasRcaCapa && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 font-semibold text-amber-900">
                  Lengkapi Analisa Penyebab (RCA) serta minimal satu Tindakan Koreksi atau CAPA sebelum
                  menandai tiket ini <strong>Selesai (Resolved)</strong>.
                </div>
              )}

              {/* Ringkasan Laporan */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <h3 className="text-sm font-extrabold text-slate-900">{detail.title}</h3>
                <p className="whitespace-pre-line leading-relaxed text-slate-700">{detail.description}</p>
                <div className="grid grid-cols-1 gap-2 border-t border-slate-200 pt-2.5 text-[11px] text-slate-600 sm:grid-cols-2">
                  <div>
                    Pelapor: <strong>{detail.reporterName}</strong>
                    {detail.reporterCompany ? ` (${detail.reporterCompany})` : ""}
                  </div>
                  <div>
                    Kontak: <strong>{detail.reporterContact ?? "-"}</strong>
                  </div>
                  <div>
                    Dilaporkan: <strong>{detail.submittedAtWib}</strong>
                  </div>
                  <div>
                    Batas SLA ({detail.sla.slaHours} jam): <strong>{detail.sla.slaDueAtWib}</strong>
                  </div>
                </div>
              </div>

              {/* Lampiran Aman (Pre-signed URL) */}
              <div className="space-y-2">
                <h4 className="text-[11px] font-extrabold tracking-wider text-slate-600 uppercase">
                  Lampiran Bukti ({detail.attachments.length})
                </h4>
                {detail.attachments.length === 0 ? (
                  <p className="text-[11px] text-slate-500">Tidak ada berkas lampiran pada tiket ini.</p>
                ) : (
                  <ul className="space-y-2">
                    {detail.attachments.map((att) => (
                      <li
                        key={att.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-bold text-slate-800">{att.originalName}</p>
                          <p className="text-[11px] text-slate-500">
                            {att.mimeType} · {(att.sizeBytes / 1024).toFixed(1)} KB · {att.createdAtWib}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={downloadingAttId === att.id}
                          onClick={() => handleDownloadAttachment(att.id)}
                          className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] font-bold text-[var(--c-lrs-blue)] hover:bg-blue-100 disabled:opacity-50"
                        >
                          {downloadingAttId === att.id ? "Menyiapkan..." : "Unduh Aman"}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Form Workflow & RCA/CAPA */}
              <form id="complaint-workflow-form" onSubmit={handleSubmit} className="space-y-4 border-t border-slate-200 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-extrabold tracking-wider text-[var(--c-lrs-blue)] uppercase">
                    Workflow Status, Penugasan PIC &amp; Analisa RCA/CAPA
                  </h4>
                  <span className="rounded-full border border-blue-100 bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-[var(--c-lrs-blue)]">
                    Wajib RCA + Koreksi/CAPA saat Selesai
                  </span>
                </div>

                {saveError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 font-semibold text-rose-700">
                    {saveError}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="font-bold text-slate-700">Status Tiket</span>
                    <select
                      value={status}
                      disabled={!canManage}
                      onChange={(e) =>
                        setStatus(e.target.value as "OPEN" | "IN_PROGRESS" | "RESOLVED")
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 disabled:bg-slate-100"
                    >
                      <option value="OPEN">Masuk (Open)</option>
                      <option value="IN_PROGRESS">Dalam Proses (In Progress)</option>
                      <option value="RESOLVED">Selesai (Resolved)</option>
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="font-bold text-slate-700">Tingkat Urgensi</span>
                    <select
                      value={urgency}
                      disabled={!canManage}
                      onChange={(e) => setUrgency(e.target.value as ComplaintUrgencyValue)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 disabled:bg-slate-100"
                    >
                      <option value="RENDAH">Rendah</option>
                      <option value="SEDANG">Sedang</option>
                      <option value="TINGGI">Tinggi</option>
                      <option value="KRITIS">Kritis</option>
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="font-bold text-slate-700">Pilih PIC dari Master Personel</span>
                    <select
                      value={assignedPersonnelId}
                      disabled={!canManage}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setAssignedPersonnelId(nextId);
                        const found = personnelOptions.find((p) => p.id === nextId);
                        if (found) setPicName(found.name);
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 disabled:bg-slate-100"
                    >
                      <option value="">-- Pilih Personel (Opsional) --</option>
                      {personnelOptions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.division})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="font-bold text-slate-700">Nama PIC Penanganan</span>
                    <input
                      type="text"
                      value={picName}
                      disabled={!canManage}
                      onChange={(e) => setPicName(e.target.value)}
                      placeholder="Nama penanggung jawab"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 disabled:bg-slate-100"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="block space-y-1">
                    <span className="font-bold text-slate-700">Pimpinan Proyek</span>
                    <input
                      type="text"
                      value={projectManagerName}
                      disabled={!canManage}
                      onChange={(e) => setProjectManagerName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 disabled:bg-slate-100"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-bold text-slate-700">Site Manager</span>
                    <input
                      type="text"
                      value={siteManagerName}
                      disabled={!canManage}
                      onChange={(e) => setSiteManagerName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 disabled:bg-slate-100"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-bold text-slate-700">Admin Proyek</span>
                    <input
                      type="text"
                      value={projectAdminName}
                      disabled={!canManage}
                      onChange={(e) => setProjectAdminName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 disabled:bg-slate-100"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="font-bold text-slate-700">Analisa Akar Penyebab (RCA)</span>
                  <textarea
                    rows={3}
                    value={rootCauseAnalysis}
                    disabled={!canManage}
                    onChange={(e) => setRootCauseAnalysis(e.target.value)}
                    placeholder="Uraikan akar penyebab masalah berdasarkan investigasi tim..."
                    className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-800 disabled:bg-slate-100"
                  />
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="font-bold text-slate-700">Tindakan Koreksi</span>
                    <textarea
                      rows={3}
                      value={correctiveAction}
                      disabled={!canManage}
                      onChange={(e) => setCorrectiveAction(e.target.value)}
                      placeholder="Perbaikan langsung yang telah/sedang dilakukan..."
                      className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-800 disabled:bg-slate-100"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-bold text-slate-700">Tindakan Pencegahan (CAPA)</span>
                    <textarea
                      rows={3}
                      value={preventiveAction}
                      disabled={!canManage}
                      onChange={(e) => setPreventiveAction(e.target.value)}
                      placeholder="Langkah pencegahan agar kendala tidak berulang..."
                      className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-800 disabled:bg-slate-100"
                    />
                  </label>
                </div>

                {canManage && (
                  <label className="block space-y-1">
                    <span className="font-bold text-slate-700">Catatan Riwayat / Alasan Revisi (Opsional)</span>
                    <input
                      type="text"
                      value={timelineNote}
                      onChange={(e) => setTimelineNote(e.target.value)}
                      placeholder="Contoh: Koordinasi tim lapangan selesai / revisi ulang hasil uji terima"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
                    />
                  </label>
                )}
              </form>

              {/* Riwayat Timeline */}
              <div className="space-y-2 border-t border-slate-200 pt-4">
                <h4 className="text-[11px] font-extrabold tracking-wider text-slate-600 uppercase">
                  Riwayat Penanganan ({detail.timelineNotes.length})
                </h4>
                {detail.timelineNotes.length === 0 ? (
                  <p className="text-[11px] text-slate-500">Belum ada catatan riwayat penanganan.</p>
                ) : (
                  <ol className="space-y-2">
                    {[...detail.timelineNotes].reverse().map((entry, idx) => (
                      <li
                        key={`${entry.timestampWib}-${idx}`}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <strong className="text-slate-800">{entry.actorName}</strong>
                          <span className="text-slate-500">{entry.timestampWib}</span>
                        </div>
                        <p className="mt-1 text-slate-700">{entry.note}</p>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            Tutup
          </button>
          {canManage && detail && (
            <button
              type="submit"
              form="complaint-workflow-form"
              disabled={saving}
              className="rounded-xl bg-[var(--c-lrs-blue)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--c-lrs-blue-dark)] disabled:opacity-50"
            >
              {saving ? "Menyimpan..." : "Simpan & Perbarui Tiket"}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
