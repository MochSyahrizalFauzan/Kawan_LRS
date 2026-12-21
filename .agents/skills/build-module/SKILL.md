---
name: build-module
description: >-
  SOP membangun satu modul bisnis KAWAN LRS (MOD-01 s.d. MOD-08) secara vertikal
  dari kontrak shared, skema Prisma, backend CSR + core service, hingga frontend
  dan verifikasi end-to-end. Gunakan saat mengimplementasikan atau memperluas fitur modul.
---

# SOP Membangun Modul Vertikal (`MOD-01` s.d. `MOD-08`)

Ikuti urutan vertikal berikut secara ketat untuk satu modul dalam satu siklus kerja agar perubahan tetap kecil, teruji, dan patuh pada arsitektur Modular Monolith:

## Langkah 1 — Kontrak Bersama (`shared/`)
1. Periksa spesifikasi modul di `../docx/SDLC.docx` dan perilaku referensi di `legacy-laravel/prototype_survey_LRS/` (READ-ONLY).
2. Tambahkan tipe, konstanta, atau skema Zod DTO request/response di `shared/src/schemas/` dan ekspor lewat `shared/src/index.ts`.
3. Pastikan tidak ada impor Node built-in atau Prisma di `shared/`.
4. Jalankan `npm run build -w shared`.

## Langkah 2 — Database & Prisma (`backend/prisma/`)
1. Tambahkan/perbarui model di `backend/prisma/schema.prisma` (pastikan indeks, relasi, dan kolom stempel waktu WIB / `importBatchId` bila relevan).
2. Jalankan `npm run db:generate` dan buat migrasi bila database aktif (`npm run db:migrate`).
3. Perbarui `backend/prisma/seed.ts` secara idempotent bila modul memerlukan data awal.

## Langkah 3 — Backend Core & Modul CSR (`backend/src/`)
1. Implementasikan utilitas lintas-modul di `backend/src/core/*` (`CORE-01`..`CORE-05`) bila diperlukan.
2. Implementasikan 5 lapisan modul di `backend/src/modules/<module>/`:
   - `<module>.repository.ts`: Query/transaksi Prisma murni.
   - `<module>.service.ts`: Logika bisnis, RBAC/Anti-Lockout, WIB, Audit Trail, invalidasi cache CSI Redis / antrean notifikasi BullMQ.
   - `<module>.controller.ts`: Validasi Zod dari `@kawan-lrs/shared` tanpa akses langsung ke Prisma.
   - `<module>.routes.ts`: Mount endpoint & middleware keamanan, lalu daftarkan di `backend/src/app.ts`.
   - `<module>.test.ts`: Unit/integration test menggunakan `tsx --test`.
3. Verifikasi larangan impor `repository` lintas modul.

## Langkah 4 — Frontend Modul & Route (`frontend/src/`)
1. Bangun komponen domain & hook di `frontend/src/modules/<module>/`.
2. Hubungkan ke route di `frontend/src/app/(public)/` atau `frontend/src/app/admin/(protected)/` (pastikan route publik tetap 0 KB overhead Excel/PDF dan route admin memakai guard permission `@kawan-lrs/shared`).
3. Terapkan token korporat PT LRS sesuai `DESIGN.md`, dukungan `ID | EN`, dan `Idempotency-Key` pada form publik.

## Langkah 5 — Verification Loop Wajib
Jalankan seluruh perintah berikut di root workspace (`survey-lrs/`):
```powershell
npm run db:generate
npm run build -w shared
npm run typecheck
npm run lint
npm test
```
Untuk perubahan UI, lanjutkan verifikasi visual & fungsional via `/browser` pada viewport mobile (`375px`) dan desktop (`1280px`) serta pastikan tidak ada error console/network.
