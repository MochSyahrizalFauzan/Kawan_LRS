"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  COMPANY_NAME,
  type ComplaintBoardSummary,
  type ComplaintListItem,
  type PersonnelListItem,
  type ProjectListItem,
} from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import { useAdminAuth } from "@/lib/auth-context";
import {
  deleteComplaint,
  exportComplaintsReport,
  fetchActivePersonnelForDropdown,
  fetchActiveProjectsForDropdown,
  fetchComplaints,
  updateComplaintWorkflow,
} from "./api";
import { ComplaintDetailDialog } from "./ComplaintDetailDialog";
import { ComplaintImportTab } from "./ComplaintImportTab";
import { ComplaintKanbanView } from "./ComplaintKanbanView";
import { ComplaintTableView } from "./ComplaintTableView";
import { ManualComplaintDialog } from "./ManualComplaintDialog";

type ComplaintTabKey = "kanban" | "table" | "import";

const EMPTY_SUMMARY: ComplaintBoardSummary = {
  total: 0,
  open: 0,
  inProgress: 0,
  resolved: 0,
  slaOnTrack: 0,
  slaNearBreach: 0,
  slaBreached: 0,
};

const YEAR_OPTIONS = ["2024", "2025", "2026", "2027"] as const;
const MONTH_OPTIONS = [
  { value: "1", label: "Jan" },
  { value: "2", label: "Feb" },
  { value: "3", label: "Mar" },
  { value: "4", label: "Apr" },
  { value: "5", label: "Mei" },
  { value: "6", label: "Jun" },
  { value: "7", label: "Jul" },
  { value: "8", label: "Agu" },
  { value: "9", label: "Sep" },
  { value: "10", label: "Okt" },
  { value: "11", label: "Nov" },
  { value: "12", label: "Des" },
] as const;

export function ComplaintsWorkspace() {
  const { hasPermission } = useAdminAuth();
  const canCreate = hasPermission("complaint.create");
  const canManage = hasPermission("complaint.manage");
  const canDelete = hasPermission("complaint.delete");
  const canImport = hasPermission("complaint.import");
  const canExport = hasPermission("complaint.export");

  const deleteDialogRef = useRef<HTMLDialogElement>(null);

  const [activeTab, setActiveTab] = useState<ComplaintTabKey>("kanban");
  const [projects, setProjects] = useState<readonly ProjectListItem[]>([]);
  const [personnel, setPersonnel] = useState<readonly PersonnelListItem[]>([]);

  // Filter
  const [search, setSearch] = useState("");
  const [projectId, setProjectId] = useState("all");
  const [complaintType, setComplaintType] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [slaState, setSlaState] = useState("ALL");
  const [fromYear, setFromYear] = useState("");
  const [fromMonth, setFromMonth] = useState("");
  const [toYear, setToYear] = useState("");
  const [toMonth, setToMonth] = useState("");
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<readonly ComplaintListItem[]>([]);
  const [summary, setSummary] = useState<ComplaintBoardSummary>(EMPTY_SUMMARY);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [reloadSeq, setReloadSeq] = useState(0);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [exporting, setExporting] = useState<"xlsx" | "csv" | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "info" | "error"; text: string } | null>(null);

  const [detailTarget, setDetailTarget] = useState<{
    id: string;
    presetStatus?: "OPEN" | "IN_PROGRESS" | "RESOLVED";
  } | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ComplaintListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Load master dropdowns
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchActiveProjectsForDropdown().catch(() => ({ items: [] as ProjectListItem[] })),
      fetchActivePersonnelForDropdown().catch(() => ({ items: [] as PersonnelListItem[] })),
    ]).then(([projRes, persRes]) => {
      if (cancelled) return;
      setProjects(projRes.items);
      setPersonnel(persRes.items);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load daftar keluhan & ringkasan Kanban SLA
  useEffect(() => {
    if (activeTab === "import") return;
    let cancelled = false;
    const effectivePageSize = activeTab === "kanban" ? 100 : 15;
    fetchComplaints({
      search,
      projectId,
      complaintType,
      status: activeTab === "kanban" ? undefined : statusFilter,
      slaState,
      fromYear,
      fromMonth,
      toYear,
      toMonth,
      page: activeTab === "kanban" ? 1 : page,
      pageSize: effectivePageSize,
    })
      .then((res) => {
        if (cancelled) return;
        setItems(res.items);
        setSummary(res.summary);
        setTotal(res.meta.total);
        setTotalPages(res.meta.totalPages);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setNotice({
          kind: "error",
          text: err instanceof Error ? err.message : "Gagal memuat data keluhan.",
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeTab,
    search,
    projectId,
    complaintType,
    statusFilter,
    slaState,
    fromYear,
    fromMonth,
    toYear,
    toMonth,
    page,
    reloadSeq,
  ]);

  useEffect(() => {
    const el = deleteDialogRef.current;
    if (!el) return;
    if (deleteTarget) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [deleteTarget]);

  const triggerReload = useCallback(() => {
    setReloadSeq((n) => n + 1);
  }, []);

  async function handleQuickMove(
    item: ComplaintListItem,
    nextStatus: "OPEN" | "IN_PROGRESS" | "RESOLVED",
  ) {
    setBusyId(item.id);
    setNotice(null);
    try {
      await updateComplaintWorkflow(item.id, { status: nextStatus });
      triggerReload();
      setNotice({
        kind: "success",
        text: `Status tiket ${item.ticketNo} diperbarui menjadi ${nextStatus}.`,
      });
    } catch (err) {
      if (err instanceof ApiError && err.code === "RCA_CAPA_REQUIRED") {
        setDetailTarget({ id: item.id, presetStatus: "RESOLVED" });
      } else {
        setNotice({
          kind: "error",
          text: err instanceof Error ? err.message : "Gagal mengubah status tiket.",
        });
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleExport(format: "xlsx" | "csv") {
    setExporting(format);
    setNotice(null);
    try {
      await exportComplaintsReport(format, {
        search,
        projectId,
        complaintType,
        status: statusFilter,
        slaState,
        fromYear,
        fromMonth,
        toYear,
        toMonth,
      });
      setNotice({
        kind: "success",
        text: `Laporan rekap keluhan format ${format.toUpperCase()} berhasil diunduh.`,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setNotice({
          kind: "info",
          text: err.message,
        });
      } else {
        setNotice({
          kind: "error",
          text: err instanceof Error ? err.message : "Gagal mengekspor laporan keluhan.",
        });
      }
    } finally {
      setExporting(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setNotice(null);
    try {
      const res = await deleteComplaint(deleteTarget.id);
      setDeleteTarget(null);
      triggerReload();
      setNotice({
        kind: "success",
        text: `Tiket keluhan ${res.ticketNo} beserta lampiran S3 berhasil dihapus.`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Gagal menghapus tiket keluhan.",
      });
    } finally {
      setDeleting(false);
    }
  }

  function resetFilters() {
    setSearch("");
    setProjectId("all");
    setComplaintType("all");
    setStatusFilter("all");
    setSlaState("ALL");
    setFromYear("");
    setFromMonth("");
    setToYear("");
    setToMonth("");
    setPage(1);
    setNotice(null);
  }

  const tabs: { key: ComplaintTabKey; label: string }[] = [
    { key: "kanban", label: `Papan Kanban SLA (${summary.total})` },
    { key: "table", label: "Tabel Keluhan" },
    ...(canImport ? [{ key: "import" as const, label: "Import Excel & Rollback" }] : []),
  ];

  return (
    <div className="space-y-5">
      {/* Header & Aksi Utama */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:flex-row lg:items-center lg:p-6">
        <div>
          <p className="text-xs font-bold tracking-wider text-[var(--c-lrs-blue)] uppercase">
            MOD-04 · Manajemen Keluhan &amp; SLA 48 Jam ({COMPANY_NAME})
          </p>
          <h1 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            Keluhan Pelanggan, Kanban SLA &amp; RCA/CAPA
          </h1>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500 sm:text-sm">
            Pantau target penanganan SLA 48 jam WIB, kelola papan Kanban 3 kolom, dokumentasikan RCA
            &amp; CAPA, serta lakukan impor batch keluhan terisolasi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCreate && (
            <button
              type="button"
              onClick={() => setManualOpen(true)}
              className="rounded-xl bg-[var(--c-lrs-blue)] px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[var(--c-lrs-blue-dark)]"
            >
              + Input Keluhan Manual
            </button>
          )}
          {canExport && (
            <>
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => handleExport("xlsx")}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {exporting === "xlsx" ? "Menyiapkan..." : "Ekspor Excel (.xlsx)"}
              </button>
              <button
                type="button"
                disabled={exporting !== null}
                onClick={() => handleExport("csv")}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {exporting === "csv" ? "Menyiapkan..." : "Ekspor CSV"}
              </button>
            </>
          )}
        </div>
      </section>

      {/* Tab Switcher (flex-wrap aman di 375px) */}
      <div
        role="tablist"
        aria-label="Navigasi Manajemen Keluhan"
        className="flex flex-wrap gap-1 rounded-2xl border border-slate-200 bg-slate-100 p-1"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveTab(tab.key);
                setNotice(null);
              }}
              className={[
                "rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-all",
                active
                  ? "bg-[var(--c-lrs-blue)] text-white shadow-2xs"
                  : "text-slate-600 hover:bg-white/80 hover:text-slate-900",
              ].join(" ")}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {notice && activeTab !== "import" && (
        <div
          role="status"
          className={[
            "rounded-2xl border px-4 py-3 text-xs font-semibold",
            notice.kind === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : notice.kind === "info"
                ? "border-amber-200 bg-amber-50 text-amber-900"
                : "border-rose-200 bg-rose-50 text-rose-700",
          ].join(" ")}
        >
          {notice.text}
        </div>
      )}

      {/* Bar Filter (untuk Kanban & Tabel) */}
      {activeTab !== "import" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari tiket, proyek, pelapor, PIC..."
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs lg:col-span-2"
            />
            <select
              aria-label="Filter Proyek"
              value={projectId}
              onChange={(e) => {
                setProjectId(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
            >
              <option value="all">Semua Proyek</option>
              <option value="GENERAL">Umum / Non-Kontrak</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter Klasifikasi"
              value={complaintType}
              onChange={(e) => {
                setComplaintType(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
            >
              <option value="all">Semua Jenis</option>
              <option value="TEKNIS">Teknis</option>
              <option value="NON_TEKNIS">Non-Teknis</option>
            </select>
            <select
              aria-label="Filter SLA"
              value={slaState}
              onChange={(e) => {
                setSlaState(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
            >
              <option value="ALL">Semua Status SLA</option>
              <option value="BREACHED">Melewati SLA 48 Jam</option>
              <option value="NEAR_BREACH">Mendekati Batas</option>
              <option value="ON_TRACK">Tepat Waktu</option>
            </select>
            {activeTab === "table" ? (
              <select
                aria-label="Filter Status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              >
                <option value="all">Semua Status</option>
                <option value="OPEN">Open</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="RESOLVED">Resolved</option>
              </select>
            ) : (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Reset Filter
              </button>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-slate-500">Periode WIB:</span>
            <select
              aria-label="Bulan Awal"
              value={fromMonth}
              onChange={(e) => {
                setFromMonth(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
            >
              <option value="">Bln Awal</option>
              {MONTH_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Tahun Awal"
              value={fromYear}
              onChange={(e) => {
                setFromYear(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
            >
              <option value="">Thn Awal</option>
              {YEAR_OPTIONS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <span className="text-slate-400">s.d.</span>
            <select
              aria-label="Bulan Akhir"
              value={toMonth}
              onChange={(e) => {
                setToMonth(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
            >
              <option value="">Bln Akhir</option>
              {MONTH_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Tahun Akhir"
              value={toYear}
              onChange={(e) => {
                setToYear(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
            >
              <option value="">Thn Akhir</option>
              {YEAR_OPTIONS.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            {activeTab === "table" && (
              <button
                type="button"
                onClick={resetFilters}
                className="ml-auto rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Reset Filter
              </button>
            )}
          </div>
        </section>
      )}

      {/* Konten Tab Aktif */}
      {activeTab === "kanban" &&
        (loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            Memuat papan Kanban SLA keluhan...
          </div>
        ) : (
          <ComplaintKanbanView
            items={items}
            summary={summary}
            canManage={canManage}
            busyId={busyId}
            onOpenDetail={(item, presetStatus) => setDetailTarget({ id: item.id, presetStatus })}
            onQuickMove={handleQuickMove}
          />
        ))}

      {activeTab === "table" &&
        (loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
            Memuat daftar keluhan...
          </div>
        ) : (
          <ComplaintTableView
            items={items}
            page={page}
            totalPages={totalPages}
            total={total}
            canDelete={canDelete}
            onPageChange={setPage}
            onOpenDetail={(item) => setDetailTarget({ id: item.id })}
            onRequestDelete={setDeleteTarget}
          />
        ))}

      {activeTab === "import" && canImport && (
        <ComplaintImportTab onDataChanged={triggerReload} />
      )}

      {/* Dialog Detail & RCA/CAPA */}
      <ComplaintDetailDialog
        complaintId={detailTarget?.id ?? null}
        presetStatus={detailTarget?.presetStatus}
        canManage={canManage}
        personnelOptions={personnel}
        onClose={() => setDetailTarget(null)}
        onSaved={(updated) => {
          triggerReload();
          setDetailTarget(null);
          setNotice({
            kind: "success",
            text: `Tiket ${updated.ticketNo} berhasil diperbarui (Status: ${updated.status}).`,
          });
        }}
      />

      {/* Dialog Input Keluhan Manual */}
      <ManualComplaintDialog
        open={manualOpen}
        projectOptions={projects}
        personnelOptions={personnel}
        onClose={() => setManualOpen(false)}
        onCreated={(created) => {
          setManualOpen(false);
          triggerReload();
          setNotice({
            kind: "success",
            text: `Keluhan manual ${created.ticketNo} berhasil dicatat (SLA 48 jam WIB aktif).`,
          });
        }}
      />

      {/* Dialog Konfirmasi Hapus Tiket */}
      <dialog
        ref={deleteDialogRef}
        onCancel={(e) => {
          e.preventDefault();
          setDeleteTarget(null);
        }}
        className="m-auto w-[calc(100%-1.5rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-2xl backdrop:bg-slate-900/60"
      >
        <div className="space-y-4">
          <h3 className="text-sm font-extrabold text-slate-900">
            Hapus Tiket {deleteTarget?.ticketNo}?
          </h3>
          <p className="text-slate-600">
            Tindakan ini akan menghapus tiket keluhan beserta seluruh berkas lampirannya di storage
            S3/RustFS secara permanen dan dicatat di Audit Trail.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="rounded-xl border border-slate-200 px-3.5 py-2 font-bold text-slate-700"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="rounded-xl bg-[#D32F2F] px-3.5 py-2 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {deleting ? "Menghapus..." : "Ya, Hapus Permanen"}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
