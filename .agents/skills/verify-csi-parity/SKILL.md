---
name: verify-csi-parity
description: >-
  SOP verifikasi paritas perhitungan Indeks CSI (FRM-QOP-06-02), filter periode
  lintas tahun WIB, kompatibilitas import Excel historis PT LRS + rollback batch
  terisolasi, dan pengujian sanitasi anti Formula Injection. Gunakan saat mengubah
  CORE-02 (csi-engine), CORE-03 (excel-report), MOD-02, atau MOD-03.
---

# SOP Verifikasi Paritas CSI, Import Historis & Keamanan Export

Gunakan daftar periksa dan prosedur ini setiap kali mengimplementasikan atau memodifikasi logika perhitungan CSI, parser Excel, rollback batch, atau export laporan.

## 1. Paritas Rumus CSI (`CORE-02`)
Bandingkan hasil `backend/src/core/csi-engine/` dengan referensi `legacy-laravel/prototype_survey_LRS/resources/js/admin/csi-engine.js` (READ-ONLY) menggunakan dataset uji identik:
- **Cakupan Indikator**: 3 kategori (`A`: 5 indikator `A1–A5`, `B`: 11 indikator `B1–B11`, `C`: 5 indikator `C1–C5`), total 21 indikator.
- **Metrik Per Indikator**:
  - Distribusi persentase skor `1`, `2`, `3`, `4`, `5` (jumlah = `100%` bila ada responden).
  - Indeks Kepentingan rata-rata (`I`), Indeks Kepuasan rata-rata (`S`), `GAP = S - I`, dan hasil kali `I × S`.
- **Agregasi**:
  - CSI per kategori (%), CSI per proyek (%), dan CSI Total (%).
  - Predikat mutu CSI:
    - `≥ 81.25%` -> **Sangat Puas**
    - `≥ 62.50%` -> **Puas**
    - `≥ 43.75%` -> **Cukup**
    - `< 43.75%` -> **Kurang**
    - Tanpa data -> **Belum Ada Data**
- **Invalidasi Cache**: Pastikan submit survei baru, edit metadata, import batch, dan rollback langsung menginvalidasi cache Redis CSI.

## 2. Filter Periode Lintas Tahun (WIB `Asia/Jakarta`)
Uji kasus batas (*edge cases*) waktu WIB:
- Responden pada `2025-12-31T23:30:00+07:00` (yang di UTC sudah `2025-12-31T16:30:00Z`) dan `2026-01-01T00:15:00+07:00` (yang di UTC masih `2025-12-31T17:15:00Z`) WAJIB masuk ke bulan/tahun berdasarkan zona waktu **WIB (`Asia/Jakarta`)**, bukan UTC.
- Uji filter `Semua Tahun`, rentang bulan dalam satu tahun, dan rentang lintas tahun (misal Nov 2025 – Feb 2026), baik untuk proyek tertentu maupun `GENERAL` (Survei Umum).

## 3. Import Excel Historis & Rollback Terisolasi (`CORE-03`)
- Uji parsing workbook multi-sheet historis PT LRS dan template `.xlsx` bersih untuk Survei dan Keluhan secara terpisah.
- Verifikasi panel pratinjau validasi, daftar *Penyesuaian Otomatis Diterapkan*, dan deduplikasi.
- Uji **Rollback 1-Klik**:
  1. Import 1 batch Survei (`batch_survey_1`) dan 1 batch Keluhan (`batch_complaint_1`).
  2. Rollback `batch_survey_1` -> pastikan **0 record Keluhan** terdampak dan cache CSI terinvalidasi.
  3. Pastikan entri Audit Trail tercatat dengan waktu WIB dan pelaku aksi.

## 4. Uji Anti Formula Injection (Export Excel & CSV)
Masukkan payload uji berbahaya pada kolom teks (nama responden, alasan skor `< 4`, uraian keluhan):
- `=CMD|' /C calc'!A0`
- `+1+1`
- `-2+3`
- `@SUM(1+1)*cmd|' /C calc'!A0`
- `\t=1+1` dan `\r=1+1`

Verifikasi hasil export `.xlsx` dan `.csv`:
- Seluruh nilai diawali karakter pemicu rumus wajib ter-escape aman sehingga tidak pernah dieksekusi sebagai formula di Microsoft Excel / LibreOffice Calc.

## 5. Eksekusi Verifikasi
```powershell
npm run build -w shared
npm run typecheck
npm run lint
npm test
```
