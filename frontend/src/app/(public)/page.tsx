import Link from "next/link";
import { ALL_SURVEY_INDICATORS, COMPANY_NAME, SURVEY_CATEGORIES } from "@kawan-lrs/shared";

export default function PublicGatewayPage() {
  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[var(--c-border-subtle)] bg-white p-6 shadow-xs sm:p-8">
        <p className="text-xs font-semibold tracking-wide text-[var(--c-lrs-blue)] uppercase">
          Portal Klien Zero-Login • FRM-QOP-06-02
        </p>
        <h1 className="mt-2 text-2xl font-bold text-[var(--c-text-primary)] sm:text-3xl">
          KAWAN LRS — {COMPANY_NAME}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--c-text-muted)]">
          Placeholder Gerbang Publik (Fase 0 Bootstrap). Siap melayani {SURVEY_CATEGORIES.length}{" "}
          kategori survei ({ALL_SURVEY_INDICATORS.length} indikator) serta pelaporan keluhan satu
          arah berkomitmen SMAP ISO 37001.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/survei"
            className="rounded-xl bg-[var(--c-lrs-blue)] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--c-lrs-blue-dark)]"
          >
            Isi Survei Kepuasan
          </Link>
          <Link
            href="/keluhan"
            className="rounded-xl border border-[var(--c-border-strong)] bg-white px-5 py-3 text-sm font-semibold text-[var(--c-text-primary)] transition-colors hover:bg-[var(--c-surface-canvas)]"
          >
            Sampaikan Keluhan
          </Link>
        </div>
      </section>
    </div>
  );
}
