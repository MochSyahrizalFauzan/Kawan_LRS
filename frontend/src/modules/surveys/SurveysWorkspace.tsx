"use client";

import { useMemo, useState } from "react";
import { COMPANY_NAME } from "@kawan-lrs/shared";
import { useAdminAuth } from "@/lib/auth-context";
import { CsiMatrixTab } from "./CsiMatrixTab";
import { ProjectProgressTab } from "./ProjectProgressTab";
import { SurveyImportTab } from "./SurveyImportTab";
import { SurveyListTab } from "./SurveyListTab";

type SurveyTabKey = "list" | "matrix" | "progress" | "import";

export function SurveysWorkspace() {
  const { hasPermission } = useAdminAuth();

  const availableTabs = useMemo(() => {
    const tabs: Array<{ readonly key: SurveyTabKey; readonly label: string }> = [];
    if (hasPermission("survey.view")) {
      tabs.push({ key: "list", label: "Data Responden & Skor < 4" });
    }
    if (hasPermission("survey.view") || hasPermission("dashboard.view")) {
      tabs.push({ key: "matrix", label: "Matriks CSI" });
    }
    if (hasPermission("survey.progress.view") || hasPermission("survey.view")) {
      tabs.push({ key: "progress", label: "Progres Proyek" });
    }
    if (hasPermission("survey.import")) {
      tabs.push({ key: "import", label: "Import Excel & Rollback" });
    }
    return tabs;
  }, [hasPermission]);

  const [selectedTab, setSelectedTab] = useState<SurveyTabKey | null>(null);
  const activeTab: SurveyTabKey | null =
    selectedTab && availableTabs.some((t) => t.key === selectedTab)
      ? selectedTab
      : (availableTabs[0]?.key ?? null);

  return (
    <div className="space-y-5">
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:flex-row lg:items-center lg:p-6">
        <div>
          <p className="text-xs font-bold tracking-wider text-[var(--c-lrs-blue)] uppercase">
            MOD-03 • Instrumen FRM-QOP-06-02 ({COMPANY_NAME})
          </p>
          <h1 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            Data Survei, Matriks CSI &amp; Import Excel
          </h1>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500 sm:text-sm">
            Tinjau respons pelanggan, sorotan skor kepuasan &lt; 4, matriks perhitungan CSI 21 indikator, progres
            proyek, serta impor batch Excel dengan rollback 1-klik terisolasi.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Navigasi Data Survei"
          className="flex flex-wrap gap-1 rounded-2xl border border-slate-200 bg-slate-100 p-1"
        >
          {availableTabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                id={`tab-survey-${tab.key}`}
                aria-selected={active}
                onClick={() => setSelectedTab(tab.key)}
                className={[
                  "rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-all",
                  active
                    ? "bg-[var(--c-lrs-blue)] text-white shadow-2xs"
                    : "text-slate-600 hover:bg-white/70 hover:text-slate-900",
                ].join(" ")}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </section>

      {activeTab === "list" && <SurveyListTab />}
      {activeTab === "matrix" && <CsiMatrixTab />}
      {activeTab === "progress" && <ProjectProgressTab />}
      {activeTab === "import" && <SurveyImportTab />}
    </div>
  );
}
