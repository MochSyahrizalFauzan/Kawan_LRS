import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/**
 * Ratchet sementara untuk file eksisting > 300 baris efektif di frontend.
 * DILARANG menambah file baru ke daftar ini — hapus entri segera setelah file di-refactor.
 */
const LEGACY_OVERSIZED_FILES = [
  "src/app/admin/login/page.tsx",
  "src/components/admin/AdminProtectedShell.tsx",
  "src/components/kawan-ambient-bg.tsx",
  "src/components/smap-confirmation-card.tsx",
  "src/modules/analytics/ExecutiveDashboardWorkspace.tsx",
  "src/modules/complaints/ComplaintDetailDialog.tsx",
  "src/modules/complaints/ComplaintImportTab.tsx",
  "src/modules/complaints/ComplaintsWorkspace.tsx",
  "src/modules/complaints/ManualComplaintDialog.tsx",
  "src/modules/master-data/PersonnelTab.tsx",
  "src/modules/master-data/ProjectsTab.tsx",
  "src/modules/public-portal/ComplaintFormView.tsx",
  "src/modules/public-portal/SurveyFormView.tsx",
  "src/modules/qr-links/QrGeneratorTab.tsx",
  "src/modules/qr-links/QrHistoryTab.tsx",
  "src/modules/rbac-audit/AuditTrailTab.tsx",
  "src/modules/rbac-audit/RolesMatrixTab.tsx",
  "src/modules/rbac-audit/UsersTab.tsx",
  "src/modules/settings/EmailLogsTab.tsx",
  "src/modules/settings/RecipientsTab.tsx",
  "src/modules/settings/SystemSettingsTab.tsx",
  "src/modules/surveys/SurveyImportTab.tsx",
  "src/modules/surveys/SurveyListTab.tsx",
];

const MODULARITY_EXEMPT_FILES = [
  "**/*.test.ts",
  "**/*.test.tsx",
  "**/i18n.ts",
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{ts,tsx}"],
    ignores: MODULARITY_EXEMPT_FILES,
    rules: {
      "max-lines": ["error", { max: 300, skipBlankLines: true, skipComments: true }],
      "max-depth": ["error", 3],
      complexity: ["warn", 15],
    },
  },
  {
    files: LEGACY_OVERSIZED_FILES,
    rules: {
      "max-lines": "off",
    },
  },
  {
    files: ["src/app/(public)/**/*.{ts,tsx}", "src/modules/public-portal/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "xlsx",
              message: "Public routes must maintain 0 KB overhead of heavy Excel/PDF libraries.",
            },
            {
              name: "exceljs",
              message: "Public routes must maintain 0 KB overhead of heavy Excel/PDF libraries.",
            },
            {
              name: "jspdf",
              message: "Public routes must maintain 0 KB overhead of heavy Excel/PDF libraries.",
            },
          ],
        },
      ],
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);

export default eslintConfig;
