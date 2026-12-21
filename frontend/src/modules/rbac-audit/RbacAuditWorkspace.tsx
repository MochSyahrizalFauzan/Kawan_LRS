"use client";

import { useMemo, useState } from "react";
import { useAdminAuth } from "@/lib/auth-context";
import { AuditTrailTab } from "./AuditTrailTab";
import { RolesMatrixTab } from "./RolesMatrixTab";
import { UsersTab } from "./UsersTab";

type RbacTabId = "users" | "roles" | "audit";

interface TabDef {
  readonly id: RbacTabId;
  readonly label: string;
  readonly visible: boolean;
}

export function RbacAuditWorkspace() {
  const { hasPermission, hasAnyPermission } = useAdminAuth();

  const tabs = useMemo<TabDef[]>(
    () =>
      [
        {
          id: "users" as const,
          label: "Manajemen Akun User",
          visible: hasAnyPermission(["rbac.roles.manage", "rbac.user_override.manage"]),
        },
        {
          id: "roles" as const,
          label: "Peran & Matriks Izin (RBAC)",
          visible: hasAnyPermission(["rbac.roles.manage", "rbac.user_override.manage"]),
        },
        {
          id: "audit" as const,
          label: "Audit Trail Global (Read-Only)",
          visible: hasPermission("audit.view"),
        },
      ].filter((t) => t.visible),
    [hasPermission, hasAnyPermission],
  );

  const [selectedTab, setSelectedTab] = useState<RbacTabId>("users");
  const activeTab = tabs.some((t) => t.id === selectedTab) ? selectedTab : (tabs[0]?.id ?? "users");

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[var(--c-border-subtle)] bg-white p-5 shadow-2xs">
        <p className="text-xs font-bold tracking-wider text-[var(--c-lrs-blue)] uppercase">
          MOD-08 · Tata Kelola Akses &amp; Kepatuhan Audit
        </p>
        <h1 className="mt-1 text-xl font-extrabold text-slate-900">
          RBAC Dinamis &amp; Audit Trail Global
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
          Kelola akun internal, 5 peran bawaan + peran custom, matriks 31 permission key, override izin per user, serta
          tinjau dan ekspor Audit Trail read-only berstempel WIB.
        </p>

        {/* Tablist Aksesibel (Non-color-only active bottom border) */}
        <div
          role="tablist"
          aria-label="Bagian RBAC dan Audit Trail"
          className="mt-4 flex gap-1 overflow-x-auto border-b border-slate-200"
        >
          {tabs.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`rbac-tab-${tab.id}`}
                aria-selected={isSelected}
                onClick={() => setSelectedTab(tab.id)}
                className={[
                  "relative shrink-0 px-4 py-2.5 text-xs font-bold whitespace-nowrap transition-colors sm:text-sm",
                  isSelected
                    ? "text-[var(--c-lrs-blue)] after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-[var(--c-lrs-blue)] after:content-['']"
                    : "text-slate-500 hover:text-slate-800",
                ].join(" ")}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div role="tabpanel" aria-labelledby={`rbac-tab-${activeTab}`}>
        {activeTab === "users" && <UsersTab />}
        {activeTab === "roles" && <RolesMatrixTab />}
        {activeTab === "audit" && <AuditTrailTab />}
      </div>
    </div>
  );
}
