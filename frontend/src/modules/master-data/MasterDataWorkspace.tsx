"use client";

import { useState } from "react";
import { COMPANY_NAME } from "@kawan-lrs/shared";
import { PersonnelTab } from "./PersonnelTab";
import { ProjectsTab } from "./ProjectsTab";

type MasterTab = "projects" | "personnel";

export function MasterDataWorkspace() {
  const [activeTab, setActiveTab] = useState<MasterTab>("projects");
  const [projectTotal, setProjectTotal] = useState<number | null>(null);
  const [personnelTotal, setPersonnelTotal] = useState<number | null>(null);

  return (
    <div className="space-y-5">
      {/* Header Korporat + Sub-Tab Switcher */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs md:flex-row md:items-center md:p-6">
        <div>
          <p className="text-xs font-bold tracking-wider text-[var(--c-lrs-blue)] uppercase">
            MOD-06 • Master Data Korporat
          </p>
          <h1 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            Master Proyek & Personel Pendamping
          </h1>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500 sm:text-sm">
            Kelola daftar proyek aktif {COMPANY_NAME} dan direktori personel pendamping yang otomatis terhubung ke
            Generator QR Code dan filter analitik CSI.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Navigasi Master Data"
          className="inline-flex max-w-full overflow-x-auto rounded-2xl border border-slate-200 bg-slate-100 p-1"
        >
          <button
            type="button"
            role="tab"
            id="tab-master-projects"
            aria-selected={activeTab === "projects"}
            aria-controls="panel-master-projects"
            onClick={() => setActiveTab("projects")}
            className={[
              "inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap transition-all",
              activeTab === "projects"
                ? "bg-[var(--c-lrs-blue)] text-white shadow-2xs"
                : "text-slate-600 hover:bg-white/70 hover:text-slate-900",
            ].join(" ")}
          >
            <span>Master Proyek</span>
            {projectTotal !== null && (
              <span
                className={[
                  "rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums",
                  activeTab === "projects" ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700",
                ].join(" ")}
              >
                {projectTotal}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            id="tab-master-personnel"
            aria-selected={activeTab === "personnel"}
            aria-controls="panel-master-personnel"
            onClick={() => setActiveTab("personnel")}
            className={[
              "inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap transition-all",
              activeTab === "personnel"
                ? "bg-[var(--c-lrs-blue)] text-white shadow-2xs"
                : "text-slate-600 hover:bg-white/70 hover:text-slate-900",
            ].join(" ")}
          >
            <span>Personel Pendamping</span>
            {personnelTotal !== null && (
              <span
                className={[
                  "rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums",
                  activeTab === "personnel" ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700",
                ].join(" ")}
              >
                {personnelTotal}
              </span>
            )}
          </button>
        </div>
      </section>

      {activeTab === "projects" ? (
        <div id="panel-master-projects" role="tabpanel" aria-labelledby="tab-master-projects">
          <ProjectsTab onTotalChange={setProjectTotal} />
        </div>
      ) : (
        <div id="panel-master-personnel" role="tabpanel" aria-labelledby="tab-master-personnel">
          <PersonnelTab onTotalChange={setPersonnelTotal} />
        </div>
      )}
    </div>
  );
}
