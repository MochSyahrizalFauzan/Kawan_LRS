import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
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
