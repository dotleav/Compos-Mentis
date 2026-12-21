# Compos Mentis v2

Rebuild modular dari simulator Clinical Reasoning & OSCE **Compos Mentis** dengan arsitektur TypeScript end-to-end menggunakan satu API AI terpusat dari **Classai Router** (`https://router.classai.id/v1`):

- **`src/shared/`** — Tipe data & konstanta alur OSCE yang dipakai bersama oleh backend dan frontend.
- **`src/server/`** — Express + TypeScript: client Classai Router tunggal, streaming SSE dengan per-chunk idle timeout, cooldown handling, dan route API terpisah per domain.
- **`src/web/`** — React 19 + TypeScript + Vite: UI klinis ergonomis (dark default + light mode) dan komponen langkah OSCE terpisah.

## Konfigurasi Environment

Buat file `.env` dari `.env.example` dan isi variabel berikut:

- `CLASSAI_API_KEY` — API key dari Classai Router (`sk_live_...`) — **wajib** untuk fitur AI (anamnesis, pencocokan pemeriksaan, stabilisasi, evaluasi empati).
- `CLASSAI_MODEL` — Opsional, default: `claude-haiku-4.5`.
- `PORT` — Opsional, default: `3000`.
- `PROVIDER_TIMEOUT_MS` — Opsional, default: `20000`.
- `STREAM_IDLE_TIMEOUT_MS` — Opsional, default: `15000`.

## Menjalankan Secara Lokal

1. Pastikan folder `data/` tersedia di root project (`./data/cases/`, `./data/images/`).
2. Install dependency:
   ```bash
   npm install
   ```
3. Jalankan mode development (Express + Vite HMR):
   ```bash
   npm run dev
   ```
4. Build & jalankan production:
   ```bash
   npm run build
   npm start
   ```
