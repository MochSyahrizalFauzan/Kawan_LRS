"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  LOW_SATISFACTION_THRESHOLD,
  MIN_LOW_SCORE_REASON_LENGTH,
  SURVEY_CATEGORIES,
  type PublicContextResponse,
  type SubmitPublicSurveyResponse,
  type SurveyCategoryCode,
} from "@kawan-lrs/shared";
import { SmapConfirmationCard } from "@/components/smap-confirmation-card";
import { ApiError, createIdempotencyKey } from "@/lib/api-client";
import { fetchPublicContext, submitPublicSurvey } from "./api";
import { getPublicPortalCopy } from "./i18n";
import { usePublicPortal } from "./PublicPortalContext";
import { TurnstileWidget } from "./TurnstileWidget";

const SURVEY_DRAFT_STORAGE_KEY = "kawan_lrs_draft_survey_v1";

interface AnswerDraft {
  readonly importance: number;
  readonly satisfaction: number;
  readonly reason: string;
}

interface StoredSurveyDraft {
  readonly idempotencyKey: string;
  readonly category: SurveyCategoryCode | null;
  readonly isAnonymous: boolean;
  readonly clientName: string;
  readonly clientInstitution: string;
  readonly clientSection: string;
  readonly clientRole: string;
  readonly clientPhone: string;
  readonly clientEmail: string;
  readonly projectId: string;
  readonly customProjectName: string;
  readonly generalNotes: string;
  readonly answersByCode: Record<string, AnswerDraft>;
}

const SCORE_OPTIONS = [1, 2, 3, 4, 5] as const;

export function SurveyFormView() {
  const { lang, qrCode, visitCode, lockedCategoryParam, buildPublicHref } = usePublicPortal();
  const copy = getPublicPortalCopy(lang);
  const isEn = lang === "en";

  const formStartedAtRef = useRef<number>(0);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => createIdempotencyKey());

  useEffect(() => {
    formStartedAtRef.current = Date.now();
  }, []);
  const [contextData, setContextData] = useState<PublicContextResponse | null>(null);
  const [loadingContext, setLoadingContext] = useState(true);

  const [selectedCategory, setSelectedCategory] = useState<SurveyCategoryCode | null>(
    lockedCategoryParam,
  );
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [clientName, setClientName] = useState("");
  const [clientInstitution, setClientInstitution] = useState("");
  const [clientSection, setClientSection] = useState("");
  const [clientRole, setClientRole] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [projectId, setProjectId] = useState("");
  const [customProjectName, setCustomProjectName] = useState("");
  const [generalNotes, setGeneralNotes] = useState("");
  const [answersByCode, setAnswersByCode] = useState<Record<string, AnswerDraft>>({});
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SubmitPublicSurveyResponse | null>(null);

  const handleTurnstileToken = useCallback((token: string | null) => {
    setTurnstileToken(token);
  }, []);

  // Muat draf autosave lokal secara aman tanpa hydration mismatch
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const raw = window.localStorage.getItem(SURVEY_DRAFT_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as Partial<StoredSurveyDraft>;
        if (parsed.idempotencyKey) setIdempotencyKey(parsed.idempotencyKey);
        if (!lockedCategoryParam && parsed.category) setSelectedCategory(parsed.category);
        if (typeof parsed.isAnonymous === "boolean") setIsAnonymous(parsed.isAnonymous);
        if (parsed.clientName) setClientName(parsed.clientName);
        if (parsed.clientInstitution) setClientInstitution(parsed.clientInstitution);
        if (parsed.clientSection) setClientSection(parsed.clientSection);
        if (parsed.clientRole) setClientRole(parsed.clientRole);
        if (parsed.clientPhone) setClientPhone(parsed.clientPhone);
        if (parsed.clientEmail) setClientEmail(parsed.clientEmail);
        if (parsed.projectId) setProjectId(parsed.projectId);
        if (parsed.customProjectName) setCustomProjectName(parsed.customProjectName);
        if (parsed.generalNotes) setGeneralNotes(parsed.generalNotes);
        if (parsed.answersByCode && typeof parsed.answersByCode === "object") {
          setAnswersByCode(parsed.answersByCode);
        }
        setDraftRestored(true);
      } catch {
        // Ignore corrupted draft
      }
    });
    return () => {
      cancelled = true;
    };
  }, [lockedCategoryParam]);

  // Ambil daftar proyek aktif & konteks QR read-only (tidak menaikkan openCount)
  useEffect(() => {
    let cancelled = false;
    fetchPublicContext(qrCode)
      .then((res) => {
        if (cancelled) return;
        setContextData(res);
        const qr = res.qrContext;
        if (qr) {
          if (qr.categoryMode === "LOCKED" && qr.lockedCategory) {
            setSelectedCategory(qr.lockedCategory);
          }
          if (qr.project?.id) {
            setProjectId(qr.project.id);
          }
          if (qr.prefill.clientName) setClientName((prev) => prev || qr.prefill.clientName || "");
          if (qr.prefill.clientInstitution) {
            setClientInstitution((prev) => prev || qr.prefill.clientInstitution || "");
          } else if (qr.project?.clientName) {
            setClientInstitution((prev) => prev || qr.project?.clientName || "");
          }
          if (qr.prefill.clientRole) setClientRole((prev) => prev || qr.prefill.clientRole || "");
          if (qr.prefill.clientPhone) setClientPhone((prev) => prev || qr.prefill.clientPhone || "");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMsg(
            isEn
              ? "Failed to load active projects. You may still complete the survey."
              : "Gagal memuat daftar proyek aktif. Anda tetap dapat mengisi survei umum.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingContext(false);
      });

    return () => {
      cancelled = true;
    };
  }, [qrCode, isEn]);

  // Autosave draf ke localStorage setiap kali input berubah
  useEffect(() => {
    if (receipt) return;
    try {
      const draft: StoredSurveyDraft = {
        idempotencyKey,
        category: selectedCategory,
        isAnonymous,
        clientName,
        clientInstitution,
        clientSection,
        clientRole,
        clientPhone,
        clientEmail,
        projectId,
        customProjectName,
        generalNotes,
        answersByCode,
      };
      window.localStorage.setItem(SURVEY_DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // Ignore storage quota error
    }
  }, [
    receipt,
    idempotencyKey,
    selectedCategory,
    isAnonymous,
    clientName,
    clientInstitution,
    clientSection,
    clientRole,
    clientPhone,
    clientEmail,
    projectId,
    customProjectName,
    generalNotes,
    answersByCode,
  ]);

  const qrContext = contextData?.qrContext ?? null;
  const qrError = contextData?.qrError ?? null;
  const isCategoryLocked =
    (qrContext?.categoryMode === "LOCKED" && Boolean(qrContext.lockedCategory)) ||
    Boolean(lockedCategoryParam);

  const activeCategoryDef = useMemo(
    () => SURVEY_CATEGORIES.find((c) => c.code === selectedCategory) ?? null,
    [selectedCategory],
  );

  function setIndicatorScore(code: string, field: "importance" | "satisfaction", score: number) {
    setAnswersByCode((prev) => {
      const current = prev[code] ?? { importance: 0, satisfaction: 0, reason: "" };
      return {
        ...prev,
        [code]: {
          ...current,
          [field]: score,
        },
      };
    });
  }

  function setIndicatorReason(code: string, reason: string) {
    setAnswersByCode((prev) => {
      const current = prev[code] ?? { importance: 0, satisfaction: 0, reason: "" };
      return {
        ...prev,
        [code]: {
          ...current,
          reason,
        },
      };
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!activeCategoryDef) {
      setErrorMsg(isEn ? "Please select a survey category first." : "Silakan pilih kategori survei terlebih dahulu.");
      return;
    }

    if (!isAnonymous && clientName.trim().length < 2) {
      setErrorMsg(
        isEn
          ? "Please enter respondent name (min. 2 chars) or choose Anonymous (NN)."
          : "Nama responden wajib minimal 2 karakter, atau centang opsi Anonim (NN).",
      );
      return;
    }

    const compiledAnswers = [];
    for (const ind of activeCategoryDef.indicators) {
      const entry = answersByCode[ind.code];
      if (!entry || entry.importance < 1 || entry.satisfaction < 1) {
        setErrorMsg(
          isEn
            ? `Please complete both Importance and Satisfaction scores for indicator ${ind.code}.`
            : `Harap lengkapi skor Kepentingan dan Kepuasan untuk indikator ${ind.code}.`,
        );
        return;
      }
      if (
        entry.satisfaction < LOW_SATISFACTION_THRESHOLD &&
        entry.reason.trim().length < MIN_LOW_SCORE_REASON_LENGTH
      ) {
        setErrorMsg(
          isEn
            ? `Indicator ${ind.code} has satisfaction < 4. Please provide a reason of at least ${MIN_LOW_SCORE_REASON_LENGTH} characters.`
            : `Indikator ${ind.code} memiliki skor kepuasan < 4. Wajib mengisi alasan minimal ${MIN_LOW_SCORE_REASON_LENGTH} karakter.`,
        );
        return;
      }
      compiledAnswers.push({
        indicatorCode: ind.code,
        importance: entry.importance,
        satisfaction: entry.satisfaction,
        ...(entry.satisfaction < LOW_SATISFACTION_THRESHOLD ? { reason: entry.reason.trim() } : {}),
      });
    }

    if (!consentAccepted) {
      setErrorMsg(
        isEn
          ? "Please accept the data processing consent before submitting."
          : "Harap centang persetujuan pemrosesan data (UU PDP) sebelum mengirim.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitPublicSurvey(
        {
          isAnonymous,
          clientName: isAnonymous ? "NN" : clientName.trim(),
          clientInstitution: clientInstitution.trim() || null,
          clientSection: clientSection.trim() || null,
          clientRole: clientRole.trim() || null,
          clientPhone: clientPhone.trim() || null,
          clientEmail: clientEmail.trim() || null,
          projectId: qrContext?.project?.id ?? (projectId || null),
          customProjectName: !qrContext?.project && !projectId ? (customProjectName.trim() || null) : null,
          category: activeCategoryDef.code,
          language: lang,
          answers: compiledAnswers,
          generalNotes: generalNotes.trim() || null,
          consentAccepted: true,
          qrShortCode: qrContext?.shortCode ?? null,
          visitCode: visitCode ?? null,
          turnstileToken: turnstileToken ?? null,
          honeypot,
          formStartedAt: formStartedAtRef.current,
        },
        idempotencyKey,
      );

      setReceipt(res);
      try {
        window.localStorage.removeItem(SURVEY_DRAFT_STORAGE_KEY);
      } catch {
        // Ignore storage error
      }
    } catch (error) {
      setErrorMsg(
        error instanceof ApiError
          ? error.message
          : isEn
            ? "Failed to submit survey. Your draft is safely preserved — please try again."
            : "Gagal mengirim survei. Draf Anda tetap tersimpan lokal — silakan coba kirim kembali.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleResetForNew() {
    setReceipt(null);
    setAnswersByCode({});
    setGeneralNotes("");
    setConsentAccepted(false);
    setIdempotencyKey(createIdempotencyKey());
    formStartedAtRef.current = Date.now();
    if (!isCategoryLocked) {
      setSelectedCategory(null);
    }
  }

  if (receipt) {
    const catDef = SURVEY_CATEGORIES.find((c) => c.code === receipt.category);
    const catLabel = catDef
      ? `Kategori ${catDef.code} — ${isEn ? catDef.nameEn : catDef.nameId}`
      : `Kategori ${receipt.category}`;

    return (
      <SmapConfirmationCard
        lang={lang}
        variant="survey"
        referenceNo={receipt.referenceNo}
        submittedAtWib={receipt.submittedAtWib}
        projectLabel={receipt.projectName}
        categoryLabel={catLabel}
        smapUrl={receipt.smapUrl}
        gatewayHref={buildPublicHref("/")}
        onReset={handleResetForNew}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Halaman Survei */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={buildPublicHref("/")}
          className="inline-flex items-center rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          {copy.backToGateway}
        </Link>
        {draftRestored && (
          <span className="rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-[11px] font-semibold text-sky-800">
            ✓ {copy.draftRestoredBadge}
          </span>
        )}
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
        <p className="text-xs font-extrabold tracking-wider text-[var(--c-lrs-blue)] uppercase">
          {copy.surveyHeaderBadge}
        </p>
        <h1 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
          {copy.surveyTitle}
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">{copy.surveySubtitle}</p>

        {qrContext?.project && (
          <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-slate-800">
            <span className="font-mono font-bold text-[var(--c-lrs-blue)]">{qrContext.project.code}</span>{" "}
            — <strong>{qrContext.project.name}</strong> ({qrContext.project.clientName})
          </div>
        )}

        {qrError && (
          <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
            {qrError.message}
          </div>
        )}
      </section>

      {/* Pemilih Kategori (Opsi 2 Terbuka / General) — dilewati jika Opsi 1 Terkunci */}
      {!isCategoryLocked && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <h2 className="text-sm font-extrabold text-slate-900">{copy.selectCategoryHeading}</h2>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
            {SURVEY_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.code;
              return (
                <button
                  key={cat.code}
                  type="button"
                  onClick={() => setSelectedCategory(cat.code)}
                  className={[
                    "rounded-2xl border p-4 text-left transition-all",
                    active
                      ? "border-[var(--c-lrs-blue)] bg-blue-50/70 ring-2 ring-blue-100"
                      : "border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-white",
                  ].join(" ")}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={[
                        "rounded-lg px-2 py-0.5 font-mono text-xs font-extrabold",
                        active ? "bg-[var(--c-lrs-blue)] text-white" : "bg-slate-200 text-slate-700",
                      ].join(" ")}
                    >
                      {isEn ? `Category ${cat.code}` : `Kategori ${cat.code}`}
                    </span>
                    <span className="font-mono text-[11px] font-bold text-slate-500">
                      {cat.indicators.length} {isEn ? "items" : "indikator"}
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-extrabold text-slate-900">
                    {isEn ? cat.nameEn : cat.nameId}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {isEn ? cat.descriptionEn : cat.descriptionId}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Form Utama (tampil setelah kategori terpilih atau otomatis saat LOCKED) */}
      {activeCategoryDef && (
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Honeypot tersembunyi anti-bot */}
          <div className="hidden" aria-hidden="true">
            <label htmlFor="survey-honeypot">Website</label>
            <input
              id="survey-honeypot"
              name="honeypot"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>

          {/* Identitas Responden & Proyek */}
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h2 className="text-sm font-extrabold text-slate-900">{copy.respondentSectionHeading}</h2>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700">
                <input
                  id="survey-anonymous"
                  name="isAnonymous"
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[var(--c-lrs-blue)]"
                />
                <span>{copy.anonymousToggle}</span>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3.5 text-sm sm:grid-cols-2">
              {!isAnonymous && (
                <div>
                  <label htmlFor="survey-client-name" className="mb-1 block text-xs font-bold text-slate-700">
                    {copy.clientNameLabel} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="survey-client-name"
                    name="clientName"
                    type="text"
                    required
                    autoComplete="name"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder={isEn ? "e.g. Budi Santoso" : "Contoh: Budi Santoso"}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label htmlFor="survey-client-institution" className="mb-1 block text-xs font-bold text-slate-700">
                  {copy.clientInstitutionLabel}
                </label>
                <input
                  id="survey-client-institution"
                  name="clientInstitution"
                  type="text"
                  autoComplete="organization"
                  value={clientInstitution}
                  onChange={(e) => setClientInstitution(e.target.value)}
                  placeholder="PT Kereta Api Indonesia (Persero)"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="survey-client-section" className="mb-1 block text-xs font-bold text-slate-700">
                  {copy.clientSectionLabel}
                </label>
                <input
                  id="survey-client-section"
                  name="clientSection"
                  type="text"
                  value={clientSection}
                  onChange={(e) => setClientSection(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="survey-client-role" className="mb-1 block text-xs font-bold text-slate-700">
                  {copy.clientRoleLabel}
                </label>
                <input
                  id="survey-client-role"
                  name="clientRole"
                  type="text"
                  autoComplete="organization-title"
                  value={clientRole}
                  onChange={(e) => setClientRole(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="survey-client-phone" className="mb-1 block text-xs font-bold text-slate-700">
                  {copy.clientPhoneLabel}
                </label>
                <input
                  id="survey-client-phone"
                  name="clientPhone"
                  type="tel"
                  autoComplete="tel"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="survey-client-email" className="mb-1 block text-xs font-bold text-slate-700">
                  {copy.clientEmailLabel}
                </label>
                <input
                  id="survey-client-email"
                  name="clientEmail"
                  type="email"
                  autoComplete="email"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
                />
              </div>

              {/* Pilih Proyek (jika bukan QR Proyek terkunci) */}
              {!qrContext?.project && (
                <>
                  <div className="sm:col-span-2">
                    <label htmlFor="survey-project-id" className="mb-1 block text-xs font-bold text-slate-700">
                      {copy.projectLabel}
                    </label>
                    <select
                      id="survey-project-id"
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
                      <label htmlFor="survey-custom-project" className="mb-1 block text-xs font-bold text-slate-700">
                        {isEn ? "Project / Service Name (Optional)" : "Nama Proyek / Layanan (Opsional)"}
                      </label>
                      <input
                        id="survey-custom-project"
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
            </div>
          </section>

          {/* Daftar Indikator Dual-Metric Skala 1–5 */}
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
            <div className="border-b border-slate-100 pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-slate-900">
                  {isEn
                    ? `Category ${activeCategoryDef.code}: ${activeCategoryDef.nameEn}`
                    : `Kategori ${activeCategoryDef.code}: ${activeCategoryDef.nameId}`}
                </h2>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-mono text-xs font-bold text-[var(--c-lrs-blue)]">
                  {activeCategoryDef.indicators.length} {isEn ? "Indicators" : "Indikator"}
                </span>
              </div>

              {/* Panduan Visual Skala 1–5 */}
              <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50/80 p-3">
                <div className="h-1.5 w-full rounded-full bg-gradient-to-r from-rose-500 via-amber-300 to-emerald-500" />
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] font-bold">
                  <span className="text-rose-600">{copy.scaleGuideLow}</span>
                  <span className="text-slate-500">{copy.scaleGuideNeutral}</span>
                  <span className="text-emerald-700">{copy.scaleGuideHigh}</span>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              {activeCategoryDef.indicators.map((ind) => {
                const entry = answersByCode[ind.code] ?? { importance: 0, satisfaction: 0, reason: "" };
                const needsReason =
                  entry.satisfaction > 0 && entry.satisfaction < LOW_SATISFACTION_THRESHOLD;
                const reasonLen = entry.reason.trim().length;

                return (
                  <div
                    key={ind.code}
                    className={[
                      "rounded-2xl border p-4 transition-colors",
                      needsReason ? "border-amber-300 bg-amber-50/35" : "border-slate-200 bg-slate-50/40",
                    ].join(" ")}
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 shrink-0 rounded-lg bg-[var(--c-lrs-blue)] px-2 py-0.5 font-mono text-xs font-extrabold text-white">
                        {ind.code}
                      </span>
                      <p className="text-sm font-bold text-slate-900">
                        {isEn ? ind.textEn : ind.textId}
                      </p>
                    </div>

                    <div className="mt-3.5 grid grid-cols-1 gap-4 md:grid-cols-2">
                      {/* Tingkat Kepentingan (I) */}
                      <fieldset>
                        <legend className="mb-1.5 text-xs font-bold text-slate-600">
                          {copy.importanceLabel} <span className="text-rose-500">*</span>
                        </legend>
                        <div className="grid grid-cols-5 gap-1.5">
                          {SCORE_OPTIONS.map((score) => {
                            const selected = entry.importance === score;
                            return (
                              <button
                                key={score}
                                type="button"
                                aria-pressed={selected}
                                aria-label={`${ind.code} ${copy.importanceLabel} ${score}`}
                                onClick={() => setIndicatorScore(ind.code, "importance", score)}
                                className={[
                                  "flex h-11 items-center justify-center rounded-xl border font-mono text-sm font-extrabold transition-all",
                                  selected
                                    ? "border-[var(--c-lrs-blue)] bg-[var(--c-lrs-blue)] text-white shadow-2xs"
                                    : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/60",
                                ].join(" ")}
                              >
                                {score}
                              </button>
                            );
                          })}
                        </div>
                      </fieldset>

                      {/* Tingkat Kepuasan (S) */}
                      <fieldset>
                        <legend className="mb-1.5 text-xs font-bold text-slate-600">
                          {copy.satisfactionLabel} <span className="text-rose-500">*</span>
                        </legend>
                        <div className="grid grid-cols-5 gap-1.5">
                          {SCORE_OPTIONS.map((score) => {
                            const selected = entry.satisfaction === score;
                            const isLow = score < LOW_SATISFACTION_THRESHOLD;
                            return (
                              <button
                                key={score}
                                type="button"
                                aria-pressed={selected}
                                aria-label={`${ind.code} ${copy.satisfactionLabel} ${score}`}
                                onClick={() => setIndicatorScore(ind.code, "satisfaction", score)}
                                className={[
                                  "flex h-11 items-center justify-center rounded-xl border font-mono text-sm font-extrabold transition-all",
                                  selected
                                    ? isLow
                                      ? "border-amber-600 bg-amber-600 text-white shadow-2xs"
                                      : "border-emerald-600 bg-emerald-600 text-white shadow-2xs"
                                    : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/60",
                                ].join(" ")}
                              >
                                {score}
                              </button>
                            );
                          })}
                        </div>
                      </fieldset>
                    </div>

                    {/* Kolom Alasan Wajib jika Skor Kepuasan < 4 */}
                    {needsReason && (
                      <div className="mt-3.5 rounded-xl border border-amber-300 bg-white p-3">
                        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                          <label
                            htmlFor={`reason-${ind.code}`}
                            className="text-xs font-extrabold text-amber-900"
                          >
                            {copy.lowScoreReasonLabel} <span className="text-rose-600">*</span>
                          </label>
                          <span
                            className={[
                              "font-mono text-[11px] font-bold tabular-nums",
                              reasonLen >= MIN_LOW_SCORE_REASON_LENGTH
                                ? "text-emerald-700"
                                : "text-rose-600",
                            ].join(" ")}
                          >
                            {copy.lowScoreReasonHint(reasonLen, MIN_LOW_SCORE_REASON_LENGTH)}
                          </span>
                        </div>
                        <textarea
                          id={`reason-${ind.code}`}
                          name={`reason_${ind.code}`}
                          required
                          minLength={MIN_LOW_SCORE_REASON_LENGTH}
                          rows={2}
                          value={entry.reason}
                          onChange={(e) => setIndicatorReason(ind.code, e.target.value)}
                          placeholder={copy.lowScoreReasonPlaceholder}
                          className="w-full rounded-xl border border-amber-300 px-3 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Saran Umum, Consent UU PDP & Kirim */}
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
            <div>
              <label htmlFor="survey-general-notes" className="mb-1 block text-xs font-bold text-slate-700">
                {copy.generalNotesLabel}
              </label>
              <textarea
                id="survey-general-notes"
                name="generalNotes"
                rows={3}
                value={generalNotes}
                onChange={(e) => setGeneralNotes(e.target.value)}
                placeholder={copy.generalNotesPlaceholder}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
              />
            </div>

            <TurnstileWidget onToken={handleTurnstileToken} />

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs leading-relaxed text-slate-700">
              <input
                id="survey-consent"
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
                className="kawan-btn-primary w-full rounded-xl px-6 py-3 text-sm font-extrabold text-white sm:w-auto disabled:opacity-60"
              >
                {submitting ? copy.submittingBtn : copy.submitSurveyBtn}
              </button>
            </div>
          </section>
        </form>
      )}
    </div>
  );
}
