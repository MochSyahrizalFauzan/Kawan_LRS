"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import type {
  ComplaintType,
  ComplaintUrgency,
  PublicContextResponse,
  SubmitPublicComplaintResponse,
} from "@kawan-lrs/shared";
import { SmapConfirmationCard } from "@/components/smap-confirmation-card";
import { ApiError, createIdempotencyKey } from "@/lib/api-client";
import { fetchPublicContext, submitPublicComplaint } from "./api";
import { getPublicPortalCopy } from "./i18n";
import { usePublicPortal } from "./PublicPortalContext";
import { TurnstileWidget } from "./TurnstileWidget";

const COMPLAINT_DRAFT_STORAGE_KEY = "kawan_lrs_draft_complaint_v1";
const MAX_FILES = 3;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_SET = new Set(["image/jpeg", "image/png", "application/pdf"]);

interface StoredComplaintDraft {
  readonly idempotencyKey: string;
  readonly reporterName: string;
  readonly reporterCompany: string;
  readonly reporterContact: string;
  readonly projectId: string;
  readonly customProjectName: string;
  readonly complaintType: ComplaintType;
  readonly urgency: ComplaintUrgency;
  readonly title: string;
  readonly description: string;
}

export function ComplaintFormView() {
  const { lang, qrCode, buildPublicHref } = usePublicPortal();
  const copy = getPublicPortalCopy(lang);
  const isEn = lang === "en";

  const formStartedAtRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    formStartedAtRef.current = Date.now();
  }, []);

  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => createIdempotencyKey());
  const [contextData, setContextData] = useState<PublicContextResponse | null>(null);
  const [loadingContext, setLoadingContext] = useState(true);

  const [reporterName, setReporterName] = useState("");
  const [reporterCompany, setReporterCompany] = useState("");
  const [reporterContact, setReporterContact] = useState("");
  const [projectId, setProjectId] = useState("");
  const [customProjectName, setCustomProjectName] = useState("");
  const [complaintType, setComplaintType] = useState<ComplaintType>("TEKNIS");
  const [urgency, setUrgency] = useState<ComplaintUrgency>("SEDANG");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SubmitPublicComplaintResponse | null>(null);

  const handleTurnstileToken = useCallback((token: string | null) => {
    setTurnstileToken(token);
  }, []);

  // Muat draf teks autosave lokal
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const raw = window.localStorage.getItem(COMPLAINT_DRAFT_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as Partial<StoredComplaintDraft>;
        if (parsed.idempotencyKey) setIdempotencyKey(parsed.idempotencyKey);
        if (parsed.reporterName) setReporterName(parsed.reporterName);
        if (parsed.reporterCompany) setReporterCompany(parsed.reporterCompany);
        if (parsed.reporterContact) setReporterContact(parsed.reporterContact);
        if (parsed.projectId) setProjectId(parsed.projectId);
        if (parsed.customProjectName) setCustomProjectName(parsed.customProjectName);
        if (parsed.complaintType) setComplaintType(parsed.complaintType);
        if (parsed.urgency) setUrgency(parsed.urgency);
        if (parsed.title) setTitle(parsed.title);
        if (parsed.description) setDescription(parsed.description);
      } catch {
        // Ignore corrupted draft
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Muat daftar proyek aktif + konteks QR read-only (tidak menaikkan openCount)
  useEffect(() => {
    let cancelled = false;
    fetchPublicContext(qrCode)
      .then((res) => {
        if (cancelled) return;
        setContextData(res);
        const qr = res.qrContext;
        if (qr) {
          if (qr.project?.id) setProjectId(qr.project.id);
          if (qr.prefill.clientName) setReporterName((prev) => prev || qr.prefill.clientName || "");
          if (qr.prefill.clientInstitution) {
            setReporterCompany((prev) => prev || qr.prefill.clientInstitution || "");
          } else if (qr.project?.clientName) {
            setReporterCompany((prev) => prev || qr.project?.clientName || "");
          }
          if (qr.prefill.clientPhone) setReporterContact((prev) => prev || qr.prefill.clientPhone || "");
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingContext(false);
      });

    return () => {
      cancelled = true;
    };
  }, [qrCode]);

  // Autosave draf teks ke localStorage
  useEffect(() => {
    if (receipt) return;
    try {
      const draft: StoredComplaintDraft = {
        idempotencyKey,
        reporterName,
        reporterCompany,
        reporterContact,
        projectId,
        customProjectName,
        complaintType,
        urgency,
        title,
        description,
      };
      window.localStorage.setItem(COMPLAINT_DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // Ignore storage error
    }
  }, [
    receipt,
    idempotencyKey,
    reporterName,
    reporterCompany,
    reporterContact,
    projectId,
    customProjectName,
    complaintType,
    urgency,
    title,
    description,
  ]);

  const qrContext = contextData?.qrContext ?? null;

  function handleFileSelection(e: ChangeEvent<HTMLInputElement>) {
    setErrorMsg(null);
    const chosen = Array.from(e.target.files ?? []);
    if (chosen.length === 0) return;

    const merged = [...files];
    for (const file of chosen) {
      if (merged.length >= MAX_FILES) {
        setErrorMsg(
          isEn
            ? `Maximum ${MAX_FILES} attachments allowed per report.`
            : `Maksimal ${MAX_FILES} berkas lampiran per pengiriman laporan.`,
        );
        break;
      }
      if (!ALLOWED_MIME_SET.has(file.type)) {
        setErrorMsg(
          isEn
            ? `File "${file.name}" is not supported. Only JPG, PNG, and PDF files are allowed.`
            : `Berkas "${file.name}" ditolak. Hanya format JPG, PNG, dan PDF yang diperbolehkan.`,
        );
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        setErrorMsg(
          isEn
            ? `File "${file.name}" exceeds the 5 MB limit.`
            : `Ukuran berkas "${file.name}" melebihi batas maksimal 5 MB.`,
        );
        continue;
      }
      merged.push(file);
    }

    setFiles(merged);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function removeFile(index: number) {
    setFiles((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!consentAccepted) {
      setErrorMsg(
        isEn
          ? "Please accept the data processing consent before submitting."
          : "Harap centang persetujuan pemrosesan data (UU PDP) sebelum mengirim.",
      );
      return;
    }

    const formData = new FormData();
    formData.set("reporterName", reporterName.trim());
    if (reporterCompany.trim()) formData.set("reporterCompany", reporterCompany.trim());
    formData.set("reporterContact", reporterContact.trim());

    const resolvedProjectId = qrContext?.project?.id ?? projectId;
    if (resolvedProjectId) {
      formData.set("projectId", resolvedProjectId);
    } else if (customProjectName.trim()) {
      formData.set("customProjectName", customProjectName.trim());
    }

    formData.set("complaintType", complaintType);
    formData.set("urgency", urgency);
    formData.set("title", title.trim());
    formData.set("description", description.trim());
    formData.set("language", lang);
    formData.set("consentAccepted", "true");
    formData.set("formStartedAt", String(formStartedAtRef.current));
    if (honeypot) formData.set("honeypot", honeypot);
    if (qrContext?.shortCode) formData.set("qrShortCode", qrContext.shortCode);
    if (turnstileToken) formData.set("turnstileToken", turnstileToken);

    for (const file of files) {
      formData.append("attachments", file, file.name);
    }

    setSubmitting(true);
    try {
      const res = await submitPublicComplaint(formData, idempotencyKey);
      setReceipt(res);
      try {
        window.localStorage.removeItem(COMPLAINT_DRAFT_STORAGE_KEY);
      } catch {
        // Ignore storage error
      }
    } catch (error) {
      setErrorMsg(
        error instanceof ApiError
          ? error.message
          : isEn
            ? "Failed to submit complaint. Please check your input and try again."
            : "Gagal mengirim laporan keluhan. Silakan periksa isian Anda dan coba kembali.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleResetForNew() {
    setReceipt(null);
    setTitle("");
    setDescription("");
    setFiles([]);
    setConsentAccepted(false);
    setIdempotencyKey(createIdempotencyKey());
    formStartedAtRef.current = Date.now();
  }

  if (receipt) {
    return (
      <SmapConfirmationCard
        lang={lang}
        variant="complaint"
        submittedAtWib={receipt.submittedAtWib}
        projectLabel={receipt.projectName}
        attachmentCount={receipt.attachmentCount}
        smapUrl={receipt.smapUrl}
        gatewayHref={buildPublicHref("/")}
        onReset={handleResetForNew}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <Link
          href={buildPublicHref("/")}
          className="inline-flex items-center rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          {copy.backToGateway}
        </Link>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
        <p className="text-xs font-extrabold tracking-wider text-[var(--c-lrs-red)] uppercase">
          {copy.complaintHeaderBadge}
        </p>
        <h1 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
          {copy.complaintTitle}
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">{copy.complaintSubtitle}</p>
        <div className="mt-3.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs font-medium text-amber-950">
          {copy.oneWayNotice}
        </div>
      </section>

      <form onSubmit={handleSubmit} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
        {/* Honeypot tersembunyi anti-bot */}
        <div className="hidden" aria-hidden="true">
          <label htmlFor="complaint-honeypot">Website</label>
          <input
            id="complaint-honeypot"
            name="honeypot"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
          />
        </div>

        {/* Identitas Pelapor */}
        <div className="grid grid-cols-1 gap-3.5 text-sm sm:grid-cols-2">
          <div>
            <label htmlFor="complaint-reporter-name" className="mb-1 block text-xs font-bold text-slate-700">
              {copy.reporterNameLabel} <span className="text-rose-500">*</span>
            </label>
            <input
              id="complaint-reporter-name"
              name="reporterName"
              type="text"
              required
              minLength={2}
              autoComplete="name"
              value={reporterName}
              onChange={(e) => setReporterName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="complaint-reporter-company" className="mb-1 block text-xs font-bold text-slate-700">
              {copy.reporterCompanyLabel}
            </label>
            <input
              id="complaint-reporter-company"
              name="reporterCompany"
              type="text"
              autoComplete="organization"
              value={reporterCompany}
              onChange={(e) => setReporterCompany(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="complaint-reporter-contact" className="mb-1 block text-xs font-bold text-slate-700">
              {copy.reporterContactLabel} <span className="text-rose-500">*</span>
            </label>
            <input
              id="complaint-reporter-contact"
              name="reporterContact"
              type="text"
              required
              minLength={5}
              value={reporterContact}
              onChange={(e) => setReporterContact(e.target.value)}
              placeholder="nama@perusahaan.co.id / 0812xxxxxxxx"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
            />
          </div>

          {/* Proyek / Unit Terkait */}
          {qrContext?.project ? (
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs sm:col-span-2">
              <span className="font-mono font-bold text-[var(--c-lrs-blue)]">{qrContext.project.code}</span>{" "}
              — <strong>{qrContext.project.name}</strong>
            </div>
          ) : (
            <>
              <div className="sm:col-span-2">
                <label htmlFor="complaint-project-id" className="mb-1 block text-xs font-bold text-slate-700">
                  {copy.projectLabel}
                </label>
                <select
                  id="complaint-project-id"
                  name="projectId"
                  disabled={loadingContext}
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
                >
                  <option value="">{copy.projectGeneralOption}</option>
                  {(contextData?.projects ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.code}] {p.name}
                    </option>
                  ))}
                </select>
              </div>
              {!projectId && (
                <div className="sm:col-span-2">
                  <label htmlFor="complaint-custom-project" className="mb-1 block text-xs font-bold text-slate-700">
                    {isEn ? "Project / Unit Name (Optional)" : "Nama Proyek / Unit Terkait (Opsional)"}
                  </label>
                  <input
                    id="complaint-custom-project"
                    name="customProjectName"
                    type="text"
                    value={customProjectName}
                    onChange={(e) => setCustomProjectName(e.target.value)}
                    placeholder={copy.customProjectPlaceholder}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
                  />
                </div>
              )}
            </>
          )}

          {/* Klasifikasi & Urgensi */}
          <div>
            <label htmlFor="complaint-type" className="mb-1 block text-xs font-bold text-slate-700">
              {copy.complaintTypeLabel} <span className="text-rose-500">*</span>
            </label>
            <select
              id="complaint-type"
              name="complaintType"
              value={complaintType}
              onChange={(e) => setComplaintType(e.target.value as ComplaintType)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
            >
              <option value="TEKNIS">{copy.complaintTypeTeknis}</option>
              <option value="NON_TEKNIS">{copy.complaintTypeNonTeknis}</option>
            </select>
          </div>

          <div>
            <label htmlFor="complaint-urgency" className="mb-1 block text-xs font-bold text-slate-700">
              {copy.urgencyLabel} <span className="text-rose-500">*</span>
            </label>
            <select
              id="complaint-urgency"
              name="urgency"
              value={urgency}
              onChange={(e) => setUrgency(e.target.value as ComplaintUrgency)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
            >
              <option value="RENDAH">{isEn ? "Low" : "Rendah"}</option>
              <option value="SEDANG">{isEn ? "Medium" : "Sedang"}</option>
              <option value="TINGGI">{isEn ? "High" : "Tinggi"}</option>
              <option value="KRITIS">{isEn ? "Critical" : "Kritis"}</option>
            </select>
          </div>

          {/* Judul & Uraian */}
          <div className="sm:col-span-2">
            <label htmlFor="complaint-title" className="mb-1 block text-xs font-bold text-slate-700">
              {copy.complaintTitleLabel} <span className="text-rose-500">*</span>
            </label>
            <input
              id="complaint-title"
              name="title"
              type="text"
              required
              minLength={5}
              maxLength={191}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="complaint-description" className="mb-1 block text-xs font-bold text-slate-700">
              {copy.complaintDescLabel} <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="complaint-description"
              name="description"
              required
              minLength={10}
              maxLength={4000}
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
            />
          </div>

          {/* Unggah Lampiran Opsional (Maks. 3 file, 5 MB/file, JPG/PNG/PDF) */}
          <div className="sm:col-span-2">
            <label htmlFor="complaint-attachments" className="mb-1 block text-xs font-bold text-slate-700">
              {copy.attachmentsLabel}
            </label>
            <input
              ref={fileInputRef}
              id="complaint-attachments"
              name="attachments"
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
              disabled={files.length >= MAX_FILES}
              onChange={handleFileSelection}
              className="block w-full rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--c-lrs-blue)] file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white hover:file:bg-[var(--c-lrs-blue-dark)] disabled:opacity-60"
            />
            <p className="mt-1 text-[11px] text-slate-500">{copy.attachmentsHint}</p>

            {files.length > 0 && (
              <ul className="mt-2.5 space-y-1.5">
                {files.map((f, idx) => (
                  <li
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-slate-800">
                      {f.name}{" "}
                      <span className="font-mono text-[11px] text-slate-500">
                        ({(f.size / 1024).toFixed(1)} KB)
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => removeFile(idx)}
                      className="shrink-0 rounded-lg border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                    >
                      {isEn ? "Remove" : "Hapus"}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <TurnstileWidget onToken={handleTurnstileToken} />

        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs leading-relaxed text-slate-700">
          <input
            id="complaint-consent"
            name="consentAccepted"
            type="checkbox"
            required
            checked={consentAccepted}
            onChange={(e) => setConsentAccepted(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-[var(--c-lrs-blue)]"
          />
          <span>{copy.consentLabel}</span>
        </label>

        {errorMsg && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-900">
            {errorMsg}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[var(--c-lrs-red)] px-6 py-3 text-sm font-extrabold text-white shadow-xs transition-colors hover:bg-red-700 sm:w-auto disabled:opacity-60"
          >
            {submitting ? copy.submittingBtn : copy.submitComplaintBtn}
          </button>
        </div>
      </form>
    </div>
  );
}
