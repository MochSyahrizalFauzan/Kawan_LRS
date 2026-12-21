"use client";

import type { ComplaintListItem } from "@kawan-lrs/shared";
import { slaBadgeClasses, urgencyBadgeClasses } from "./ComplaintKanbanView";

export interface ComplaintTableViewProps {
  readonly items: readonly ComplaintListItem[];
  readonly page: number;
  readonly totalPages: number;
  readonly total: number;
  readonly canDelete: boolean;
  readonly onPageChange: (nextPage: number) => void;
  readonly onOpenDetail: (item: ComplaintListItem) => void;
  readonly onRequestDelete: (item: ComplaintListItem) => void;
}

function statusPill(status: ComplaintListItem["status"]): { label: string; cls: string } {
  if (status === "RESOLVED") {
    return { label: "Resolved", cls: "border-emerald-200 bg-emerald-50 text-emerald-700" };
  }
  if (status === "IN_PROGRESS") {
    return { label: "In Progress", cls: "border-amber-200 bg-amber-50 text-amber-800" };
  }
  return { label: "Open", cls: "border-rose-200 bg-rose-50 text-[#D32F2F]" };
}

export function ComplaintTableView({
  items,
  page,
  totalPages,
  total,
  canDelete,
  onPageChange,
  onOpenDetail,
  onRequestDelete,
}: ComplaintTableViewProps) {
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
        Tidak ada tiket keluhan yang cocok dengan filter aktif.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Tabel Desktop */}
      <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs md:block">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold tracking-wider text-slate-500 uppercase">
              <th className="px-4 py-3">Tiket &amp; Waktu WIB</th>
              <th className="px-4 py-3">Proyek &amp; Keluhan</th>
              <th className="px-4 py-3">Klasifikasi</th>
              <th className="px-4 py-3">Status &amp; SLA 48 Jam</th>
              <th className="px-4 py-3">PIC &amp; RCA/CAPA</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item) => {
              const st = statusPill(item.status);
              return (
                <tr key={item.id} className="hover:bg-slate-50/80">
                  <td className="px-4 py-3 align-top whitespace-nowrap">
                    <p className="font-mono font-extrabold text-[var(--c-lrs-blue)]">{item.ticketNo}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">{item.submittedAtWib}</p>
                    <span className="mt-1 inline-block rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                      {item.source === "MANUAL_ADMIN"
                        ? "Manual Admin"
                        : item.source === "EXCEL_IMPORT"
                          ? "Import Excel"
                          : "Portal Publik"}
                    </span>
                  </td>
                  <td className="max-w-xs px-4 py-3 align-top">
                    <p className="font-bold text-slate-900">{item.title}</p>
                    <p className="mt-0.5 text-[11px] font-semibold text-slate-600">{item.projectName}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Pelapor: {item.reporterName}
                      {item.reporterCompany ? ` (${item.reporterCompany})` : ""}
                    </p>
                  </td>
                  <td className="px-4 py-3 align-top whitespace-nowrap">
                    <span className="inline-block rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                      {item.complaintType === "NON_TEKNIS" ? "Non-Teknis" : "Teknis"}
                    </span>
                    <div className="mt-1">
                      <span
                        className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${urgencyBadgeClasses(item.urgency)}`}
                      >
                        {item.urgency}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top whitespace-nowrap">
                    <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${st.cls}`}>
                      {st.label}
                    </span>
                    <div className="mt-1">
                      <span
                        className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${slaBadgeClasses(item.sla.state)}`}
                      >
                        {item.sla.label}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <p className="font-semibold text-slate-800">{item.picName ?? "Belum ditetapkan"}</p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {item.hasRcaCapa ? "RCA/CAPA terisi" : "RCA/CAPA belum lengkap"}
                      {item.attachmentCount > 0 ? ` · ${item.attachmentCount} lampiran` : ""}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-right align-top whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenDetail(item)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-[var(--c-lrs-blue)] hover:bg-blue-50"
                      >
                        Detail / RCA
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => onRequestDelete(item)}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Kartu Mobile */}
      <div className="space-y-3 md:hidden">
        {items.map((item) => {
          const st = statusPill(item.status);
          return (
            <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-extrabold text-[var(--c-lrs-blue)]">
                  {item.ticketNo}
                </span>
                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>
                  {st.label}
                </span>
              </div>
              <h3 className="mt-2 text-sm font-bold text-slate-900">{item.title}</h3>
              <p className="mt-0.5 text-xs font-semibold text-slate-600">{item.projectName}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {item.reporterName} · {item.submittedAtWib}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <span
                  className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${slaBadgeClasses(item.sla.state)}`}
                >
                  {item.sla.label}
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${urgencyBadgeClasses(item.urgency)}`}
                >
                  {item.urgency}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
                <button
                  type="button"
                  onClick={() => onOpenDetail(item)}
                  className="flex-1 rounded-xl bg-[var(--c-lrs-blue)] px-3 py-2 text-xs font-bold text-white"
                >
                  Detail &amp; RCA/CAPA
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => onRequestDelete(item)}
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700"
                  >
                    Hapus
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Paginasi */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs">
        <span className="text-slate-600">
          Menampilkan halaman <strong>{page}</strong> dari <strong>{totalPages}</strong> (Total{" "}
          <strong>{total}</strong> tiket)
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            ← Sebelumnya
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            Berikutnya →
          </button>
        </div>
      </div>
    </div>
  );
}
