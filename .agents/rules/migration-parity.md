---
trigger: model_decision
description: Aktif saat memigrasikan modul dari prototipe Fase 1, menyusun skema Prisma, membangun parser/exporter Excel historis PT LRS, atau menulis seed database agar paritas domain tetap 100% terjaga.
---

# Rules — Migration Parity & Data Integrity

1. **Acuan Resmi (Read-Only)**:
   - Cocokkan setiap entitas, alur bisnis, dan hak akses dengan dokumen spesifikasi `../docx/SDLC.docx` (atau `docs/SDLC.docx` jika tersedia di root repo) serta perilaku prototipe `legacy-laravel/prototype_survey_LRS/` (perlakukan keduanya **READ-ONLY**).
2. **Kompatibilitas Excel Historis PT LRS**:
   - Parser import (`CORE-03`) wajib tetap kompatibel membaca format workbook Excel multi-sheet historis PT LRS sekaligus template `.xlsx` bersih, termasuk pelaporan transparan atas "Penyesuaian Otomatis Diterapkan" dan deduplikasi sebelum commit batch.
3. **Isolasi Rollback 100% (Survei vs Keluhan)**:
   - Batch import Survei dan batch import Keluhan wajib memiliki identitas batch (`importBatchId`) dan domain tipe terpisah.
   - Rollback 1-klik pada batch Survei DILARANG menyentuh data Keluhan (dan sebaliknya), serta wajib mencatat entri Audit Trail lengkap (pelaku, waktu WIB, jumlah record terdampak) dan menginvalidasi cache CSI Redis.
4. **Idempotency `prisma/seed.ts`**:
   - Seluruh operasi di `backend/prisma/seed.ts` wajib menggunakan `upsert` / pengecekan eksistensi agar aman dijalankan berulang kali (`npm run db:seed`) tanpa menduplikasi peran, permission, master data, atau akun Super Admin.
