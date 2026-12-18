# Compos Mentis v2

Rebuild modular dari simulator Clinical Reasoning & OSCE **Compos Mentis** dengan arsitektur TypeScript end-to-end:

- **`src/shared/`** — Tipe data & konstanta alur OSCE yang dipakai bersama oleh backend dan frontend.
- **`src/server/`** — Express + TypeScript: registry provider AI, client fallback dengan scoped circuit breaker, streaming SSE dengan per-chunk idle timeout, enkripsi BYOK per sesi (`scrypt` cached), dan route API terpisah per domain.
- **`src/web/`** — React 19 + TypeScript + Vite: UI klinis ergonomis (dark default + light mode), panel BYOK first-class (tes, simpan, hapus, pilih provider utama, fallback toggle, override model), dan komponen langkah OSCE terpisah.

## Struktur Folder

```text
src/
├── shared/
│   ├── constants.ts      # Label stase & definisi 10+1 langkah OSCE
│   └── types.ts          # Kontrak tipe request/response API & state UI
├── server/
│   ├── config.ts         # Path data, port, timeout
│   ├── index.ts          # Bootstrap Express & static serving
│   ├── lib/
│   │   ├── caseStore.ts      # Loader kasus & evaluasi DD
│   │   ├── contextWindow.ts  # Budgeting token percakapan
│   │   ├── prompts.ts        # Prompt sistem pasien, empati, exam
│   │   ├── sanitize.ts       # Sanitasi input
│   │   ├── secretBox.ts      # Enkripsi AES-GCM dengan cache scrypt
│   │   ├── session.ts        # Cookie sesi
│   │   ├── userKeys.ts       # Penyimpanan BYOK terenkripsi
│   │   └── providers/
│   │       ├── registry.ts   # Metadata & urutan 12 provider AI
│   │       └── client.ts     # Fallback, circuit breaker, streaming, key test
│   └── routes/
│       ├── cases.ts
│       ├── chat.ts
│       ├── emergency.ts
│       ├── exam.ts
│       ├── health.ts
│       └── keys.ts
└── web/
    ├── api/client.ts     # Typed fetch wrapper & SSE streaming client
    ├── styles/
    │   ├── tokens.css    # Design tokens (warna, radius, easing, font)
    │   └── app.css       # Komponen & layout responsif
    ├── components/
    │   ├── Topbar.tsx
    │   ├── LandingView.tsx
    │   ├── SessionView.tsx
    │   ├── SettingsDrawer.tsx
    │   ├── ByokPanel.tsx
    │   ├── DevLogPanel.tsx
    │   └── steps/        # 1 file per langkah OSCE
    ├── App.tsx
    └── main.tsx
```

## Menjalankan Secara Lokal

1. Salin folder `data/` dari repo lama ke root project ini (`./data/cases/`, `./data/images/`).
2. Install dependency:
   ```bash
   npm install
   ```
3. (Opsional) Salin `.env.example` ke `.env` bila ingin menyediakan fallback API key dari server:
   ```bash
   cp .env.example .env
   ```
4. Jalankan mode development (Express + Vite HMR):
   ```bash
   npm run dev
   ```
5. Build & jalankan production:
   ```bash
   npm run build
   npm start
   ```

## Menambah / Mengedit Provider AI

Cukup ubah satu tempat: `src/server/lib/providers/registry.ts` (dan tipe `ProviderId` di `src/shared/types.ts`). Panel BYOK di frontend otomatis menyesuaikan field dan metadata dari server.
