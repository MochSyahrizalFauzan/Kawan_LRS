"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";
import {
  COMPANY_NAME,
  type ComplaintType,
  type ComplaintUrgency,
  type PublicContextResponse,
  type SubmitPublicComplaintResponse,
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

const URGENCY_OPTIONS: ReadonlyArray<{
  readonly value: ComplaintUrgency;
  readonly labelId: string;
  readonly labelEn: string;
  readonly dotClass: string;
  readonly hoverBorderClass: string;
  readonly activeClasses: string;
}> = [
  {
    value: "RENDAH",
    labelId: "Rendah",
    labelEn: "Low",
    dotClass: "bg-emerald-500",
    hoverBorderClass: "hover:border-emerald-300",
    activeClasses: "border-emerald-500 bg-emerald-50/90 text-emerald-800 ring-2 ring-emerald-100",
  },
  {
    value: "SEDANG",
    labelId: "Sedang",
    labelEn: "Medium",
    dotClass: "bg-blue-600",
    hoverBorderClass: "hover:border-blue-300",
    activeClasses: "border-blue-600 bg-blue-50/90 text-[#003B73] ring-2 ring-blue-100",
  },
  {
    value: "TINGGI",
    labelId: "Tinggi",
    labelEn: "High",
    dotClass: "bg-amber-500",
    hoverBorderClass: "hover:border-amber-300",
    activeClasses: "border-amber-500 bg-amber-50/90 text-amber-800 ring-2 ring-amber-100",
  },
  {
    value: "KRITIS",
    labelId: "Kritis",
    labelEn: "Critical",
    dotClass: "bg-rose-600",
    hoverBorderClass: "hover:border-rose-300",
    activeClasses: "border-rose-600 bg-rose-50/90 text-rose-800 ring-2 ring-rose-100",
  },
];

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
  const [isDragging, setIsDragging] = useState(false);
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

  function appendValidatedFiles(chosen: File[]) {
    setErrorMsg(null);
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
  }

  function handleFileSelection(e: ChangeEvent<HTMLInputElement>) {
    appendValidatedFiles(Array.from(e.target.files ?? []));
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    if (files.length >= MAX_FILES) return;
    appendValidatedFiles(Array.from(e.dataTransfer.files ?? []));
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
    const typeLabel =
      complaintType === "TEKNIS" ? copy.complaintTypeTeknis : copy.complaintTypeNonTeknis;

    return (
      <SmapConfirmationCard
        lang={lang}
        variant="complaint"
        submittedAtWib={receipt.submittedAtWib}
        projectLabel={receipt.projectName}
        categoryLabel={typeLabel}
        attachmentCount={receipt.attachmentCount}
        smapUrl={receipt.smapUrl}
        gatewayHref={buildPublicHref("/")}
        onReset={handleResetForNew}
      />
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Hero Banner Pusat Keluhan (Identik clients/complaint.blade.php, copy satu arah SDLC) */}
      <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#003B73] p-5 text-white shadow-xl shadow-[#003B73]/20 sm:p-6 md:p-7">
        <div
          className="absolute top-0 right-0 left-0 h-1 bg-gradient-to-r from-[#D32F2F] via-[#F59E0B] to-[#38BDF8]"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -right-8 -bottom-6 h-[160px] w-[220px] bg-contain bg-right-bottom bg-no-repeat opacity-25 mix-blend-luminosity sm:w-[320px] md:right-0 md:bottom-0 md:h-full"
          style={{
            backgroundImage: "url('/images/bg-railway-control.jpg')",
            maskImage: "linear-gradient(to left, rgba(0,0,0,1) 25%, transparent 95%)",
            WebkitMaskImage: "linear-gradient(to left, rgba(0,0,0,1) 25%, transparent 95%)",
          }}
          aria-hidden="true"
        />

        <div className="relative z-10 max-w-2xl space-y-2">
          <span className="inline-flex items-center rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[10px] font-extrabold tracking-wider text-sky-200 uppercase">
            {copy.complaintHeaderBadge}
          </span>
          <h1 className="text-xl font-black tracking-tight text-white sm:text-2xl md:text-3xl">
            {isEn ? "Customer Complaint Center" : "Pusat Keluhan Pelanggan"}
          </h1>
          <p className="text-xs leading-relaxed text-blue-100/90 sm:text-sm">
            {isEn
              ? `Report technical, project execution, or maintenance issues at any time. Every report is routed internally to ${COMPANY_NAME} with our 48-hour SLA commitment.`
              : `Laporkan kendala teknis, pelaksanaan proyek, atau layanan pemeliharaan kapan saja. Setiap laporan diteruskan secara internal ke tim ${COMPANY_NAME} dengan komitmen SLA 48 jam.`}
          </p>
        </div>
      </section>

      {/* Kartu Formulir Laporan Keluhan (Identik clients/complaint.blade.php) */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_4px_20px_-4px_rgba(15,23,42,0.06)] sm:p-6 md:p-8">
        <form onSubmit={handleSubmit} className="space-y-6">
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

          {/* Informasi Saluran Satu Arah */}
          <div className="flex items-start gap-2.5 rounded-xl border border-sky-200/80 bg-sky-50/70 px-4 py-3 text-xs leading-relaxed text-slate-700">
            <svg
              className="mt-0.5 h-4 w-4 shrink-0 text-sky-700"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
            <p>{copy.oneWayNotice}</p>
          </div>

          {/* Bagian 1: Identitas Pelapor & Proyek */}
          <div className="space-y-4">
            <div className="border-b border-slate-100 pb-2.5">
              <h2 className="text-sm font-extrabold text-slate-800 md:text-base">
                {isEn ? "Reporter & Project Identity" : "Identitas Pelapor & Proyek"}
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="complaint-reporter-name"
                  className="block text-xs font-bold tracking-wide text-slate-700 uppercase"
                >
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
                  placeholder={isEn ? "e.g. Budi Santoso" : "Contoh: Ir. Budi Santoso"}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs font-semibold text-slate-800 placeholder-slate-400 transition-all outline-none focus:border-[#003B73] focus:bg-white focus:ring-2 focus:ring-blue-100 sm:text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="complaint-reporter-company"
                  className="block text-xs font-bold tracking-wide text-slate-700 uppercase"
                >
                  {copy.reporterCompanyLabel}
                </label>
                <input
                  id="complaint-reporter-company"
                  name="reporterCompany"
                  type="text"
                  autoComplete="organization"
                  value={reporterCompany}
                  onChange={(e) => setReporterCompany(e.target.value)}
                  placeholder="PT Kereta Api Indonesia (Persero)"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs font-semibold text-slate-800 placeholder-slate-400 transition-all outline-none focus:border-[#003B73] focus:bg-white focus:ring-2 focus:ring-blue-100 sm:text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="complaint-reporter-contact"
                className="block text-xs font-bold tracking-wide text-slate-700 uppercase"
              >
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
                placeholder="nama@instansi.co.id / 0812xxxxxxxx"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs font-semibold text-slate-800 placeholder-slate-400 transition-all outline-none focus:border-[#003B73] focus:bg-white focus:ring-2 focus:ring-blue-100 sm:text-sm"
              />
            </div>

            {/* Proyek / Unit Terkait */}
            {qrContext?.project ? (
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs text-slate-800">
                <span className="font-mono font-bold text-[#003B73]">{qrContext.project.code}</span>{" "}
                — <strong>{qrContext.project.name}</strong>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="complaint-project-id"
                    className="block text-xs font-bold tracking-wide text-slate-700 uppercase"
                  >
                    {copy.projectLabel}
                  </label>
                  <div className="relative">
                    <select
                      id="complaint-project-id"
                      name="projectId"
                      disabled={loadingContext}
                      value={projectId}
                      onChange={(e) => setProjectId(e.target.value)}
                      className="w-full cursor-pointer appearance-none rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 pr-10 text-xs font-semibold text-slate-800 transition-all outline-none focus:border-[#003B73] focus:bg-white focus:ring-2 focus:ring-blue-100 sm:text-sm"
                    >
                      <option value="">{copy.projectGeneralOption}</option>
                      {(contextData?.projects ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          [{p.code}] {p.name}
                        </option>
                      ))}
                    </select>
                    <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true">
                      <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                      </svg>
                    </span>
                  </div>
                </div>

                {!projectId && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="complaint-custom-project"
                      className="block text-xs font-bold tracking-wide text-slate-700 uppercase"
                    >
                      {isEn ? "Project / Unit Name" : "Nama Proyek / Unit Terkait"}{" "}
                      <span className="font-semibold text-slate-400 normal-case">
                        ({isEn ? "Optional" : "Opsional"})
                      </span>
                    </label>
                    <input
                      id="complaint-custom-project"
                      name="customProjectName"
                      type="text"
                      value={customProjectName}
                      onChange={(e) => setCustomProjectName(e.target.value)}
                      placeholder={copy.customProjectPlaceholder}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs font-semibold text-slate-800 placeholder-slate-400 transition-all outline-none focus:border-[#003B73] focus:bg-white focus:ring-2 focus:ring-blue-100 sm:text-sm"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bagian 2: Klasifikasi & 4 Kartu Radio Urgensi */}
          <div className="space-y-4 border-t border-slate-100 pt-4">
            <div className="space-y-1.5">
              <label
                htmlFor="complaint-type"
                className="block text-xs font-bold tracking-wide text-slate-700 uppercase"
              >
                {copy.complaintTypeLabel} <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <select
                  id="complaint-type"
                  name="complaintType"
                  value={complaintType}
                  onChange={(e) => setComplaintType(e.target.value as ComplaintType)}
                  className="w-full cursor-pointer appearance-none rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 pr-10 text-xs font-semibold text-slate-800 transition-all outline-none focus:border-[#003B73] focus:bg-white focus:ring-2 focus:ring-blue-100 sm:text-sm"
                >
                  <option value="TEKNIS">{copy.complaintTypeTeknis}</option>
                  <option value="NON_TEKNIS">{copy.complaintTypeNonTeknis}</option>
                </select>
                <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true">
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </span>
              </div>
            </div>

            {/* Tingkat Urgensi — 4 Tombol Kartu Interaktif */}
            <fieldset className="space-y-2">
              <legend className="block text-xs font-bold tracking-wide text-slate-700 uppercase">
                {copy.urgencyLabel} <span className="text-rose-500">*</span>
              </legend>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4" role="radiogroup">
                {URGENCY_OPTIONS.map((opt) => {
                  const checked = urgency === opt.value;
                  return (
                    <label
                      key={opt.value}
                      className={[
                        "relative flex cursor-pointer items-center gap-2.5 rounded-xl border p-3.5 shadow-2xs transition-all",
                        checked
                          ? opt.activeClasses
                          : `border-slate-200/90 bg-slate-50/80 text-slate-700 hover:bg-white ${opt.hoverBorderClass}`,
                      ].join(" ")}
                    >
                      <input
                        type="radio"
                        name="urgency"
                        value={opt.value}
                        checked={checked}
                        onChange={() => setUrgency(opt.value)}
                        className="sr-only"
                      />
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${opt.dotClass}`} aria-hidden="true" />
                      <span className="text-xs font-extrabold">{isEn ? opt.labelEn : opt.labelId}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </div>

          {/* Bagian 3: Judul, Uraian & Dropzone Lampiran */}
          <div className="space-y-4 border-t border-slate-100 pt-4">
            <div className="space-y-1.5">
              <label
                htmlFor="complaint-title"
                className="block text-xs font-bold tracking-wide text-slate-700 uppercase"
              >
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
                placeholder={
                  isEn
                    ? "e.g. Point machine sensor reading fluctuation at Station X"
                    : "Contoh: Fluktuasi pembacaan sensor wesel Stasiun X"
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs font-semibold text-slate-800 placeholder-slate-400 transition-all outline-none focus:border-[#003B73] focus:bg-white focus:ring-2 focus:ring-blue-100 sm:text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="complaint-description"
                className="block text-xs font-bold tracking-wide text-slate-700 uppercase"
              >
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
                placeholder={
                  isEn
                    ? "Describe the location, chronology, and operational impact..."
                    : "Jelaskan lokasi, kronologi kejadian, serta dampak terhadap operasional..."
                }
                className="min-h-[120px] w-full resize-y rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs leading-relaxed text-slate-800 placeholder-slate-400 transition-all outline-none focus:border-[#003B73] focus:bg-white focus:ring-2 focus:ring-blue-100 sm:text-sm"
              />
            </div>

            {/* Dropzone Unggah Bukti Pendukung (JPG/PNG/PDF, Maks. 3 berkas × 5 MB) */}
            <div className="space-y-2">
              <label
                htmlFor="complaint-attachments"
                className="block text-xs font-bold tracking-wide text-slate-700 uppercase"
              >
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
                className="hidden"
              />

              <div
                role="button"
                tabIndex={files.length >= MAX_FILES ? -1 : 0}
                aria-disabled={files.length >= MAX_FILES}
                onClick={() => {
                  if (files.length < MAX_FILES) fileInputRef.current?.click();
                }}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && files.length < MAX_FILES) {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (files.length < MAX_FILES) setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={[
                  "group rounded-xl border-2 border-dashed p-5 text-center transition-all",
                  files.length >= MAX_FILES
                    ? "cursor-not-allowed border-slate-200 bg-slate-100/80 opacity-65"
                    : isDragging
                      ? "cursor-pointer border-[#003B73] bg-blue-50/70"
                      : "cursor-pointer border-slate-200 bg-slate-50/70 hover:border-[#003B73] hover:bg-blue-50/40",
                ].join(" ")}
              >
                <div className="mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#003B73] transition-colors group-hover:bg-[#003B73] group-hover:text-white">
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13"
                    />
                  </svg>
                </div>
                <div className="text-xs font-bold text-slate-700 group-hover:text-[#003B73]">
                  {files.length >= MAX_FILES
                    ? isEn
                      ? `Maximum ${MAX_FILES} attachments selected`
                      : `Batas maksimal ${MAX_FILES} lampiran tercapai`
                    : isEn
                      ? "Click or drag files to attach supporting evidence"
                      : "Klik atau seret berkas untuk melampirkan bukti pendukung"}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">{copy.attachmentsHint}</div>
              </div>

              {files.length > 0 && (
                <ul className="space-y-2 pt-1">
                  {files.map((f, idx) => (
                    <li
                      key={`${f.name}-${idx}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#003B73] text-white">
                          <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                            />
                          </svg>
                        </span>
                        <span className="truncate font-bold text-slate-800">
                          {f.name}{" "}
                          <span className="font-mono text-[11px] font-medium text-slate-500">
                            ({(f.size / 1024).toFixed(1)} KB)
                          </span>
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFile(idx)}
                        className="shrink-0 cursor-pointer font-bold text-rose-600 hover:underline"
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
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-[#003B73]"
            />
            <span>{copy.consentLabel}</span>
          </label>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
            >
              <svg
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v2m0 4h.01M10.29 3.86l-7.5 13A1 1 0 003.65 18h16.7a1 1 0 00.86-1.5l-7.5-13a1 1 0 00-1.72 0z"
                />
              </svg>
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
          )}

          <div className="pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#003B73] px-6 py-3.5 text-sm font-extrabold text-white shadow-md shadow-[#003B73]/25 transition-all hover:bg-[#002B54] hover:shadow-lg active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>{submitting ? copy.submittingBtn : copy.submitComplaintBtn}</span>
              <svg className="h-4 w-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
