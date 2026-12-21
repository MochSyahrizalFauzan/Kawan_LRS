# KAWAN LRS — Corporate Design System & Anti-Slop UI Guide

Panduan visual resmi aplikasi **KAWAN LRS** milik **PT Len Railway Systems**. Seluruh token warna, tipografi, dan pola visual diturunkan langsung dari identitas prototipe korporat (`legacy-laravel/prototype_survey_LRS/resources/css/`) untuk menjaga konsistensi lintas fase.

## 1. Prinsip Anti-Slop UI Korporat PT LRS
- **Tema Terang Korporat (Light-First, High-Legibility)**: Permukaan utama putih bersih (`#FFFFFF`) di atas kanvas terang (`#F8FAFC`) dengan kontras teks tinggi (`#0F172A`).
- **Identitas Warna Terukur**: Gunakan biru navy korporat PT LRS (`#003B73` & `#2E3192`) sebagai jangkar merek, dan merah aksen PT LRS (`#D94126` / `#E11D48`) secara disiplin hanya untuk aksen penting, indikator skor `< 4`, dan peringatan SLA.
- **DILARANG**:
  - Gradasi neon/ungu/cyan generik ala template AI.
  - Glassmorphism gelap berlebihan atau bayangan neon menyolok yang menurunkan keterbacaan formulir dan tabel analitik.
  - Animasi berat yang mengganggu pengisian survei di perangkat mobile berjaringan lambat.

## 2. Token Warna Aktual PT Len Railway Systems

| Kategori | Token CSS | Nilai Hex | Penggunaan |
| :--- | :--- | :--- | :--- |
| **Brand Navy Utama** | `--c-lrs-blue` | `#003B73` | Header, tab aktif, tombol aksi utama korporat, judul kunci |
| **Brand Navy Hover** | `--c-lrs-blue-dark` | `#002D59` | State hover/active tombol utama & border aksen |
| **Brand Navy Deep** | `--c-lrs-navy-deep` | `#001D3D` | Toast notification & backdrop modal gelap terkendali |
| **Brand Navy Tint** | `--c-lrs-blue-light` | `#EBF4FF` | Highlight lembut, badge kategori, latar info |
| **Royal Indigo LRS** | `--c-lrs-indigo` | `#2E3192` | Garis light-rail, tombol login korporat (`#3337A6` -> `#262980`), fokus input |
| **Aksen Merah LRS** | `--c-lrs-red` | `#D94126` | Ujung aksen light-rail korporat & penekanan identitas LRS |
| **Telemetry Sky** | `--c-lrs-sky` | `#0EA5E9` | Titik tengah aksen light-rail & sinyal telemetri halus |
| **Canvas & Surface** | `--c-surface-canvas` / `--c-surface-card` | `#F8FAFC` / `#FFFFFF` | Latar halaman & kartu konten |
| **Teks & Border** | `--c-text-primary` / `--c-border-subtle` | `#0F172A` / `#E2E8F0` | Teks utama kontras tinggi & garis pemisah presisi |

### Token Dual-Metric Survei (FRM-QOP-06-02)
- **Tingkat Kepentingan (1–5)**: `--c-active-imp: #2563EB` (border `#1D4ED8`).
- **Tingkat Kepuasan Rendah (1–3 — Wajib Alasan)**: `--c-active-sat-low: #F59E0B` (border `#D97706`) dengan blok alasan wajib bergaris perhatian (`#E11D48` saat error validasi).
- **Tingkat Kepuasan Tinggi (4–5)**: `--c-active-sat-high: #059669` (border `#047857`).

### Token Status Tiket Keluhan & SLA 48 Jam
- **Open / SLA Risiko**: Surface `#FEF2F2`, Border `#FECACA`, Badge `#FEE2E2` / Teks `#991B1B`.
- **In Progress**: Surface `#FFFBEB`, Border `#FDE68A`, Badge `#FEF3C7` / Teks `#92400E`.
- **Resolved**: Surface `#ECFDF5`, Border `#A7F3D0`, Badge `#D1FAE5` / Teks `#065F46`.

## 3. Tipografi
- **Font Utama**: `'Plus Jakarta Sans', 'Instrument Sans', system-ui, -apple-system, sans-serif` (dimuat via `next/font/google` dengan `display: 'swap'`).
- **Font Monospace (Kode Indikator, QR Code, Angka Matriks)**: `ui-monospace, SFMono-Regular, Menlo, monospace` dengan `tabular-nums` wajib pada seluruh angka CSI, persentase distribusi, dan hitung mundur SLA.

## 4. Nuansa Visual *Railway Systems* yang Halus
- Gunakan pola blueprint/circuit grid sangat samar (`rgba(148, 163, 184, 0.08)`, ukuran `36px × 36px` dengan mask memudar ke putih) dan aksen garis rel tipis (`kawan-light-rail`: `#2E3192` -> `#0EA5E9` -> `#D94126`) hanya di area gateway, header login, atau pemisah atas kartu penting.
- Seluruh animasi dekoratif WAJIB hanya memakai properti *compositor-friendly* (`transform`, `opacity`, `stroke-dashoffset`) dan WAJIB dimatikan saat `@media (prefers-reduced-motion: reduce)`.

## 5. Prioritas Keterbacaan & Responsivitas
1. **Formulir Publik Zero-Login (`/`, `/survei`, `/keluhan`, `/q/[code]`)**:
   - *Mobile-first* `375px` (area tap tombol skor minimal `44×44px`, satu kolom rapi tanpa scroll horizontal) hingga desktop/kiosk `1280px`.
   - Ringkasan konteks proyek & kategori dari QR Code ditampilkan jelas di bagian atas sebelum pengisian.
2. **Analitik & Matriks CSI (`/admin/dashboard`, `/admin/surveys`)**:
   - Gauge CSI Total (%) dengan predikat mutu jelas (`Sangat Puas ≥ 81.25%`, `Puas ≥ 62.5%`, `Cukup ≥ 43.75%`, `Kurang < 43.75%`).
   - Matriks CSI (`I`, `S`, `GAP`, `I × S`, distribusi `1–5`) menggunakan angka `tabular-nums` dan header tabel yang mudah dipindai.
3. **Papan Kanban SLA (`/admin/complaints`)**:
   - Kolom `Open`, `In Progress`, dan `Resolved` berkontras jelas dengan indikator sisa/lewat SLA 48 jam (WIB) yang mudah dibedakan tanpa hanya mengandalkan warna (sertakan teks/ikon status).

## 6. Standar Lokalisasi (`ID | EN`) & Kartu SMAP ISO 37001
- **Toggle Bahasa `ID | EN`**: Selalu tersedia di posisi konsisten pada header publik, mempertahankan pilihan pengguna tanpa reload halaman, dan menerjemahkan label formulir, validasi, serta kartu konfirmasi secara serentak.
- **Kartu Konfirmasi SMAP ISO 37001**: Terisolasi sebagai komponen reusable (`SmapConfirmationCard`) dengan blok ringkasan waktu terima **WIB**, konteks proyek/kategori, status satu arah (tanpa nomor pelacakan tiket publik untuk keluhan), serta tautan resmi `https://lrs.co.id/about-us/smap`.
