"use client";

import { useEffect, useState, type FormEvent } from "react";
import type {
  PersonnelListItem,
  ProjectListItem,
  QrCategoryMode,
  QrExpiryPreset,
  QrLinkListItem,
  QrLockedCategory,
} from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import { useAdminAuth } from "@/lib/auth-context";
import { fetchPersonnel, fetchProjects } from "@/modules/master-data/api";
import { createQrLink, downloadQrCardPng } from "./api";
import { QrCardPreview } from "./QrCardPreview";

const EXPIRY_PRESET_LABELS: Record<QrExpiryPreset, string> = {
  "15m": "15 Menit",
  "1h": "1 Jam",
  "24h": "24 Jam (1 Hari)",
  "7d": "7 Hari",
  "30d": "30 Hari",
  custom: "Tanggal & Jam Kustom (WIB)",
  never: "Permanen (Tanpa Batas)",
};

export interface QrGeneratorTabProps {
  readonly generalQr: QrLinkListItem | null;
  readonly onCreated: (created: QrLinkListItem) => void;
}

export function QrGeneratorTab({ generalQr, onCreated }: QrGeneratorTabProps) {
  const { hasPermission } = useAdminAuth();
  const canCreate = hasPermission("qr.create");
  const canDownload = hasPermission("qr.download");

  const [activeProjects, setActiveProjects] = useState<ProjectListItem[]>([]);
  const [activePersonnel, setActivePersonnel] = useState<PersonnelListItem[]>([]);
  const [loadingMaster, setLoadingMaster] = useState(true);

  // Form Generator QR Proyek
  const [title, setTitle] = useState("");
  const [projectId, setProjectId] = useState("");
  const [personnelId, setPersonnelId] = useState("");
  const [categoryMode, setCategoryMode] = useState<QrCategoryMode>("OPEN");
  const [lockedCategory, setLockedCategory] = useState<QrLockedCategory>("B");
  const [expiryPreset, setExpiryPreset] = useState<QrExpiryPreset>("7d");
  const [customExpiryLocal, setCustomExpiryLocal] = useState("");
  const [prefillClientName, setPrefillClientName] = useState("");
  const [prefillClientInstitution, setPrefillClientInstitution] = useState("");
  const [prefillClientRole, setPrefillClientRole] = useState("");
  const [prefillClientPhone, setPrefillClientPhone] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [createdQr, setCreatedQr] = useState<QrLinkListItem | null>(null);
  const [copiedGeneral, setCopiedGeneral] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchProjects({ activeOnly: true, page: 1, pageSize: 200 }),
      fetchPersonnel({ activeOnly: true, page: 1, pageSize: 200 }),
    ])
      .then(([projRes, persRes]) => {
        if (cancelled) return;
        setActiveProjects([...projRes.items]);
        setActivePersonnel([...persRes.items]);
      })
      .catch(() => {
        if (cancelled) return;
        setFeedback({
          type: "error",
          text: "Gagal memuat daftar proyek/personel aktif untuk generator QR.",
        });
      })
      .finally(() => {
        if (!cancelled) setLoadingMaster(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const selectedProject = activeProjects.find((p) => p.id === projectId) ?? null;

  function handleProjectSelect(nextId: string) {
    setProjectId(nextId);
    const matched = activeProjects.find((p) => p.id === nextId);
    if (matched) {
      if (!title.trim()) {
        setTitle(`Survei Proyek — ${matched.name}`);
      }
      if (!prefillClientInstitution.trim()) {
        setPrefillClientInstitution(matched.clientName);
      }
    }
  }

  async function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const expiresAtIso =
        expiryPreset === "custom" && customExpiryLocal
          ? `${customExpiryLocal}:00+07:00`
          : null;

      const created = await createQrLink({
        title: title.trim() || (selectedProject ? `Survei — ${selectedProject.name}` : "Tautan Survei Proyek"),
        type: "PROJECT",
        projectId,
        personnelId: personnelId || null,
        categoryMode,
        lockedCategory: categoryMode === "LOCKED" ? lockedCategory : null,
        prefillClientName: prefillClientName.trim() || null,
        prefillClientInstitution: prefillClientInstitution.trim() || null,
        prefillClientRole: prefillClientRole.trim() || null,
        prefillClientPhone: prefillClientPhone.trim() || null,
        expiryPreset,
        expiresAt: expiresAtIso,
      });

      setCreatedQr(created);
      setFeedback({
        type: "success",
        text: `Kartu QR ${created.qrCodeLabel} (/q/${created.shortCode}) berhasil diaktifkan dan siap dibagikan.`,
      });
      onCreated(created);
    } catch (error) {
      setFeedback({
        type: "error",
        text: error instanceof ApiError ? error.message : "Gagal membuat tautan QR baru.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyGeneral() {
    if (!generalQr) return;
    try {
      await navigator.clipboard.writeText(generalQr.shortUrl);
      setCopiedGeneral(true);
      setTimeout(() => setCopiedGeneral(false), 2000);
    } catch {
      setFeedback({ type: "error", text: "Gagal menyalin tautan umum." });
    }
  }

  return (
    <div className="space-y-6">
      {/* Bagian 1: Kartu Cepat Survei Umum (QR-GENERAL) */}
      {generalQr && (
        <section className="rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50/70 via-white to-teal-50/40 p-5 shadow-2xs">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[var(--c-lrs-blue)] px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                  {generalQr.qrCodeLabel}
                </span>
                <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                  Akses Cepat • Non-Kontrak
                </span>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                  Permanen
                </span>
              </div>
              <h2 className="text-base font-extrabold text-slate-900">{generalQr.title}</h2>
              <p className="text-xs text-slate-600">
                Tautan siap pakai untuk klien yang belum memiliki nomor kontrak resmi. Klien memilih layanan &amp;
                kategori sendiri di gerbang portal.
              </p>
              <p className="font-mono text-xs text-[var(--c-lrs-blue)] break-all">{generalQr.shortUrl}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyGeneral}
                className="kawan-btn-primary rounded-xl px-3.5 py-2 text-xs font-bold text-white"
              >
                {copiedGeneral ? "✓ Tautan Disalin" : "Salin Tautan Umum"}
              </button>
              {canDownload && (
                <button
                  type="button"
                  onClick={() => void downloadQrCardPng(generalQr.id, generalQr.shortCode)}
                  className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  Unduh Kartu PNG
                </button>
              )}
              <a
                href={`/q/${encodeURIComponent(generalQr.shortCode)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Buka Pratinjau ↗
              </a>
            </div>
          </div>
        </section>
      )}

      {feedback && (
        <div
          role="status"
          className={[
            "rounded-xl border px-4 py-3 text-sm font-medium",
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900",
          ].join(" ")}
        >
          {feedback.text}
        </div>
      )}

      {/* Bagian 2: Generator QR Khusus Proyek + Pratinjau Kartu Siap Cetak */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleCreateSubmit}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-7"
        >
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-base font-extrabold text-slate-900">Generator QR Khusus Proyek</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Pilih proyek aktif dari Master Data, atur mode kategori kuesioner (Opsi 1 Terkunci atau Opsi 2 Terbuka),
              dan tentukan masa berlaku tautan (WIB).
            </p>
          </div>

          <div className="space-y-3.5 text-sm">
            <div>
              <label htmlFor="qr-project-select" className="mb-1 block text-xs font-bold text-slate-700">
                Proyek Aktif <span className="text-rose-500">*</span>
              </label>
              <select
                id="qr-project-select"
                name="projectId"
                required
                disabled={loadingMaster || !canCreate}
                value={projectId}
                onChange={(e) => handleProjectSelect(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none disabled:bg-slate-50"
              >
                <option value="">{loadingMaster ? "Memuat proyek aktif..." : "— Pilih Proyek Aktif —"}</option>
                {activeProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.code}] {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="qr-title" className="mb-1 block text-xs font-bold text-slate-700">
                  Judul Kartu QR <span className="text-rose-500">*</span>
                </label>
                <input
                  id="qr-title"
                  name="title"
                  type="text"
                  required
                  disabled={!canCreate}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Survei Pelaksanaan Proyek LRT"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none disabled:bg-slate-50"
                />
              </div>

              <div>
                <label htmlFor="qr-personnel-select" className="mb-1 block text-xs font-bold text-slate-700">
                  Personel Pendamping (Opsional)
                </label>
                <select
                  id="qr-personnel-select"
                  name="personnelId"
                  disabled={loadingMaster || !canCreate}
                  value={personnelId}
                  onChange={(e) => setPersonnelId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none disabled:bg-slate-50"
                >
                  <option value="">— Tanpa Personel Khusus —</option>
                  {activePersonnel.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name} ({person.division})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Mode Kategori: Opsi 1 Terkunci vs Opsi 2 Terbuka */}
            <fieldset className="space-y-2">
              <legend className="text-xs font-bold text-slate-700">Mode Kategori Kuesioner (FRM-QOP-06-02)</legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label
                  className={[
                    "flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors",
                    categoryMode === "OPEN"
                      ? "border-[var(--c-lrs-blue)] bg-blue-50/50"
                      : "border-slate-200 bg-slate-50/60 hover:bg-white",
                  ].join(" ")}
                >
                  <input
                    id="qr-mode-open"
                    name="categoryMode"
                    type="radio"
                    value="OPEN"
                    checked={categoryMode === "OPEN"}
                    onChange={() => setCategoryMode("OPEN")}
                    disabled={!canCreate}
                    className="mt-0.5 text-[var(--c-lrs-blue)]"
                  />
                  <span>
                    <span className="block text-xs font-bold text-slate-900">Opsi 2 • Terbuka (Semua Kategori)</span>
                    <span className="mt-0.5 block text-[11px] text-slate-500">
                      Klien bebas memilih kategori A, B, atau C di portal.
                    </span>
                  </span>
                </label>

                <label
                  className={[
                    "flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors",
                    categoryMode === "LOCKED"
                      ? "border-[var(--c-lrs-blue)] bg-blue-50/50"
                      : "border-slate-200 bg-slate-50/60 hover:bg-white",
                  ].join(" ")}
                >
                  <input
                    id="qr-mode-locked"
                    name="categoryMode"
                    type="radio"
                    value="LOCKED"
                    checked={categoryMode === "LOCKED"}
                    onChange={() => setCategoryMode("LOCKED")}
                    disabled={!canCreate}
                    className="mt-0.5 text-[var(--c-lrs-blue)]"
                  />
                  <span>
                    <span className="block text-xs font-bold text-slate-900">Opsi 1 • Terkunci (Spesifik)</span>
                    <span className="mt-0.5 block text-[11px] text-slate-500">
                      Mengunci kategori A/B/C saat klien masuk ke formulir survei.
                    </span>
                  </span>
                </label>
              </div>

              {categoryMode === "LOCKED" && (
                <div className="pt-1">
                  <label htmlFor="qr-locked-category" className="mb-1 block text-xs font-bold text-slate-700">
                    Pilih Kategori Terkunci <span className="text-rose-500">*</span>
                  </label>
                  <select
                    id="qr-locked-category"
                    name="lockedCategory"
                    value={lockedCategory}
                    onChange={(e) => setLockedCategory(e.target.value as QrLockedCategory)}
                    disabled={!canCreate}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
                  >
                    <option value="A">Kategori A — Layanan &amp; Dukungan (5 indikator)</option>
                    <option value="B">Kategori B — Pelaksanaan Proyek (11 indikator)</option>
                    <option value="C">Kategori C — Masa Pemeliharaan (5 indikator)</option>
                  </select>
                </div>
              )}
            </fieldset>

            {/* Masa Berlaku */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="qr-expiry-preset" className="mb-1 block text-xs font-bold text-slate-700">
                  Masa Berlaku Tautan (WIB)
                </label>
                <select
                  id="qr-expiry-preset"
                  name="expiryPreset"
                  value={expiryPreset}
                  onChange={(e) => setExpiryPreset(e.target.value as QrExpiryPreset)}
                  disabled={!canCreate}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--c-lrs-blue)] focus:outline-none"
                >
                  {(Object.keys(EXPIRY_PRESET_LABELS) as QrExpiryPreset[]).map((key) => (
                    <option key={key} value={key}>
                      {EXPIRY_PRESET_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>

              {expiryPreset === "custom" && (
                <div>
                  <label htmlFor="qr-expiry-custom" className="mb-1 block text-xs font-bold text-slate-700">
                    Tanggal &amp; Jam Kedaluwarsa (WIB) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="qr-expiry-custom"
                    name="expiresAt"
                    type="datetime-local"
                    required
                    disabled={!canCreate}
                    value={customExpiryLocal}
                    onChange={(e) => setCustomExpiryLocal(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[var(--c-lrs-blue)] focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Prefill Identitas Klien (Opsional) */}
            <details className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <summary className="cursor-pointer text-xs font-bold text-slate-700">
                Prefill Identitas Responden (Opsional)
              </summary>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="qr-prefill-name" className="mb-1 block text-[11px] font-bold text-slate-600">
                    Nama Responden
                  </label>
                  <input
                    id="qr-prefill-name"
                    name="prefillClientName"
                    type="text"
                    value={prefillClientName}
                    onChange={(e) => setPrefillClientName(e.target.value)}
                    placeholder="Opsional"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="qr-prefill-inst" className="mb-1 block text-[11px] font-bold text-slate-600">
                    Instansi Klien
                  </label>
                  <input
                    id="qr-prefill-inst"
                    name="prefillClientInstitution"
                    type="text"
                    value={prefillClientInstitution}
                    onChange={(e) => setPrefillClientInstitution(e.target.value)}
                    placeholder="Otomatis dari proyek"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="qr-prefill-role" className="mb-1 block text-[11px] font-bold text-slate-600">
                    Jabatan / Bagian
                  </label>
                  <input
                    id="qr-prefill-role"
                    name="prefillClientRole"
                    type="text"
                    value={prefillClientRole}
                    onChange={(e) => setPrefillClientRole(e.target.value)}
                    placeholder="Opsional"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="qr-prefill-phone" className="mb-1 block text-[11px] font-bold text-slate-600">
                    No. Telepon / WA
                  </label>
                  <input
                    id="qr-prefill-phone"
                    name="prefillClientPhone"
                    type="tel"
                    value={prefillClientPhone}
                    onChange={(e) => setPrefillClientPhone(e.target.value)}
                    placeholder="Opsional"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                  />
                </div>
              </div>
            </details>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
            <p className="text-[11px] text-slate-500">
              {canCreate
                ? "Tautan aktif langsung dapat dipindai menuju gerbang Zero-Login."
                : "Akun Anda hanya memiliki izin baca (tidak dapat membuat QR baru)."}
            </p>
            {canCreate && (
              <button
                type="submit"
                disabled={submitting || !projectId}
                className="kawan-btn-primary rounded-xl px-5 py-2.5 text-xs font-bold text-white disabled:opacity-60"
              >
                {submitting ? "Mengaktifkan Kartu..." : "Buat & Aktifkan QR"}
              </button>
            )}
          </div>
        </form>

        {/* Pratinjau Kartu QR Siap Cetak */}
        <div className="lg:col-span-5">
          <QrCardPreview
            qrLink={createdQr}
            draftTitle={title}
            draftProjectName={selectedProject?.name ?? null}
            draftProjectCode={selectedProject?.code ?? null}
            draftCategoryMode={categoryMode}
            draftLockedCategory={categoryMode === "LOCKED" ? lockedCategory : null}
            draftExpiryLabel={EXPIRY_PRESET_LABELS[expiryPreset]}
          />
        </div>
      </div>
    </div>
  );
}
