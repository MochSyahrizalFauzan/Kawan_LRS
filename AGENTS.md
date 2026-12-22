# KAWAN LRS — Agent Engineering Guide

**KAWAN LRS** adalah Sistem Survei Kepuasan Pelanggan (`FRM-QOP-06-02`) & Manajemen Keluhan terpadu milik **PT Len Railway Systems** (Unit Sistem Manajemen / Dep. GRCMS & Departemen Sistem Informasi / Dep. SI).

## Tech Stack & Workspace (`npm workspaces`)
- **Package Manager**: WAJIB **`npm`** (dilarang `pnpm`, `yarn`, atau `bun`).
- **Workspaces**:
  - `shared/` (`@kawan-lrs/shared`): Pure TypeScript + Zod contracts, constants, schemas (tanpa Node built-ins / Prisma).
  - `backend/` (`@kawan-lrs/backend`): Node.js + ExpressJS (TypeScript) + Prisma ORM v6 (**MySQL 8 — `utf8mb4_unicode_ci`**, 19 tabel relasional 3NF) + Redis/BullMQ + MinIO/S3.
    - **Aturan Prisma MySQL**: Dilarang memakai fitur khusus PostgreSQL (`String[]`, `Int[]`, `@db.Uuid`, `@db.Timestamptz`); wajib `@db.Char(36)` untuk UUID, `@db.Text` untuk narasi panjang (alasan skor `< 4`, uraian keluhan, RCA, koreksi, CAPA), dan `@db.VarChar(...)` terukur (`<= 191`) untuk kolom unique/ber-index.
  - `frontend/` (`@kawan-lrs/frontend`): Next.js (App Router) + React + Tailwind CSS v4 + TypeScript.
- **Referensi READ-ONLY**:
  - `legacy-laravel/prototype_survey_LRS/` — DILARANG diubah/dihapus; hanya untuk acuan paritas fitur/data.
  - `../docx/SDLC.docx` — acuan spesifikasi kebutuhan fungsional, non-fungsional, dan matriks RBAC.
- **Skill Terpasang**: JANGAN menginstal skill eksternal (`npx skills`, `npx impeccable`, `prisma skills sync`) dan JANGAN menghapus/menimpa skill yang sudah ada di `.agents/skills/`.

## Arsitektur Modular Monolith (Aturan Keras)
Setiap modul di `backend/src/modules/<module-name>/` WAJIB memisahkan 5 lapisan berikut:
1. `<module>.routes.ts` — Definisi route HTTP, middleware auth/permission/rate-limit.
2. `<module>.controller.ts` — Parsing & validasi input (Zod dari `@kawan-lrs/shared`), pemetaan HTTP status/response. **DILARANG mengimpor `prisma` atau `repository` secara langsung.**
3. `<module>.service.ts` — Logika bisnis, aturan domain, pengecekan RBAC, pencatatan Audit Trail, orkestrasi `core/` & `service` modul lain.
4. `<module>.repository.ts` — Akses database murni via Prisma Client & transaksi database.
5. `<module>.test.ts` — Unit/integration test menggunakan Node test runner (`tsx --test`).

**Batas Komunikasi Lintas Modul**:
- Modul **DILARANG** mengimpor `repository` milik modul lain secara langsung.
- Komunikasi lintas modul HANYA diperbolehkan melalui `<other-module>.service.ts` atau layanan inti di `backend/src/core/`.

## Layanan Inti (`backend/src/core/`)
- **CORE-01 (`auth-security`)**: Autentikasi JWT/cookie sesi, RBAC dynamic permission guard, anti-lockout, rate limiting per IP, Cloudflare Turnstile, honeypot, minimum fill time, dan `Idempotency-Key`.
- **CORE-02 (`csi-engine`)**: Perhitungan Distribusi 1–5, Indeks Kepentingan (I), Indeks Kepuasan (S), GAP (S − I), I×S, CSI per kategori (%), CSI per proyek (%), CSI Total (%), predikat mutu, serta caching & invalidasi Redis otomatis.
- **CORE-03 (`excel-report`)**: Parser/validator import Excel historis multi-sheet PT LRS, generator template `.xlsx`, serta exporter Excel/PDF/CSV dengan sanitasi anti Formula Injection.
- **CORE-04 (`storage`)**: Validasi MIME + magic bytes (JPG, PNG, PDF), kompresi & strip EXIF via Sharp, penyimpanan UUID terisolasi di MinIO/S3, serta Pre-signed URL dengan `Content-Disposition: attachment`.
- **CORE-05 (`notifications`)**: Antrean email asinkron BullMQ + Redis dengan auto-retry, multi-driver (Resend / Mailtarget / SMTP / Log), serta pencatatan log pengiriman.

## Daftar Modul Bisnis (`backend/src/modules/` & `frontend/src/modules/`)
- **MOD-01 (`public-portal`)**: Gateway klien (`/`), Survei Zero-Login (`/survei`), Keluhan Satu Arah (`/keluhan`), Resolver QR (`/q/[code]`), toggle `ID | EN`, kartu konfirmasi SMAP ISO 37001.
- **MOD-02 (`analytics`)**: Dashboard eksekutif, Gauge CSI, tren periode bulan–tahun WIB, KPI ringkasan, dan Matriks CSI.
- **MOD-03 (`surveys`)**: Rekap responden survei, sorotan alasan skor `< 4`, edit metadata terbatas, import batch Excel Survei + rollback terisolasi (Audit Hard-Lock: tanpa hapus permanen responden).
- **MOD-04 (`complaints`)**: Manajemen tiket keluhan (Tabel & Kanban SLA 48 jam), penugasan PIC, RCA/CAPA, lampiran aman, import batch Excel Keluhan + rollback terisolasi.
- **MOD-05 (`qr-links`)**: Generator & manajemen QR Code proyek (Opsi 1 kategori terkunci / Opsi 2 kategori terbuka), masa berlaku, revoke, kartu QR PNG, dan log kunjungan/konversi.
- **MOD-06 (`master-data`)**: Master Proyek & Personel Pendamping terhubung ke survei, keluhan, dan QR Code.
- **MOD-07 (`settings`)**: Konfigurasi notifikasi email, target skor CSI, uji kirim email, dan manajemen log pengiriman email.
- **MOD-08 (`rbac-audit`)**: User provisioning, 5 peran bawaan + peran custom, matriks 31 permission key, override izin per user, proteksi Anti-Lockout, dan Audit Trail Global (read-only + export).

## Domain Invariants (WAJIB DIPATUHI)
1. **Zona Waktu WIB (`Asia/Jakarta`)**: Seluruh stempel waktu, filter periode bulan–tahun, perhitungan SLA 48 jam, dan Audit Trail wajib menggunakan `Asia/Jakarta` (UTC+7).
2. **Instrumen FRM-QOP-06-02**:
   - 3 kategori: `A` (Layanan & Dukungan: `A1–A5`), `B` (Pelaksanaan Proyek: `B1–B11`), `C` (Masa Pemeliharaan: `C1–C5`) — total **21 indikator**.
   - Dual-metric skala integer `1–5` untuk **Tingkat Kepentingan (I)** dan **Tingkat Kepuasan (S)**.
   - **Wajib mengisi alasan** apabila skor kepuasan `< 4` (nilai `1`, `2`, atau `3`).
3. **Keluhan Satu Arah & SMAP ISO 37001**:
   - Portal keluhan publik bersifat **satu arah** (tanpa pelacakan status tiket publik).
   - Kartu konfirmasi resmi wajib mencantumkan waktu terima **WIB** dan tautan komitmen SMAP ISO 37001: `https://lrs.co.id/about-us/smap`.
4. **Audit Hard-Lock**:
   - Data responden survei **TIDAK BOLEH dihapus** demi integritas audit ISO 9001/37001 (kecuali rollback batch import terisolasi yang terekam di Audit Trail).
5. **RBAC Dinamis & Anti-Lockout**:
   - 5 peran utama: **Super Admin (Dep. SI)**, **Administrator / SisMan (Dep. GRCMS)**, **PIC Proyek / AM**, **Viewer Manajemen**, dan **Pelanggan (Publik)**.
   - 31 permission key granular lintas 8 modul + dukungan override per akun.
   - **Anti-Lockout**: Sistem wajib memblokir penghapusan, penonaktifan, perubahan peran, atau pencabutan izin RBAC pada **satu-satunya akun Super Admin aktif terakhir**.

## Aturan Anti-Slop Kode & Clean Code Modularity
- **Guardrail Modularitas (`.agent/rules/clean-code-modularity.md` & `/refactor-clean-code`)**:
  - Maksimal **300 baris efektif** (`skipBlankLines`, `skipComments`) per file `.ts`/`.tsx` (ditegakkan via ESLint Ratchet di `eslint.config.mjs`; dilarang menambah entri baru ke `LEGACY_OVERSIZED_FILES`).
  - Maksimal **70 baris efektif** per fungsi backend/utility, **130 baris efektif** per komponen React JSX, **3 level nesting** (`max-depth: 3`), dan **4 parameter** (gunakan typed object parameter).
  - Wajib pecah per sub-domain (backend: folder sub-service/helper + facade/barrel; frontend: custom hook `useXxx.ts` + sub-komponen) dan cantumkan rencana pemecahan file di `implementation_plan.md` sebelum menulis kode baru yang berpotensi > 250 baris.
- **Minimal Diff**: Ubah hanya file yang relevan dengan tugas saat ini; hindari *drive-by refactor* di luar cakupan.
- **Disiplin Dependency**: Dilarang menambah package npm baru tanpa alasan teknis yang jelas dan kompatibel dengan Node/Next/Prisma yang terpasang.
- **Zero-Placeholder Production Leak**: Jangan pernah menyisipkan `any` tanpa alasan, mock hardcoded di jalur produksi, atau `console.log` sisa debugging.
- **Standar Penulisan Nama**: Selalu tulis nama perusahaan secara konsisten sebagai **`PT Len Railway Systems`**.

## Verification Loop (WAJIB Sebelum Selesai)
Setiap perubahan kode wajib melewati seluruh rangkaian berikut dari root workspace:
1. `npm run db:generate` (jika schema Prisma berubah)
2. `npm run build -w shared` (jika `@kawan-lrs/shared` berubah)
3. `npm run typecheck`
4. `npm run lint`
5. `npm test`
6. Gunakan `/browser` untuk memverifikasi alur UI, responsivitas mobile `375px` & desktop `1280px`, serta tidak adanya console/network error pada perubahan antarmuka.
