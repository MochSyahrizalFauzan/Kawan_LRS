---
trigger: glob
globs:
  - "backend/**/*.ts"
  - "backend/prisma/**"
description: Aturan arsitektur Modular Monolith (CSR), keamanan endpoint publik, CORE-01..05, dan integritas audit untuk backend KAWAN LRS.
---

# Rules — Backend Modular Monolith (`backend/`)

1. **Pemisahan Ketat Controller–Service–Repository (CSR)**:
   - `routes`: Mendefinisikan endpoint dan memasang middleware (`auth`, `requirePermission`, `rateLimit`, `turnstile`, `idempotency`).
   - `controller`: Memvalidasi `req.body` / `req.query` / `req.params` menggunakan skema Zod dari `@kawan-lrs/shared` dan mengembalikan respons HTTP. **DILARANG mengimpor `prisma` atau `repository` di dalam `controller`.**
   - `service`: Menjalankan seluruh logika bisnis, validasi RBAC/Anti-Lockout, perhitungan domain WIB (`Asia/Jakarta`), dan pencatatan Audit Trail.
   - `repository`: Menjalankan query/mutasi Prisma murni dan transaksi database (`prisma.$transaction`).
   - **Isolasi Modul**: DILARANG mengimpor `*.repository.ts` milik modul lain. Komunikasi lintas modul hanya lewat `*.service.ts` atau `backend/src/core/*`.
2. **Keamanan Endpoint Publik (`CORE-01`)**:
   - Seluruh endpoint submit publik (`/api/public/surveys`, `/api/public/complaints`) wajib menerapkan: rate limiting per IP, verifikasi **Cloudflare Turnstile**, pengecekan **honeypot field**, validasi **waktu minimum pengisian**, serta deduplikasi header **`Idempotency-Key`**.
3. **Upload Lampiran Keluhan Aman (`CORE-04`)**:
   - Validasi ketat **MIME type + magic bytes** di server (HANYA `image/jpeg`, `image/png`, `application/pdf`; tolak SVG/HTML/skrip/eksekutabel).
   - Batas maksimal **5 MB per file** dan maksimal **3 file per pengiriman**.
   - Proses file gambar dengan **Sharp** (strip metadata EXIF & kompresi).
   - Simpan dengan nama **UUID acak** ke bucket MinIO/S3 terisolasi (non-executable).
   - Unduhan file hanya melalui **Pre-signed URL** yang memaksa header `Content-Disposition: attachment`.
4. **Export Excel/CSV Anti Formula Injection (`CORE-03`)**:
   - Sebelum menulis nilai sel string ke Excel/CSV, wajib sanitasi/escape nilai yang diawali karakter `=`, `+`, `-`, `@`, `\t`, atau `\r` (misal dengan awalan apostrof `'` aman untuk spreadsheet).
5. **CSI Engine & Cache Redis (`CORE-02`)**:
   - Setiap mutasi data survei (submit publik, edit metadata, import batch, atau rollback batch survei) WAJIB memicu invalidasi cache CSI di Redis secara otomatis.
6. **Notifikasi Asinkron (`CORE-05`)**:
   - Pengiriman email notifikasi wajib berjalan asinkron via **BullMQ + Redis** dengan *auto-retry* dan pencatatan log pengiriman.
   - Kegagalan SMTP/Resend/Mailtarget **TIDAK BOLEH** menggagalkan transaksi penyimpanan survei/keluhan utama.
7. **Audit Hard-Lock & Anti-Lockout**:
   - Data responden survei tidak boleh dihapus permanen (kecuali rollback batch import terisolasi yang dicatat di Audit Trail).
   - Setiap operasi mutasi akun/role RBAC wajib memverifikasi keberadaan minimal 1 akun Super Admin aktif tersisa.
8. **Standar Database MySQL 8 (`utf8mb4_unicode_ci`) & Prisma ORM**:
   - Database utama menggunakan **MySQL 8 (`utf8mb4_unicode_ci`, zona waktu `+07:00` WIB)** dengan **19 tabel relasional (3NF)**.
   - **DILARANG** memakai tipe/atribut khusus PostgreSQL (tipe array `String[]` / `Int[]`, `@db.Uuid`, `@db.Timestamptz`, `citext`).
   - **WAJIB** menggunakan `@db.Char(36)` untuk seluruh kolom UUID (PK/FK).
   - **WAJIB** menggunakan `@db.Text` untuk kolom narasi panjang (alasan skor `< 4`, catatan umum, uraian keluhan, RCA, tindakan koreksi, CAPA, error log, user-agent).
   - **WAJIB** menggunakan `@db.VarChar(...)` terukur (`<= 191` untuk kolom unique/index agar aman terhadap batas prefix index InnoDB `utf8mb4` 3072 byte).
