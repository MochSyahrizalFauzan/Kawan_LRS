import { ALL_SURVEY_INDICATORS, SURVEY_CATEGORIES } from "@kawan-lrs/shared";

export default function PublicSurveyPage() {
  return (
    <section className="rounded-2xl border border-[var(--c-border-subtle)] bg-white p-6 shadow-xs">
      <p className="text-xs font-semibold text-[var(--c-lrs-blue)] uppercase">
        MOD-01 • FRM-QOP-06-02
      </p>
      <h1 className="mt-1 text-xl font-bold text-[var(--c-text-primary)]">
        Portal Survei Kepuasan Pelanggan
      </h1>
      <p className="mt-2 text-sm text-[var(--c-text-muted)]">
        Placeholder formulir survei publik ({SURVEY_CATEGORIES.length} kategori,{" "}
        {ALL_SURVEY_INDICATORS.length} indikator dual-metric 1–5, wajib alasan jika skor kepuasan
        &lt; 4).
      </p>
    </section>
  );
}
