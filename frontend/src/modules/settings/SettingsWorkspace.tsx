"use client";

import { useState } from "react";
import { COMPANY_NAME } from "@kawan-lrs/shared";
import { useAdminAuth } from "@/lib/auth-context";
import { EmailLogsTab } from "./EmailLogsTab";
import { RecipientsTab } from "./RecipientsTab";
import { SystemSettingsTab } from "./SystemSettingsTab";

type SettingsTabKey = "system" | "recipients" | "logs";

export function SettingsWorkspace() {
  const { user, hasPermission } = useAdminAuth();
  const canManageSystem = hasPermission("settings.system.manage");
  const canManageNotifications = hasPermission("settings.notifications.manage");

  const tabs: { key: SettingsTabKey; label: string }[] = [
    { key: "system", label: "Sistem, Target CSI & Mailer" },
    ...(canManageNotifications
      ? [
          { key: "recipients" as const, label: "Penerima Notifikasi Email" },
          { key: "logs" as const, label: "Log Pengiriman Email" },
        ]
      : []),
  ];

  const [selectedTab, setSelectedTab] = useState<SettingsTabKey>("system");
  const activeTab = tabs.some((t) => t.key === selectedTab) ? selectedTab : "system";

  return (
    <div className="space-y-5">
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:flex-row lg:items-center lg:p-6">
        <div>
          <p className="text-xs font-bold tracking-wider text-[var(--c-lrs-blue)] uppercase">
            MOD-07 · Pengaturan Sistem &amp; Notifikasi Email ({COMPANY_NAME})
          </p>
          <h1 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            Pengaturan Sistem, Target CSI &amp; Konfigurasi Email
          </h1>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500 sm:text-sm">
            Kelola target mutu CSI korporat, SLA 48 jam, driver email aktif, penerima notifikasi,
            uji kirim, serta riwayat pengiriman email.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Navigasi Pengaturan & Notifikasi"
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
                onClick={() => setSelectedTab(tab.key)}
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
      </section>

      {activeTab === "system" && (
        <SystemSettingsTab
          canManageSystem={canManageSystem}
          canManageNotifications={canManageNotifications}
          defaultTestEmail={user?.email}
        />
      )}
      {activeTab === "recipients" && canManageNotifications && <RecipientsTab />}
      {activeTab === "logs" && canManageNotifications && <EmailLogsTab />}
    </div>
  );
}
