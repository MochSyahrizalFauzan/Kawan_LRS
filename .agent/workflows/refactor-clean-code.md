---
description: SOP refactoring Clean Code Modularity — scan file > 300 baris, rencana pemecahan SRP, eksekusi bertahap dengan barrel/facade export, dan verifikasi penuh.
---

# Workflow `/refactor-clean-code`

Gunakan SOP ini saat memecah file berukuran besar (`LEGACY_OVERSIZED_FILES` atau file > 300 baris efektif) di codebase **KAWAN LRS** tanpa mengubah perilaku bisnis (*Zero Behavior Change*) maupun merusak impor eksternal (*Zero Breaking Import*).

## Langkah 1 — Audit & Scan File Oversized
1. Periksa daftar `LEGACY_OVERSIZED_FILES` pada:
   - `shared/eslint.config.mjs`
   - `backend/eslint.config.mjs`
   - `frontend/eslint.config.mjs`
2. Hitung baris efektif (`skipBlankLines`, `skipComments`) serta temuan `max-depth` / `complexity` pada target yang akan di-refactor.
3. Identifikasi seluruh konsumen/impor publik dari file target (`Select-String` / `grep` ke seluruh workspace) agar tidak ada simbol publik yang terputus.

## Langkah 2 — Perencanaan Pemecahan SRP
Sebelum menyentuh kode, susun peta pemecahan di `implementation_plan.md` yang memastikan:
1. Setiap sub-file memiliki **Single Responsibility** yang jelas dan target ukuran **≤ 250–300 baris efektif**.
2. Setiap fungsi backend/utility **≤ 70 baris efektif**, komponen React **≤ 130 baris efektif**, nesting **≤ 3 level**, dan parameter fungsi **≤ 4** (gunakan typed object parameter bila lebih).
3. Struktur pemecahan mengikuti pola standar KAWAN LRS:
   - **Backend**: sub-folder/sub-service kohesif (`types.ts`, helper murni, sub-service per sub-domain) + facade tipis `<module>.service.ts` atau barrel `index.ts`.
   - **Frontend**: custom hook `useXxx.ts` + sub-komponen dialog/tabel/kartu/form.
4. **Zero Circular Dependency** (graf impor satu arah: `types` → helper murni → sub-service → facade/barrel) dan **tidak ada impor `repository` lintas modul**.

## Langkah 3 — Refactor Bertahap dengan Barrel / Facade Export
1. Ekstrak tipe & konstanta murni terlebih dahulu (`types.ts` / helper murni).
2. Ekstrak tiap sub-domain ke file kohesif dengan menjaga *early return* / *guard clauses* agar `max-depth <= 3`.
3. Jadikan file asal sebagai facade tipis atau barrel re-export (`export * from ...`) yang mempertahankan 100% tanda tangan fungsi/class/type publik.
4. Pastikan **Zero Behavior Change**: dilarang mengubah kontrak API, skema Zod, skema Prisma, status HTTP, kode error, atau asersi test bisnis.

## Langkah 4 — Ratchet ESLint
1. Hapus path file yang telah di-refactor dari `LEGACY_OVERSIZED_FILES` (dan `LEGACY_DEEP_NESTING_FILES` bila ada) di `eslint.config.mjs` terkait.
2. Pastikan seluruh file hasil pecahan tidak memiliki pengecualian `eslint-disable` untuk `max-lines` maupun `max-depth`.

## Langkah 5 — Verifikasi Wajib (Semua Harus Hijau)
Jalankan seluruh perintah verifikasi dari root `survey-lrs/`:
```bash
npm run build
npm run typecheck
npm run lint
npm test
```
- `npm run lint`: **0 error** (termasuk `max-lines` dan `max-depth` pada seluruh file baru/hasil refactor).
- `npm test`: **100% lulus, 0 gagal, 0 skipped**.
- Laporkan perbandingan jumlah baris sebelum vs sesudah refactor dan sisa `LEGACY_OVERSIZED_FILES` untuk batch berikutnya.
