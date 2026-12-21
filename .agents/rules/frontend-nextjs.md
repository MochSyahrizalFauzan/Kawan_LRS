---
trigger: glob
globs:
  - "frontend/**/*.ts"
  - "frontend/**/*.tsx"
description: Aturan ketat Next.js App Router, performa 0 KB overhead publik, QR flow, i18n, idempotency, dan RBAC guard untuk frontend KAWAN LRS.
---

# Rules — Frontend Next.js (`frontend/`)

1. **Zero-Overhead Route Publik (`(public)`)**:
   - Route di `frontend/src/app/(public)/**` (`/`, `/survei`, `/keluhan`, `/q/[code]`) WAJIB memiliki **0 KB overhead** pustaka berat Excel/PDF (`xlsx`, `exceljs`, `jspdf`, dll.).
   - Pustaka Excel/PDF HANYA boleh dimuat lewat `dynamic import` di dalam route `/admin/**`.
2. **Alur QR Code & Parameter Proyek**:
   - Pertahankan query parameter konteks QR di seluruh alur navigasi publik (`/` <-> `/survei` <-> `/keluhan`).
   - Jika QR bertipe **kategori terkunci (Opsi 1)**, arahkan langsung ke formulir kategori terkait tanpa memaksa pengguna memilih kategori ulang.
   - Jika QR kedaluwarsa, dicabut (`revoked`), atau tidak ditemukan, blokir akses formulir dan tampilkan panel pemberitahuan resmi dengan tautan alternatif ke `/keluhan`.
3. **Ketahanan Pengisian Publik (Zero-Login)**:
   - Pertahankan persistensi pilihan bahasa `ID | EN` di browser secara konsisten.
   - Terapkan autosave draf sementara di browser hingga pengiriman berhasil (dan bersihkan setelah sukses).
   - Nonaktifkan tombol *Kirim* selama request berlangsung untuk mencegah double-submit.
   - Selalu kirim header `Idempotency-Key` unik pada setiap aksi submit survei maupun keluhan melalui `frontend/src/lib/api-client.ts`.
4. **Isolasi Layout & Route Guard Admin**:
   - `/admin/login` harus terpisah dari layout sidebar admin (`frontend/src/app/admin/(protected)/layout.tsx` membungkus seluruh halaman internal: `dashboard`, `surveys`, `complaints`, `qr-links`, `master-data`, `settings`, `rbac`).
   - Seluruh route di dalam `/admin/(protected)/**` wajib melewati route guard sesi aktif + pengecekan permission key dari `@kawan-lrs/shared` (baik pada navigasi menu maupun aksi tombol).
5. **Kepatuhan Desain & Kontrak**:
   - Gunakan token warna/tipografi dari `DESIGN.md` dan `frontend/src/app/globals.css`.
   - Impor konstanta indikator, permission key, dan skema validasi hanya dari `@kawan-lrs/shared`.
