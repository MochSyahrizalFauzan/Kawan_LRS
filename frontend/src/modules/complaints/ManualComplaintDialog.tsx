"use client";

import { useEffect, useRef, useState } from "react";
import type {
  ComplaintDetailResponse,
  ComplaintUrgencyValue,
  PersonnelListItem,
  ProjectListItem,
} from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import { createManualComplaint } from "./api";

export interface ManualComplaintDialogProps {
  readonly open: boolean;
  readonly projectOptions: readonly ProjectListItem[];
  readonly personnelOptions: readonly PersonnelListItem[];
  readonly onClose: () => void;
  readonly onCreated: (created: ComplaintDetailResponse) => void;
}

const MAX_FILES = 3;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

export function ManualComplaintDialog({
  open,
  projectOptions,
  personnelOptions,
  onClose,
  onCreated,
}: ManualComplaintDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [reporterName, setReporterName] = useState("");
  const [reporterCompany, setReporterCompany] = useState("");
  const [reporterContact, setReporterContact] = useState("");
  const [projectId, setProjectId] = useState("");
  const [projectNameManual, setProjectNameManual] = useState("");
  const [complaintType, setComplaintType] = useState<"TEKNIS" | "NON_TEKNIS">("TEKNIS");
  const [urgency, setUrgency] = useState<ComplaintUrgencyValue>("SEDANG");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [assignedPersonnelId, setAssignedPersonnelId] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [open]);

  function resetForm() {
    setReporterName("");
    setReporterCompany("");
    setReporterContact("");
    setProjectId("");
    setProjectNameManual("");
    setComplaintType("TEKNIS");
    setUrgency("SEDANG");
    setTitle("");
    setDescription("");
    setAssignedPersonnelId("");
    setFiles([]);
    setError(null);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []);
    if (selected.length === 0) return;

    const merged = [...files, ...selected];
    if (merged.length > MAX_FILES) {
      setError(`Maksimal ${MAX_FILES} berkas lampiran per keluhan.`);
      e.target.value = "";
      return;
    }

    for (const file of selected) {
      if (file.size > MAX_FILE_BYTES) {
        setError(`Berkas "${file.name}" melebihi batas maksimal 5 MB.`);
        e.target.value = "";
        return;
      }
      if (!/\.(jpe?g|png|pdf)$/i.test(file.name)) {
        setError(`Format "${file.name}" tidak diizinkan. Hanya JPG, PNG, atau PDF.`);
        e.target.value = "";
        return;
      }
    }

    setError(null);
    setFiles(merged);
    e.target.value = "";
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const fd = new FormData();
      fd.set("reporterName", reporterName.trim());
      if (reporterCompany.trim()) fd.set("reporterCompany", reporterCompany.trim());
      if (reporterContact.trim()) fd.set("reporterContact", reporterContact.trim());
      if (projectId) fd.set("projectId", projectId);
      if (!projectId && projectNameManual.trim()) fd.set("projectNameManual", projectNameManual.trim());
      fd.set("complaintType", complaintType);
      fd.set("urgency", urgency);
      fd.set("title", title.trim());
      fd.set("description", description.trim());
      if (assignedPersonnelId) fd.set("assignedPersonnelId", assignedPersonnelId);

      for (const file of files) {
        fd.append("attachments", file, file.name);
      }

      const created = await createManualComplaint(fd);
      resetForm();
      onCreated(created);
    } catch (err) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Gagal mencatat keluhan manual.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[calc(100%-1.5rem)] max-w-2xl rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/60"
    >
      <div className="flex max-h-[88dvh] flex-col">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Catat Keluhan Non-Portal (Telepon / WA / Surat)
            </h3>
            <p className="text-[11px] text-slate-500">
              Tiket langsung masuk kolom Open dengan target SLA 48 jam WIB.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup form input keluhan manual"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
          >
            ✕
          </button>
        </div>

        <form id="manual-complaint-form" onSubmit={handleSubmit} className="flex-1 space-y-3.5 overflow-y-auto p-5 text-xs">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 font-semibold text-rose-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="font-bold text-slate-700">Nama Pelapor *</span>
              <input
                type="text"
                required
                minLength={2}
                value={reporterName}
                onChange={(e) => setReporterName(e.target.value)}
                placeholder="Nama klien / pelapor"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-bold text-slate-700">Instansi / Perusahaan</span>
              <input
                type="text"
                value={reporterCompany}
                onChange={(e) => setReporterCompany(e.target.value)}
                placeholder="PT KAI / PT MRT / Kemenhub"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="font-bold text-slate-700">Kontak (Telepon / Email)</span>
              <input
                type="text"
                value={reporterContact}
                onChange={(e) => setReporterContact(e.target.value)}
                placeholder="08xx / email@instansi.co.id"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-bold text-slate-700">Proyek Terkait</span>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              >
                <option value="">-- Umum / Input Manual --</option>
                {projectOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {!projectId && (
            <label className="block space-y-1">
              <span className="font-bold text-slate-700">Nama Proyek / Unit (Opsional)</span>
              <input
                type="text"
                value={projectNameManual}
                onChange={(e) => setProjectNameManual(e.target.value)}
                placeholder="Kosongkan untuk Umum / Non-Kontrak"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </label>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block space-y-1">
              <span className="font-bold text-slate-700">Klasifikasi *</span>
              <select
                value={complaintType}
                onChange={(e) => setComplaintType(e.target.value as "TEKNIS" | "NON_TEKNIS")}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              >
                <option value="TEKNIS">Teknis</option>
                <option value="NON_TEKNIS">Non-Teknis</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-bold text-slate-700">Urgensi *</span>
              <select
                value={urgency}
                onChange={(e) => setUrgency(e.target.value as ComplaintUrgencyValue)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
              >
                <option value="RENDAH">Rendah</option>
                <option value="SEDANG">Sedang</option>
                <option value="TINGGI">Tinggi</option>
                <option value="KRITIS">Kritis</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-bold text-slate-700">PIC Awal (Opsional)</span>
              <select
                value={assignedPersonnelId}
                onChange={(e) => setAssignedPersonnelId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              >
                <option value="">-- Belum Ditetapkan --</option>
                {personnelOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-bold text-slate-700">Judul / Pokok Keluhan *</span>
            <input
              type="text"
              required
              minLength={5}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ringkasan kendala minimal 5 karakter"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-bold text-slate-700">Uraian Lengkap Kendala *</span>
            <textarea
              required
              minLength={10}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Kronologi dan lokasi kendala (minimal 10 karakter)..."
              className="w-full rounded-xl border border-slate-200 p-3 text-xs"
            />
          </label>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <label className="block space-y-1">
              <span className="font-bold text-slate-700">
                Lampiran Bukti Opsional (Maks. 3 file, JPG/PNG/PDF, maks. 5 MB/file)
              </span>
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.pdf"
                multiple
                onChange={handleFileChange}
                className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--c-lrs-blue)] file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white"
              />
            </label>
            {files.length > 0 && (
              <ul className="space-y-1">
                {files.map((file, idx) => (
                  <li
                    key={`${file.name}-${idx}`}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="truncate font-semibold text-slate-700">
                      {file.name} ({(file.size / 1024).toFixed(1)} KB)
                    </span>
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="font-bold text-rose-600 hover:underline"
                    >
                      Hapus
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </form>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            Batal
          </button>
          <button
            type="submit"
            form="manual-complaint-form"
            disabled={submitting}
            className="rounded-xl bg-[var(--c-lrs-blue)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--c-lrs-blue-dark)] disabled:opacity-50"
          >
            {submitting ? "Menyimpan..." : "Simpan Keluhan"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
