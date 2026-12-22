import js from "@eslint/js";
import tseslint from "typescript-eslint";

/**
 * Ratchet sementara untuk file eksisting > 300 baris efektif.
 * DILARANG menambah file baru ke daftar ini — kosong (0 file) sejak Batch 2A.
 */
const LEGACY_OVERSIZED_FILES = [];

const MODULARITY_EXEMPT_FILES = [
  "**/*.test.ts",
  "**/*.test.tsx",
  "**/i18n.ts",
];

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.{ts,tsx}"],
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
  {
    files: ["src/**/*.ts"],
    ignores: ["src/**/*.test.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["node:*", "fs", "path", "crypto", "http", "https", "os", "child_process", "@prisma/*"],
              message: "@kawan-lrs/shared must remain 100% pure TypeScript + Zod without Node.js built-ins or Prisma.",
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
