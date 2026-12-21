---
trigger: glob
globs:
  - "shared/**/*.ts"
description: Aturan kontrak bersama @kawan-lrs/shared agar tetap 100% pure TypeScript + Zod dan aman dipakai di Next.js Client Components.
---

# Rules — Shared Contracts (`shared/`)

1. **100% Runtime-Agnostic (Pure TypeScript + Zod)**:
   - Paket `@kawan-lrs/shared` hanya boleh bergantung pada TypeScript murni dan `zod`.
   - **DILARANG** mengimpor modul built-in Node.js (`fs`, `path`, `crypto`, `http`, `os`, `child_process`, `node:*`) atau `@prisma/client` / `express` / `next`.
   - Seluruh ekspor harus aman diimpor oleh **Next.js Client Components** (`"use client"`) maupun **Node.js Express backend**.
2. **Single Source of Truth Domain KAWAN LRS**:
   - Seluruh definisi 21 indikator `FRM-QOP-06-02` (`A1–A5`, `B1–B11`, `C1–C5`), 5 peran, 31 permission key, serta skema Zod request/response wajib didefinisikan di sini dan digunakan ulang oleh `backend` dan `frontend`.
3. **Disiplin Build Sebelum Verifikasi**:
   - Setiap perubahan pada `shared/src/**` wajib diverifikasi dengan `npm run build -w shared` sebelum menjalankan `npm run typecheck` dan `npm test`.
