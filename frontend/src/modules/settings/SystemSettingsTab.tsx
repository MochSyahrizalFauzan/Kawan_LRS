"use client";

import { useEffect, useState } from "react";
import type { MailDriverValue, SystemSettingsResponse } from "@kawan-lrs/shared";
import { ApiError } from "@/lib/api-client";
import { fetchSystemSettings, sendTestEmail, updateSystemSettings } from "./api";

export interface SystemSettingsTabProps {
  readonly canManageSystem: boolean;
  readonly canManageNotifications: boolean;
  readonly defaultTestEmail?: string;
}

const DRIVER_META: readonly {
  readonly value: MailDriverValue;
  readonly label: string;
  readonly hint: string;
}[] = [
  { value: "log", label: "Log (Simulasi Lokal)", hint: "Mencatat email ke email_logs tanpa keluar jaringan." },
  { value: "smtp", label: "SMTP (Nodemailer)", hint: "Memerlukan SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS di .env." },
  { value: "resend", label: "Resend HTTP API", hint: "Memerlukan RESEND_API_KEY di .env (tanpa password SMTP)." },
  { value: "mailtarget", label: "Mailtarget HTTP API", hint: "Memerlukan MAILTARGET_API_KEY di .env." },
];

export function SystemSettingsTab({
  canManageSystem,
  canManageNotifications,
  defaultTestEmail,
}: SystemSettingsTabProps) {
  const [settings, setSettings] = useState<SystemSettingsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const [csiTargetPct, setCsiTargetPct] = useState("80");
  const [slaDefaultHours, setSlaDefaultHours] = useState("48");
  const [smapUrl, setSmapUrl] = useState("https://lrs.co.id/about-us/smap");

  const [mailDriver, setMailDriver] = useState<MailDriverValue>("log");
  const [mailFromName, setMailFromName] = useState("");
  const [mailFromAddress, setMailFromAddress] = useState("");

  const [savingSystem, setSavingSystem] = useState(false);
  const [savingMail, setSavingMail] = useState(false);

  const [testRecipient, setTestRecipient] = useState(defaultTestEmail ?? "");
  const [testNote, setTestNote] = useState("");
  const [sendingTest, setSendingTest] = useState(false);

  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchSystemSettings()
      .then((res) => {
        if (cancelled) return;
        setSettings(res);
        setCsiTargetPct(String(res.csiTargetPct));
        setSlaDefaultHours(String(res.slaDefaultHours));
        setSmapUrl(res.smapUrl);
        setMailDriver(res.mailDriver);
        setMailFromName(res.mailFromName);
        setMailFromAddress(res.mailFromAddress);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setNotice({
          kind: "error",
          text: err instanceof Error ? err.message : "Gagal memuat pengaturan sistem.",
        });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSaveSystem(e: React.FormEvent) {
    e.preventDefault();
    if (!canManageSystem) return;
    setSavingSystem(true);
    setNotice(null);
    try {
      const updated = await updateSystemSettings({
        csiTargetPct: Number.parseFloat(csiTargetPct),
        slaDefaultHours: Number.parseInt(slaDefaultHours, 10),
        smapUrl: smapUrl.trim(),
      });
      setSettings(updated);
      setNotice({
        kind: "success",
        text: `Target CSI (${updated.csiTargetPct}%) & parameter sistem berhasil disimpan. Cache CSI diperbarui.`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof ApiError || err instanceof Error ? err.message : "Gagal menyimpan pengaturan sistem.",
      });
    } finally {
      setSavingSystem(false);
    }
  }

  async function handleSaveMailer(e: React.FormEvent) {
    e.preventDefault();
    if (!canManageNotifications) return;
    setSavingMail(true);
    setNotice(null);
    try {
      const updated = await updateSystemSettings({
        mailDriver,
        mailFromName: mailFromName.trim(),
        mailFromAddress: mailFromAddress.trim(),
      });
      setSettings(updated);
      setNotice({
        kind: "success",
        text: `Konfigurasi mailer (${updated.mailDriver.toUpperCase()}) berhasil diperbarui.`,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof ApiError || err instanceof Error ? err.message : "Gagal menyimpan konfigurasi email.",
      });
    } finally {
      setSavingMail(false);
    }
  }

  async function handleSendTest(e: React.FormEvent) {
    e.preventDefault();
    if (!canManageNotifications) return;
    setSendingTest(true);
    setNotice(null);
    try {
      const res = await sendTestEmail({
        recipientEmail: testRecipient.trim(),
        note: testNote.trim() || undefined,
      });
      setNotice({
        kind: res.status === "FAILED" ? "error" : "success",
        text: res.message,
      });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof ApiError || err instanceof Error ? err.message : "Gagal mengirim email uji.",
      });
    } finally {
      setSendingTest(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        Memuat konfigurasi sistem &amp; mailer...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {notice && (
        <div
          role="status"
          className={[
            "rounded-2xl border px-4 py-3 text-xs font-semibold",
            notice.kind === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-700",
          ].join(" ")}
        >
          {notice.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Kartu 1: Target CSI & Parameter Sistem */}
        <form
          onSubmit={handleSaveSystem}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
        >
          <div className="border-b border-slate-100 pb-3">
            <h2 className="text-sm font-extrabold text-slate-900">
              Target Skor CSI &amp; Parameter Sistem
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Acuan target mutu perusahaan, batas SLA keluhan (WIB), dan tautan komitmen SMAP ISO 37001.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
            <label className="block space-y-1">
              <span className="font-bold text-slate-700">Target Skor CSI (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                step="0.1"
                required
                disabled={!canManageSystem}
                value={csiTargetPct}
                onChange={(e) => setCsiTargetPct(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-bold text-slate-900 disabled:opacity-60"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-bold text-slate-700">Target SLA Keluhan (Jam WIB)</span>
              <input
                type="number"
                min={1}
                max={720}
                required
                disabled={!canManageSystem}
                value={slaDefaultHours}
                onChange={(e) => setSlaDefaultHours(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-bold text-slate-900 disabled:opacity-60"
              />
            </label>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="font-bold text-slate-700">URL Komitmen SMAP ISO 37001</span>
            <input
              type="url"
              required
              disabled={!canManageSystem}
              value={smapUrl}
              onChange={(e) => setSmapUrl(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 disabled:opacity-60"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
            <span>Zona waktu baku: <strong>{settings?.timezone ?? "Asia/Jakarta"}</strong></span>
            {canManageSystem && (
              <button
                type="submit"
                disabled={savingSystem}
                className="rounded-xl bg-[var(--c-lrs-blue)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--c-lrs-blue-dark)] disabled:opacity-50"
              >
                {savingSystem ? "Menyimpan..." : "Simpan Parameter Sistem"}
              </button>
            )}
          </div>
        </form>

        {/* Kartu 2: Konfigurasi Driver Mailer */}
        <form
          onSubmit={handleSaveMailer}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">Konfigurasi Driver Email</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Kredensial SMTP/API Key hanya disimpan di `.env` server dan tidak pernah diekspos ke browser.
              </p>
            </div>
            {settings && (
              <span
                className={[
                  "rounded-full border px-2.5 py-1 text-[11px] font-bold",
                  settings.driverReadiness.activeDriverReady
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-amber-200 bg-amber-50 text-amber-800",
                ].join(" ")}
              >
                {settings.mailDriver.toUpperCase()}:{" "}
                {settings.driverReadiness.activeDriverReady ? "Siap" : "Env Belum Lengkap"}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px]">
            {DRIVER_META.map((drv) => {
              const ready = settings?.driverReadiness[drv.value] ?? false;
              return (
                <div
                  key={drv.value}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2"
                >
                  <span className="font-bold text-slate-700 uppercase">{drv.value}</span>
                  <span className={ready ? "font-bold text-emerald-700" : "font-semibold text-amber-700"}>
                    {ready ? "Siap" : "Belum Set"}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="space-y-3 text-xs">
            <label className="block space-y-1">
              <span className="font-bold text-slate-700">Driver Aktif</span>
              <select
                disabled={!canManageNotifications}
                value={mailDriver}
                onChange={(e) => setMailDriver(e.target.value as MailDriverValue)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 disabled:bg-slate-100"
              >
                {DRIVER_META.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="font-bold text-slate-700">Nama Pengirim</span>
                <input
                  type="text"
                  required
                  disabled={!canManageNotifications}
                  value={mailFromName}
                  onChange={(e) => setMailFromName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs disabled:opacity-60"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-bold text-slate-700">Email Pengirim</span>
                <input
                  type="email"
                  required
                  disabled={!canManageNotifications}
                  value={mailFromAddress}
                  onChange={(e) => setMailFromAddress(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs disabled:opacity-60"
                />
              </label>
            </div>
          </div>

          {canManageNotifications && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingMail}
                className="rounded-xl bg-[var(--c-lrs-blue)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--c-lrs-blue-dark)] disabled:opacity-50"
              >
                {savingMail ? "Menyimpan..." : "Simpan Konfigurasi Mailer"}
              </button>
            </div>
          )}
        </form>
      </div>

      {/* Kartu 3: Uji Kirim Email */}
      {canManageNotifications && (
        <form
          onSubmit={handleSendTest}
          className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
        >
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">Uji Kirim Email (`TEST_EMAIL`)</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Kirim email diagnostik menggunakan driver aktif ({(settings?.mailDriver ?? "log").toUpperCase()}) dan catat hasilnya ke Log Pengiriman Email.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <label className="block space-y-1">
              <span className="font-bold text-slate-700">Email Tujuan Uji *</span>
              <input
                type="email"
                required
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder="admin.mutu@lrs.co.id"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              />
            </label>
            <label className="block space-y-1 sm:col-span-2">
              <span className="font-bold text-slate-700">Catatan Uji (Opsional)</span>
              <div className="flex flex-wrap gap-2 sm:flex-nowrap">
                <input
                  type="text"
                  value={testNote}
                  onChange={(e) => setTestNote(e.target.value)}
                  placeholder="Contoh: Verifikasi koneksi mailer produksi"
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={sendingTest}
                  className="shrink-0 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {sendingTest ? "Mengirim..." : "Kirim Email Uji"}
                </button>
              </div>
            </label>
          </div>
        </form>
      )}
    </div>
  );
}
