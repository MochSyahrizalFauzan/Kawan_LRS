import js from "@eslint/js";
import tseslint from "typescript-eslint";

/**
 * Ratchet sementara untuk file eksisting > 300 baris efektif.
 * DILARANG menambah file baru ke daftar ini — kosong (0 file) sejak Batch 2B.
 */
const LEGACY_OVERSIZED_FILES = [];

/**
 * Ratchet sementara untuk file eksisting dengan nesting > 3.
 * Kosong (0 file) sejak Batch 2B — seluruh file backend wajib mematuhi max-depth: 3.
 */
const LEGACY_DEEP_NESTING_FILES = [];

const MODULARITY_EXEMPT_FILES = [
  "**/*.test.ts",
  "**/*.test.tsx",
  "prisma/seed.ts",
  "**/i18n.ts",
];

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    ignores: MODULARITY_EXEMPT_FILES,
    rules: {
      "max-lines": ["error", { max: 300, skipBlankLines: true, skipComments: true }],
      "max-depth": ["error", 3],
      complexity: ["warn", 15],
    },
  },
  ...(LEGACY_OVERSIZED_FILES.length > 0
    ? [{ files: LEGACY_OVERSIZED_FILES, rules: { "max-lines": "off" } }]
    : []),
  ...(LEGACY_DEEP_NESTING_FILES.length > 0
    ? [{ files: LEGACY_DEEP_NESTING_FILES, rules: { "max-depth": ["warn", 3] } }]
    : []),
  {
    files: ["src/modules/**/*.controller.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@prisma/*", "**/prisma*", "**/*.repository*"],
              message:
                "Controller layer MUST NOT import Prisma or any Repository directly. Delegate to Service layer.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/modules/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["../*/*.repository*"],
              message:
                "Cross-module Repository import is forbidden in Modular Monolith. Communicate via Service or src/core/.",
            },
          ],
        },
      ],
    },
  },
  {
    ignores: ["dist/**", "node_modules/**"],
  },
);
