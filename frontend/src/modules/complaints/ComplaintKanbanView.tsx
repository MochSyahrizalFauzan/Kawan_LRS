"use client";

import type { ComplaintBoardSummary, ComplaintListItem } from "@kawan-lrs/shared";

export interface ComplaintKanbanViewProps {
  readonly items: readonly ComplaintListItem[];
  readonly summary: ComplaintBoardSummary;
  readonly canManage: boolean;
  readonly busyId: string | null;
  readonly onOpenDetail: (item: ComplaintListItem, presetStatus?: "OPEN" | "IN_PROGRESS" | "RESOLVED") => void;
  readonly onQuickMove: (item: ComplaintListItem, nextStatus: "OPEN" | "IN_PROGRESS" | "RESOLVED") => void;
}

export function slaBadgeClasses(state: ComplaintListItem["sla"]["state"]): string {
  switch (state) {
    case "BREACHED":
      return "border-rose-300 bg-rose-50 text-[#D32F2F]";
    case "NEAR_BREACH":
      return "border-amber-300 bg-amber-50 text-amber-800";
    case "MET":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "OVERDUE_RESOLVED":
      return "border-orange-200 bg-orange-50 text-orange-800";
    default:
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }
}

export function urgencyBadgeClasses(urgency: ComplaintListItem["urgency"]): string {
  switch (urgency) {
    case "KRITIS":
      return "border-rose-300 bg-rose-100 text-rose-800";
    case "TINGGI":
      return "border-amber-300 bg-amber-100 text-amber-800";
    case "RENDAH":
      return "border-slate-200 bg-slate-100 text-slate-600";
    default:
      return "border-blue-200 bg-blue-50 text-[var(--c-lrs-blue)]";
  }
}

const COLUMNS: readonly {
  readonly status: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  readonly title: string;
  readonly dotClass: string;
  readonly badgeClass: string;
}[] = [
  {
    status: "OPEN",
    title: "Masuk (Open)",
    dotClass: "bg-[#D32F2F]",
    badgeClass: "border-rose-200 bg-rose-50 text-rose-700",
  },
  {
    status: "IN_PROGRESS",
    title: "Dalam Proses (In Progress)",
    dotClass: "bg-amber-500",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
  },
  {
    status: "RESOLVED",
    title: "Selesai (Resolved)",
    dotClass: "bg-emerald-500",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
];

export function ComplaintKanbanView({
  items,
  summary,
  canManage,
  busyId,
  onOpenDetail,
  onQuickMove,
}: ComplaintKanbanViewProps) {
  return (
    <div className="space-y-4">
      {/* Pill Ringkasan SLA 48 Jam */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-[#D32F2F]">
          <span className="h-2 w-2 rounded-full bg-[#D32F2F]" />
          {summary.slaBreached} Melewati SLA 48 Jam
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800">
          <span className="h-2 w-2 rounded-full bg-amber-500" />
          {summary.slaNearBreach} Mendekati Batas (&le;12 jam)
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          {summary.slaOnTrack} Tepat Waktu
        </span>
      </div>

      {/* 3 Kolom Kanban */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {COLUMNS.map((col) => {
          const colItems = items.filter((item) => item.status === col.status);
          const colTotal =
            col.status === "OPEN"
              ? summary.open
              : col.status === "IN_PROGRESS"
                ? summary.inProgress
                : summary.resolved;

          return (
            <section
              key={col.status}
              aria-label={`Kolom Kanban ${col.title}`}
              className="flex min-h-[380px] flex-col rounded-2xl border border-slate-200 bg-slate-100/75 p-3.5"
            >
              <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${col.dotClass}`} />
                  <h2 className="text-xs font-extrabold tracking-wider text-slate-800 uppercase">
                    {col.title}
                  </h2>
                </div>
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${col.badgeClass}`}>
                  {colTotal}
                </span>
              </div>

              {colItems.length === 0 ? (
                <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-300/80 bg-white/60 p-6 text-center text-xs text-slate-500">
                  Tidak ada tiket pada kolom ini.
                </div>
              ) : (
                <div className="space-y-3">
                  {colItems.map((item) => {
                    const isBusy = busyId === item.id;
                    return (
                      <article
                        key={item.id}
                        className={[
                          "rounded-xl border bg-white p-3.5 shadow-2xs transition-all",
                          item.sla.state === "BREACHED"
                            ? "border-rose-300 ring-1 ring-rose-200/70"
                            : "border-slate-200 hover:border-blue-200",
                        ].join(" ")}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-mono text-[11px] font-extrabold text-[var(--c-lrs-blue)]">
                            {item.ticketNo}
                          </span>
                          <div className="flex flex-wrap items-center gap-1">
                            <span
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${urgencyBadgeClasses(item.urgency)}`}
                            >
                              {item.urgency}
                            </span>
                            <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                              {item.complaintType === "NON_TEKNIS" ? "Non-Teknis" : "Teknis"}
                            </span>
                          </div>
                        </div>

                        <h3 className="mt-2 line-clamp-2 text-xs font-bold text-slate-900">
                          {item.title}
                        </h3>
                        <p className="mt-1 truncate text-[11px] font-semibold text-slate-600">
                          {item.projectName}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">
                          Pelapor: {item.reporterName}
                          {item.picName ? ` · PIC: ${item.picName}` : ""}
                        </p>

                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold ${slaBadgeClasses(item.sla.state)}`}
                          >
                            {item.sla.label}
                          </span>
                          {item.attachmentCount > 0 && (
                            <span className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                              {item.attachmentCount} lampiran
                            </span>
                          )}
                          {item.hasRcaCapa && (
                            <span className="rounded-lg border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[var(--c-lrs-blue)]">
                              RCA/CAPA ✓
                            </span>
                          )}
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-100 pt-2.5">
                          <button
                            type="button"
                            onClick={() => onOpenDetail(item)}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-blue-300 hover:text-[var(--c-lrs-blue)]"
                          >
                            Detail &amp; RCA/CAPA
                          </button>

                          {canManage && (
                            <div className="flex flex-wrap items-center gap-1">
                              {item.status === "OPEN" && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => onQuickMove(item, "IN_PROGRESS")}
                                  className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-600 disabled:opacity-50"
                                >
                                  Proses →
                                </button>
                              )}
                              {item.status === "IN_PROGRESS" && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    item.hasRcaCapa
                                      ? onQuickMove(item, "RESOLVED")
                                      : onOpenDetail(item, "RESOLVED")
                                  }
                                  className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  Selesai ✓
                                </button>
                              )}
                              {item.status === "RESOLVED" && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => onQuickMove(item, "IN_PROGRESS")}
                                  className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                                >
                                  ↺ Revisi Proses
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
