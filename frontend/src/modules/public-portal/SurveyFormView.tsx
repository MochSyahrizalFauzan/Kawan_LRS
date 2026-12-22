"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  COMPANY_NAME,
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

const CATEGORY_CARD_IMAGE: Record<SurveyCategoryCode, string> = {
  A: "/images/card/dukunganLayanan.jpg",
  B: "/images/card/pelaksanaanProyek.jpg",
  C: "/images/card/masaPemeliharaan.jpg",
};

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

  // Hitung progres indikator terisi untuk sticky bar Langkah 2
  const { completedCount, totalCount, progressPct } = useMemo(() => {
    if (!activeCategoryDef) return { completedCount: 0, totalCount: 0, progressPct: 0 };
    const total = activeCategoryDef.indicators.length;
    let done = 0;
    for (const ind of activeCategoryDef.indicators) {
      const entry = answersByCode[ind.code];
      if (!entry || entry.importance < 1 || entry.satisfaction < 1) continue;
      if (
        entry.satisfaction < LOW_SATISFACTION_THRESHOLD &&
        entry.reason.trim().length < MIN_LOW_SCORE_REASON_LENGTH
      ) {
        continue;
      }
      done += 1;
    }
    return {
      completedCount: done,
      totalCount: total,
      progressPct: total > 0 ? Math.round((done / total) * 100) : 0,
    };
  }, [activeCategoryDef, answersByCode]);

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
          customProjectName:
            !qrContext?.project && !projectId ? customProjectName.trim() || null : null,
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
        onReset={isCategoryLocked ? undefined : handleResetForNew}
      />
    );
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* 1. HERO BANNER KORPORAT OCC PT LEN RAILWAY SYSTEMS (Identik clients/portal/partials/header.blade.php) */}
      <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#003B73] p-5 text-white shadow-xl shadow-[#003B73]/25 sm:p-6 md:p-8">
        {/* Garis Aksen Tri-Warna Corporate Len (Merah, Emas, Cyan) */}
        <div
          className="absolute top-0 right-0 left-0 h-1 bg-gradient-to-r from-[#D32F2F] via-[#F59E0B] to-[#38BDF8]"
          aria-hidden="true"
        />

        {/* Ilustrasi OCC PT Len Railway Systems di Sisi Kanan */}
        <div
          className="pointer-events-none absolute -right-8 -bottom-6 h-[180px] w-[240px] bg-cover bg-right-bottom bg-no-repeat opacity-25 mix-blend-luminosity contrast-125 sm:w-[360px] md:right-0 md:bottom-0 md:h-full md:w-[480px] md:bg-contain md:opacity-35"
          style={{
            backgroundImage: "url('/images/bg-railway-control.jpg')",
            maskImage: "linear-gradient(to left, rgba(0,0,0,1) 25%, transparent 95%)",
            WebkitMaskImage: "linear-gradient(to left, rgba(0,0,0,1) 25%, transparent 95%)",
          }}
          aria-hidden="true"
        />

        {/* Pendaran Halus Ambient Orb */}
        <div
          className="pointer-events-none absolute right-10 bottom-0 h-72 w-72 rounded-full"
          style={{
            background: "radial-gradient(circle, rgba(56, 189, 248, 0.22) 0%, transparent 70%)",
          }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -top-10 -right-10 h-48 w-48 rounded-full bg-white/5"
          aria-hidden="true"
        />

        <div className="relative z-10 mb-3 flex items-center gap-3 sm:mb-4 sm:gap-3.5">
          <div className="flex h-10 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white px-2.5 shadow-md sm:h-11 sm:px-3 md:h-12">
            <Image
              src="/images/logo.png"
              alt={`Logo ${COMPANY_NAME}`}
              width={112}
              height={40}
              className="h-6 w-auto object-contain sm:h-7 md:h-8"
            />
          </div>
          <div>
            <h1 className="text-lg leading-tight font-extrabold tracking-tight text-white sm:text-xl md:text-2xl">
              {isEn ? "Customer Satisfaction Survey" : "Survei Kepuasan Pelanggan"}
            </h1>
            <p className="mt-0.5 text-[11px] font-bold tracking-wider text-sky-200/90 uppercase">
              {COMPANY_NAME}
            </p>
          </div>
        </div>

        <p className="relative z-10 mt-1 max-w-xl text-xs leading-relaxed text-blue-100/90 md:text-sm">
          {isEn
            ? "Every evaluation and insight you share is invaluable in improving the reliability of our railway systems and quality of service."
            : "Setiap evaluasi dan masukan Anda sangat berharga bagi peningkatan keandalan sistem perkeretaapian dan mutu layanan kami."}
        </p>

        {qrContext?.project && (
          <div className="relative z-10 mt-4 inline-flex flex-wrap items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs text-white backdrop-blur-xs">
            <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#003B73]">
              {qrContext.project.code}
            </span>
            <span className="font-bold">{qrContext.project.name}</span>
            <span className="text-blue-100/80">({qrContext.project.clientName})</span>
          </div>
        )}
      </section>

      {/* Banner QR Error / Kategori Terkunci / Draf Dipulihkan */}
      {qrError && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-900 shadow-xs"
        >
          {qrError.message}
        </div>
      )}

      {isCategoryLocked && activeCategoryDef && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-950 shadow-xs"
        >
          <svg
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-700"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <rect width="14" height="11" x="5" y="10" rx="2" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M8 10V7a4 4 0 118 0v3m-4 4v3" />
          </svg>
          <p className="min-w-0 text-xs leading-relaxed font-bold">
            {copy.qrLockedNote(
              `${activeCategoryDef.code} — ${isEn ? activeCategoryDef.nameEn : activeCategoryDef.nameId}`,
            )}
          </p>
        </div>
      )}

      {/* =====================================================================
          LANGKAH 1: PEMILIHAN KATEGORI (PROGRESSIVE DISCLOSURE — 3 KARTU FOTO)
          Tampil saat kategori belum dipilih (Opsi 2 Terbuka / General)
          ===================================================================== */}
      {!activeCategoryDef && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)] sm:p-6 md:p-7">
            <h2 className="text-xl font-black tracking-tight text-slate-800 md:text-2xl">
              {isEn ? "Select Satisfaction Survey Category" : "Pilih Kategori Survei Kepuasan"}
            </h2>
            <p className="mt-1.5 max-w-3xl text-xs leading-relaxed text-slate-500 md:text-sm">
              {isEn
                ? "Please choose the service category you would like to evaluate first. Dual-metric indicators will appear progressively."
                : "Silakan pilih kategori layanan yang ingin Anda evaluasi terlebih dahulu. Indikator pertanyaan penilaian ganda akan ditampilkan secara bertahap."}
            </p>
          </div>

          {/* Grid 3 Kartu Kategori 3-Lapis (Full-Bleed + Soft Blur Desktop Hover + Gradient Overlay) */}
          <div className="grid grid-cols-1 items-stretch gap-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-7">
            {SURVEY_CATEGORIES.map((cat) => (
              <button
                key={cat.code}
                type="button"
                onClick={() => setSelectedCategory(cat.code)}
                className="category-select-card group relative flex min-h-[280px] cursor-pointer flex-col justify-between overflow-hidden rounded-3xl border border-white/15 p-6 text-left shadow-[0_10px_30px_-10px_rgba(0,59,115,0.18)] ring-1 ring-slate-900/5 transition-all duration-300 hover:-translate-y-1.5 hover:shadow-2xl focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400/50 sm:min-h-[360px] lg:min-h-[420px] lg:p-7"
              >
                {/* Lapisan 1: Gambar Full-Bleed */}
                <Image
                  src={CATEGORY_CARD_IMAGE[cat.code]}
                  alt={`${isEn ? "Category" : "Kategori"} ${cat.code}: ${isEn ? cat.nameEn : cat.nameId}`}
                  fill
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  className="category-card-img object-cover object-top"
                />

                {/* Lapisan 2: Gradient Overlay */}
                <div
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#001A38]/95 via-[#002E63]/70 via-45% to-transparent transition-opacity duration-500"
                  aria-hidden="true"
                />

                {/* Lapisan 3: Konten Kategori & Aksi */}
                <div className="relative z-10 mt-auto pt-6">
                  <h3 className="mt-1 text-xl leading-snug font-bold tracking-tight text-white lg:text-2xl">
                    {isEn ? cat.nameEn : cat.nameId}
                  </h3>
                  <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-200/95">
                    {isEn ? cat.descriptionEn : cat.descriptionId}
                  </p>

                  <div className="mt-6 flex items-center justify-between border-t border-white/15 pt-4">
                    <span className="text-xs font-semibold text-white md:text-sm">
                      {isEn ? "Select This Category" : "Pilih Kategori Ini"}
                    </span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white shadow-xs backdrop-blur-sm transition-all duration-300 group-hover:translate-x-1.5 group-hover:bg-white group-hover:text-[#002E63]">
                      <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5l7 7-7 7" />
                      </svg>
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>

          {/* Catatan Kerahasiaan Data */}
          <div className="flex items-center gap-3 rounded-2xl border border-blue-200/80 bg-blue-50/70 p-4 text-xs text-slate-600 sm:p-5">
            <svg
              className="h-5 w-5 shrink-0 text-[#003B73]"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 3l7 4v5c0 4.5-3 8.2-7 9-4-.8-7-4.5-7-9V7l7-4z"
              />
              <path strokeLinecap="round" strokeLinejoin="round" d="M9.5 12.2l1.8 1.8 3.4-3.8" />
            </svg>
            <p className="leading-relaxed">
              {isEn
                ? `Your evaluation data is protected and used internally by ${COMPANY_NAME} for continuous improvement of product and service reliability.`
                : `Data evaluasi Anda dilindungi dan digunakan secara internal oleh ${COMPANY_NAME} untuk peningkatan keandalan produk dan layanan berkelanjutan.`}
            </p>
          </div>
        </div>
      )}

      {/* =====================================================================
          LANGKAH 2: FORMULIR INDIKATOR DINAMIS + IDENTITAS RESPONDEN
          ===================================================================== */}
      {activeCategoryDef && (
        <form onSubmit={handleSubmit} className="space-y-6">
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

          {/* Sticky Progress Header Langkah 2 (Identik clients/portal/panels/survey.blade.php) */}
          <div className="sticky top-[116px] z-20 rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-[0_4px_20px_-4px_rgba(0,43,85,0.08)] backdrop-blur-md transition-all sm:top-[72px] sm:p-5 md:top-[84px] md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                  {isEn ? "Step 2:" : "Langkah 2:"}
                </span>
                <span className="rounded-lg bg-[#003B73] px-2.5 py-1 text-xs font-black text-white">
                  {isEn ? `Category ${activeCategoryDef.code}` : `Kategori ${activeCategoryDef.code}`} —{" "}
                  {isEn ? activeCategoryDef.nameEn : activeCategoryDef.nameId}
                </span>
              </div>

              {!isCategoryLocked && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory(null)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100 hover:text-[#003B73]"
                >
                  <span>← {isEn ? "Change Category" : "Ganti Kategori"}</span>
                </button>
              )}
            </div>

            <div className="flex flex-col justify-between gap-3 pt-3 md:flex-row md:items-center">
              <div>
                <h2 className="text-base leading-snug font-black tracking-tight text-slate-800 md:text-lg">
                  {isEn ? activeCategoryDef.nameEn : activeCategoryDef.nameId}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {isEn
                    ? "Please rate both Importance and Satisfaction for each indicator below:"
                    : "Mohon berikan penilaian Kepentingan dan Kepuasan pada indikator di bawah ini:"}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <span className="text-xs font-bold text-slate-500">Progress:</span>
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-black text-[#003B73] tabular-nums">
                  {completedCount} / {totalCount} {isEn ? "Completed" : "Terisi"}
                </span>
              </div>
            </div>

            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full border border-slate-200/50 bg-slate-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#003B73] via-blue-600 to-sky-400 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Kartu Identitas Responden & Proyek (Gradient biru lembut seperti general-mode-identity-card) */}
          <section className="space-y-4 rounded-2xl border border-blue-200/90 bg-gradient-to-br from-blue-50/90 via-white to-sky-50/60 p-5 shadow-[0_2px_12px_rgba(0,59,115,0.06)] md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100/90 pb-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded-lg bg-[#003B73] px-2.5 py-1 text-[10px] font-extrabold tracking-wider text-white uppercase">
                  {qrContext?.project
                    ? isEn
                      ? "Project Survey"
                      : "Survei Proyek"
                    : isEn
                      ? "General Survey"
                      : "Survei Umum"}
                </span>
                <h3 className="text-sm font-extrabold text-slate-800 md:text-base">
                  {copy.respondentSectionHeading}
                </h3>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-blue-200/80 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-2xs">
                <input
                  id="survey-anonymous"
                  name="isAnonymous"
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#003B73]"
                />
                <span>{copy.anonymousToggle}</span>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3.5 text-xs sm:grid-cols-2 lg:grid-cols-3">
              {!isAnonymous && (
                <div>
                  <label htmlFor="survey-client-name" className="mb-1 block font-bold text-slate-700">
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
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 placeholder-slate-400 transition-all outline-none focus:border-[#003B73] focus:ring-2 focus:ring-blue-100 sm:text-sm"
                  />
                </div>
              )}

              <div>
                <label htmlFor="survey-client-institution" className="mb-1 block font-bold text-slate-700">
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
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 placeholder-slate-400 transition-all outline-none focus:border-[#003B73] focus:ring-2 focus:ring-blue-100 sm:text-sm"
                />
              </div>

              <div>
                <label htmlFor="survey-client-section" className="mb-1 block font-bold text-slate-700">
                  {copy.clientSectionLabel}
                </label>
                <input
                  id="survey-client-section"
                  name="clientSection"
                  type="text"
                  value={clientSection}
                  onChange={(e) => setClientSection(e.target.value)}
                  placeholder={isEn ? "e.g. Operations Division" : "Contoh: Divisi Operasi"}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 placeholder-slate-400 transition-all outline-none focus:border-[#003B73] focus:ring-2 focus:ring-blue-100 sm:text-sm"
                />
              </div>

              <div>
                <label htmlFor="survey-client-role" className="mb-1 block font-bold text-slate-700">
                  {copy.clientRoleLabel}
                </label>
                <input
                  id="survey-client-role"
                  name="clientRole"
                  type="text"
                  autoComplete="organization-title"
                  value={clientRole}
                  onChange={(e) => setClientRole(e.target.value)}
                  placeholder={isEn ? "e.g. Project Manager" : "Contoh: Manajer Proyek"}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 placeholder-slate-400 transition-all outline-none focus:border-[#003B73] focus:ring-2 focus:ring-blue-100 sm:text-sm"
                />
              </div>

              <div>
                <label htmlFor="survey-client-phone" className="mb-1 block font-bold text-slate-700">
                  {copy.clientPhoneLabel}
                </label>
                <input
                  id="survey-client-phone"
                  name="clientPhone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="0812 3456 7890"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 placeholder-slate-400 transition-all outline-none focus:border-[#003B73] focus:ring-2 focus:ring-blue-100 sm:text-sm"
                />
              </div>

              <div>
                <label htmlFor="survey-client-email" className="mb-1 block font-bold text-slate-700">
                  {copy.clientEmailLabel}
                </label>
                <input
                  id="survey-client-email"
                  name="clientEmail"
                  type="email"
                  autoComplete="email"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                  placeholder="nama@instansi.co.id"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 placeholder-slate-400 transition-all outline-none focus:border-[#003B73] focus:ring-2 focus:ring-blue-100 sm:text-sm"
                />
              </div>
            </div>
          </section>

          {/* Daftar Kartu Indikator Dual-Metric (.q-card identik survey-card.blade.php) */}
          <div className="space-y-4">
            {activeCategoryDef.indicators.map((ind) => {
              const entry = answersByCode[ind.code] ?? { importance: 0, satisfaction: 0, reason: "" };
              const needsReason =
                entry.satisfaction > 0 && entry.satisfaction < LOW_SATISFACTION_THRESHOLD;
              const reasonLen = entry.reason.trim().length;

              return (
                <article
                  key={ind.code}
                  className="q-card w-full rounded-2xl border border-slate-200/90 bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.04)] transition-all duration-200 hover:border-slate-300 hover:shadow-[0_8px_24px_rgba(15,23,42,0.06)] sm:p-5 md:p-6"
                >
                  {/* Header Pertanyaan */}
                  <div className="mb-4 flex items-start gap-3">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 font-mono text-xs font-black text-[#003B73] shadow-2xs sm:h-8 sm:w-8 sm:text-sm">
                      {ind.code}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm leading-snug font-bold text-slate-800 md:text-base">
                        {isEn ? ind.textEn : ind.textId}
                      </h3>
                    </div>
                  </div>

                  {/* Blok Dual-Metric Vertikal */}
                  <div className="space-y-3.5 border-t border-slate-100 pt-3">
                    {/* Baris 1: Tingkat Kepentingan */}
                    <fieldset className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <legend className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-slate-700">
                          <span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden="true" />
                          <span>{copy.importanceLabel}</span>
                          <span className="text-rose-500">*</span>
                        </legend>
                        <span className="hidden text-[11px] font-medium text-slate-400 sm:inline">
                          {isEn
                            ? "1: Not Important → 5: Very Important"
                            : "1: Sangat Tidak Penting → 5: Sangat Penting"}
                        </span>
                      </div>

                      <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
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
                                "score-btn flex h-11 w-full cursor-pointer touch-manipulation items-center justify-center rounded-xl border font-mono text-sm font-extrabold shadow-2xs transition-all duration-150 focus:outline-none active:scale-95 sm:h-12 sm:text-base",
                                selected
                                  ? "active-imp"
                                  : "border-slate-200 bg-slate-50/90 text-slate-700 hover:border-slate-300 hover:bg-white",
                              ].join(" ")}
                            >
                              {score}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>

                    {/* Panduan Visual Skala di Tengah Setiap Kartu */}
                    <div className="my-2 px-1 select-none" aria-hidden="true">
                      <div className="relative h-1 w-full rounded-full bg-gradient-to-r from-red-500 via-slate-300 to-emerald-500">
                        <div className="absolute top-1/2 -left-1 h-2 w-2 -translate-y-1/2 rounded-full bg-red-500 shadow-2xs" />
                        <div className="absolute top-1/2 left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-400 shadow-2xs" />
                        <div className="absolute top-1/2 -right-1 h-2 w-2 -translate-y-1/2 rounded-full bg-emerald-500 shadow-2xs" />
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[10px] font-bold tracking-tight">
                        <span className="text-red-500">
                          {isEn ? "Dissatisfied / Not Important" : "Kurang Puas / Tidak Penting"}
                        </span>
                        <span className="font-semibold text-slate-400">{isEn ? "Neutral" : "Netral"}</span>
                        <span className="text-emerald-600">
                          {isEn ? "Very Satisfied / Very Important" : "Sangat Puas / Sangat Penting"}
                        </span>
                      </div>
                    </div>

                    {/* Baris 2: Tingkat Kepuasan */}
                    <fieldset className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <legend className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-slate-700">
                          <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
                          <span>{copy.satisfactionLabel}</span>
                          <span className="text-rose-500">*</span>
                        </legend>
                        <span className="hidden text-[11px] font-medium text-slate-400 sm:inline">
                          {isEn
                            ? "1: Very Dissatisfied → 5: Very Satisfied"
                            : "1: Sangat Tidak Puas → 5: Sangat Puas"}
                        </span>
                      </div>

                      <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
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
                                "score-btn flex h-11 w-full cursor-pointer touch-manipulation items-center justify-center rounded-xl border font-mono text-sm font-extrabold shadow-2xs transition-all duration-150 focus:outline-none active:scale-95 sm:h-12 sm:text-base",
                                selected
                                  ? isLow
                                    ? "active-sat-low"
                                    : "active-sat-high"
                                  : "border-slate-200 bg-slate-50/90 text-slate-700 hover:border-slate-300 hover:bg-white",
                              ].join(" ")}
                            >
                              {score}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>

                    {/* Blok Keterangan Wajib Kondisional (Muncul jika Skor Kepuasan < 4) */}
                    {needsReason && (
                      <div className="reason-block mt-3 border-t border-rose-100 pt-3">
                        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                          <label
                            htmlFor={`reason-${ind.code}`}
                            className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-rose-600"
                          >
                            <span className="font-extrabold">
                              {isEn ? "*Required Explanation" : "*Keterangan Wajib Diisi"}
                            </span>
                            <span className="text-[11px] font-normal text-slate-400">
                              {isEn
                                ? `(low satisfaction · min. ${MIN_LOW_SCORE_REASON_LENGTH} characters)`
                                : `(nilai kepuasan rendah · minimal ${MIN_LOW_SCORE_REASON_LENGTH} karakter)`}
                            </span>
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
                          className="w-full resize-y rounded-xl border border-rose-300 bg-rose-50/30 p-3 text-xs leading-relaxed text-slate-800 placeholder-slate-400 shadow-2xs transition-all outline-none focus:border-rose-500 focus:bg-white focus:ring-2 focus:ring-rose-100 md:text-sm"
                        />
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Kartu Saran / Inputan Umum (Identik panels/survey.blade.php) */}
          <section className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.04)] md:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <label htmlFor="survey-general-notes" className="block text-sm font-extrabold text-slate-800 md:text-base">
                  {isEn ? "General Suggestions & Input" : "Saran / Inputan Umum"}
                </label>
                <p className="mt-0.5 text-xs text-slate-500">
                  {isEn
                    ? `Share appreciation, improvement suggestions, or strategic notes for ${COMPANY_NAME} (optional).`
                    : `Sampaikan apresiasi, saran perbaikan, atau catatan strategis Anda kepada ${COMPANY_NAME} (opsional).`}
                </p>
              </div>
              <span className="shrink-0 rounded-lg bg-slate-100 px-2.5 py-1 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                {isEn ? "Optional" : "Opsional"}
              </span>
            </div>

            <textarea
              id="survey-general-notes"
              name="generalNotes"
              rows={4}
              value={generalNotes}
              onChange={(e) => setGeneralNotes(e.target.value)}
              placeholder={copy.generalNotesPlaceholder}
              className="min-h-[110px] w-full resize-y rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs leading-relaxed text-slate-800 placeholder-slate-400 shadow-2xs transition-all outline-none focus:border-[#003B73] focus:bg-white focus:ring-2 focus:ring-blue-100 md:text-sm"
            />
          </section>

          {/* Kartu Persetujuan UU PDP, Turnstile & Tombol Submit Full-Width */}
          <section className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.05)] md:p-6">
            <TurnstileWidget onToken={handleTurnstileToken} />

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs leading-relaxed text-slate-700">
              <input
                id="survey-consent"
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

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-[#003B73] px-6 py-4 text-sm font-black text-white shadow-md shadow-[#003B73]/25 transition-all duration-200 hover:bg-[#002D59] hover:shadow-lg hover:shadow-[#003B73]/35 focus:outline-none active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 md:text-base"
            >
              <span>{submitting ? copy.submittingBtn : copy.submitSurveyBtn}</span>
              <svg className="h-5 w-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </button>
          </section>
        </form>
      )}
    </div>
  );
}
