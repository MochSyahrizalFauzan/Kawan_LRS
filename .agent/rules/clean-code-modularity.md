---
trigger: always_on
description: Aturan permanen Clean Code Modularity (batas baris efektif, nesting, parameter, SRP per sub-domain, dan perencanaan pemecahan file) untuk seluruh codebase KAWAN LRS.
---

# Rules — Clean Code Modularity & SRP Guardrails

Seluruh kode baru maupun hasil refactor di `shared/`, `backend/`, dan `frontend/` WAJIB mematuhi batas modularitas berikut untuk mencegah *god file* dan menjaga kejelasan batas arsitektur Modular Monolith:

## 1. Batas Ukuran & Kompleksitas Kode
- **Maksimal 300 baris efektif per file `.ts` / `.tsx`** (`skipBlankLines: true`, `skipComments: true`).
  - Ditegakkan otomatis oleh ESLint `max-lines: ["error", { max: 300, skipBlankLines: true, skipComments: true }]`.
  - Pengecualian baku hanya berlaku untuk berkas uji (`*.test.ts`, `*.test.tsx`), seeder (`prisma/seed.ts`), kamus statis (`i18n.ts`), dan daftar transisi `LEGACY_OVERSIZED_FILES` (yang hanya boleh menyusut, dilarang ditambah).
- **Maksimal 70 baris efektif per fungsi backend / utility**.
  - Pecah alur panjang menjadi helper murni teruji atau sub-service berfokus tunggal.
- **Maksimal 130 baris efektif per komponen React JSX**.
  - Pisahkan state/side-effect ke custom hook dan ekstrak bagian UI besar ke sub-komponen.
- **Maksimal 3 level nesting (`max-depth: 3`)**.
  - Wajib gunakan *early return* / *guard clauses* dan ekstraksi helper untuk meratakan blok bercabang dalam.
- **Maksimal 4 parameter per fungsi / method**.
  - Jika membutuhkan lebih dari 4 argumen, bungkus ke dalam satu *typed object parameter* (`params: Readonly<{ ... }>`).
- **Kompleksitas siklomatik terkendali (`complexity: ["warn", 15]`)**.
  - Hindari percabangan `if/else` atau `switch` monolitik; gunakan lookup table, mapper murni, atau strategi terpisah.

## 2. Pemecahan Tanggung Jawab per Sub-Domain (SRP)
- **Backend (`backend/src/`)**:
  - Pecah layanan inti atau modul bisnis yang kompleks ke sub-folder kohesif (misal `services/`, `parser/`, atau file helper per sub-domain seperti `*-sla.ts`, `*-workflow.service.ts`, `*-import-export.service.ts`).
  - Pertahankan file facade tipis (`<module>.service.ts`) atau barrel export (`index.ts`) agar kontrak publik dan impor lintas modul tetap stabil.
  - **Tetap patuhi batas Modular Monolith**: dilarang memunculkan *circular dependency* maupun impor `*.repository.ts` lintas modul.
- **Frontend (`frontend/src/`)**:
  - Pisahkan logika state, fetch, mutasi, dan derivasi data ke custom hook (`useXxx.ts`).
  - Pisahkan tampilan menjadi sub-komponen kohesif (dialog, tabel, kartu, form section, toolbar).

## 3. Perencanaan Sebelum Menulis Kode Baru
- Sebelum membuat fitur baru atau perubahan besar yang berpotensi melebihi **250 baris efektif**, WAJIB mencantumkan **rencana pemecahan file (SRP split plan)** di dalam `implementation_plan.md` terlebih dahulu — mencantumkan nama file, tanggung jawab tunggal tiap file, serta ekspor publiknya.

## 4. Disiplin Ratchet ESLint
- Dilarang menambahkan file baru ke `LEGACY_OVERSIZED_FILES` di `eslint.config.mjs`.
- Setiap kali file lama pada `LEGACY_OVERSIZED_FILES` selesai di-refactor hingga ≤ 300 baris efektif, WAJIB segera menghapus entri file tersebut dari `LEGACY_OVERSIZED_FILES`.
