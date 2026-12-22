# KAWAN LRS — Customer Satisfaction Survey & Complaint Management System

Sistem **Survei Kepuasan Pelanggan (`FRM-QOP-06-02`)** dan **Manajemen Keluhan Pelanggan (SLA 48 Jam & RCA/CAPA)** berbasis arsitektur **Modular Monolith** untuk **PT Len Railway Systems**.

---

## 1. Arsitektur Modular Monolith

Proyek ini disusun sebagai monorepo `npm workspaces` dengan 3 paket utama:

- **`shared/` (`@kawan-lrs/shared`)**: Pure TypeScript + Zod — katalog 21 indikator `FRM-QOP-06-02` (Kategori A/B/C), matriks 5 peran × 31 permission key, Audit Hard-Lock (`survey.delete`), serta seluruh kontrak skema API.
- **`backend/` (`@kawan-lrs/backend`)**: Node.js + Express 5 + Prisma ORM (**MySQL 8.4**, `utf8mb4_unicode_ci`, 19 tabel relasional 3NF, zona waktu baku `Asia/Jakarta` / WIB +07:00).
  - **5 Layanan Inti (`src/core/`)**:
    - `CORE-01` (`auth-security`): Hashing `scrypt`, JWT HttpOnly Cookies + rotasi refresh token (`familyId` reuse detection), RBAC evaluator + override per user + Anti-Lockout + Audit Hard-Lock, IP rate limiter, Turnstile/honeypot/min-fill-time/Idempotency-Key, dan `writeAuditLog`.
    - `CORE-02` (`csi-engine`): Mesin kalkulasi CSI 100% paritas prototipe (distribusi 1–5, `I`, `S`, `GAP`, `I×S`, CSI Kategori A/B/C, CSI Proyek, CSI Total %, predikat mutu) + cache Redis & invalidasi otomatis.
    - `CORE-03` (`excel-report`): Anti Formula Injection (`sanitizeSpreadsheetCell`), generator template `.xlsx`, exporter `.xlsx`/`.csv`/pure-TS `%PDF-1.4`, Smart Importer multi-sheet historis, preview token store Redis, dan Commit/Rollback 1-Klik terisolasi.
    - `CORE-04` (`storage`): Validasi server-side MIME + magic bytes (HANYA JPG/PNG/PDF, maks. 3 × 5 MB), Sharp strip EXIF/GPS & resize, adapter S3/RustFS + Pre-signed URL (`Content-Disposition: attachment`).
    - `CORE-05` (`notifications`): Multi-driver mailer (`log`, `smtp`, `resend`, `mailtarget`), BullMQ Worker + auto-retry exponential backoff, serta Cron SLA 48 jam (`upsertJobScheduler` idempoten).
  - **8 Modul Bisnis (`src/modules/`)**: `MOD-01` (`public-portal`), `MOD-02` (`analytics`), `MOD-03` (`surveys`), `MOD-04` (`complaints`), `MOD-05` (`qr-links`), `MOD-06` (`master-data`), `MOD-07` (`settings`), `MOD-08` (`rbac-audit`).
- **`frontend/` (`@kawan-lrs/frontend`)**: Next.js 16 App Router + Tailwind CSS v4 dengan pemisahan rute `(public)` Zero-Login ringan (`0 KB` pustaka berat Excel/PDF/QR) dan `/admin/(protected)` berbasis RBAC & Focus Mode.

### 19 Tabel Relasional MySQL 8 (3NF)
`roles`, `permissions`, `role_permissions`, `users`, `user_permission_overrides`, `refresh_tokens`, `projects`, `personnel`, `qr_links`, `qr_scan_logs`, `survey_responses`, `survey_answers`, `complaints`, `complaint_attachments`, `import_batches`, `notification_recipients`, `system_settings`, `email_logs`, dan `audit_logs` (immutable / append-only).

---

## 2. Panduan Setup Lokal (Development)

### Prasyarat
- Node.js `>= 20` (disarankan Node 22 LTS) & `npm >= 10`
- Docker Desktop / Docker Engine (untuk MySQL 8.4, Redis 7, dan RustFS S3 lokal)

### Langkah Cepat
```bash
# 1. Pasang seluruh dependensi workspace
npm install

# 2. Salin konfigurasi environment
cp .env.example .env

# 3. Nyalakan layanan infrastruktur lokal (MySQL :3307, Redis :6379, RustFS :9000/:9001)
npm run infra:up

# 4. Generate Prisma Client, jalankan migrasi MySQL, dan seed awal (100% idempoten)
npm run db:generate
npm run db:migrate
npm run db:seed

# 5. (Opsional) Migrasi data JSON prototipe Fase 1 secara idempoten (gunakan dry-run dulu)
npm run db:migrate-legacy:dry-run
# npm run db:migrate-legacy

# 6. Jalankan backend (:4000) & frontend (:3000) secara paralel
npm run dev
```

- **Portal Publik (Zero-Login)**: `http://localhost:3000` (`/`, `/survei`, `/keluhan`, `/q/[code]`)
- **Portal Internal Admin**: `http://localhost:3000/admin/login`
- **Health & Readiness API**: `GET http://localhost:4000/api/health` dan `GET http://localhost:4000/api/health/ready`
- **Kredensial Seed Awal (Development)**: `superadmin@lrs.co.id` / `KawanLrs!2026` *(wajib segera diganti di staging/produksi)*.

---

## 3. Perintah Verifikasi & Pengujian

```bash
# Build seluruh workspace (shared + backend + frontend standalone)
npm run build

# Pemeriksaan TypeScript & ESLint lintas workspace
npm run typecheck
npm run lint

# Jalankan seluruh unit, integration & E2E UAT 5 Peran x 8 Modul tests
npm test
```

### Docker Compose Full-Stack (Profil `app`)
```bash
# Validasi sintaks compose full-stack
docker compose --profile app config --quiet

# Build & jalankan seluruh stack (MySQL, Redis, RustFS, Backend, Frontend)
docker compose --profile app up -d --build
```

---

## 4. Runbook & Checklist Go-Live Produksi (PT Len Railway Systems)

Sebelum deployment ke lingkungan produksi, pastikan seluruh butir berikut telah dipenuhi:

1. **Rotasi Kredensial & Rahasia Kriptografi**:
   - Ganti kata sandi akun `SUPER_ADMIN` bawaan segera setelah login pertama, atau set `SEED_SUPER_ADMIN_PASSWORD` acak kuat sebelum bootstrap awal.
   - Bangkitkan rahasia acak minimal 64 karakter untuk `JWT_ACCESS_SECRET` dan `JWT_REFRESH_SECRET` (berbeda satu sama lain).
   - Ganti seluruh kredensial default MySQL (`MYSQL_ROOT_PASSWORD`, `MYSQL_PASSWORD`) dan Object Storage (`S3_ACCESS_KEY`, `S3_SECRET_KEY`).
2. **Keamanan Jaringan, TLS & Cookie**:
   - Jalankan di belakang reverse proxy HTTPS/TLS (Nginx / Cloudflare / Ingress) dengan `NODE_ENV=production`, `COOKIE_SECURE=true`, dan `TRUST_PROXY=1`.
   - Set `CORS_ORIGIN` dan `PUBLIC_APP_URL` tepat ke domain resmi produksi PT Len Railway Systems (mis. `https://kawan.lrs.co.id`), serta `INTERNAL_API_URL=http://backend:4000` di container frontend.
3. **Proteksi Anti-Bot Portal Publik**:
   - Isi `TURNSTILE_SITE_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, dan `TURNSTILE_SECRET_KEY` dengan kunci Cloudflare Turnstile produksi agar verifikasi anti-bot aktif penuh (mode `production` menolak bypass otomatis).
4. **Konfigurasi Email Korporat & Deliverability**:
   - Pilih driver produksi (`MAIL_DRIVER=resend`, `mailtarget`, atau `smtp`) dan atur `MAIL_FROM_ADDRESS` sesuai domain resmi terverifikasi (`@lrs.co.id`).
   - Pastikan DNS domain telah memiliki record **SPF**, **DKIM**, dan **DMARC** yang valid, lalu verifikasi melalui tombol **Uji Kirim Email (`TEST_EMAIL`)** di `/admin/settings`.
   - Pastikan `ENABLE_BACKGROUND_WORKERS=true` dan `SLA_CRON_EXPRESSION="*/15 * * * *"` aktif agar worker BullMQ & eskalasi SLA 48 jam berjalan otomatis.
5. **Backup, Pemulihan & Monitoring**:
   - Jadwalkan backup harian terenkripsi untuk database MySQL (`mysqldump --single-transaction`) dan replikasi/snapshot bucket S3/RustFS (`kawan-lrs-complaints`).
   - Arahkan probe liveness orchestrator ke `GET /api/health` dan probe readiness ke `GET /api/health/ready` (memverifikasi MySQL + Redis).
6. **Kepatuhan Mutu ISO 9001, SMAP ISO 37001 & UU PDP**:
   - Pertahankan **Audit Hard-Lock** (tidak menghapus data responden survei) dan tinjau **Audit Trail Global** (`/admin/rbac`) secara berkala.
   - Pastikan tautan kebijakan SMAP ISO 37001 (`system.smap_url`) aktif dan lakukan peninjauan retensi data pribadi responden/pelapor sesuai kebijakan privasi UU PDP internal PT Len Railway Systems.
