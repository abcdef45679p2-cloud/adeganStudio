# AdeganStudio — architecture

## Stack dan alur

Node.js 22 + Express 4 + vanilla JavaScript, tanpa build step. `server.js` melayani `public/` dan API JSON. Container memakai `Dockerfile` Node slim, honor `PORT` (default 3000), health publik `GET /api/health`. Database MySQL-compatible via `mysql2/promise` dengan pool kecil (connectionLimit 5, maxIdle 2, idleTimeout 240000) mengikuti kontrak Webdev.

```
public/ (index.html, app.js, style.css)  ──fetch──>  /api/*  ──> server/*.js
                                                    ├─ db.js     : katalog, prompt, settings, users, generations
                                                    ├─ auth.js   : Manus OAuth + JWT HS256 session
                                                    ├─ ai.js     : OpenAI-compatible chat completions
                                                    └─ prompt-builder.js : instruksi & validasi skema naskah
Object storage /manus-storage/public/<key>  : 90 thumbnail, 3 lampiran, 4 arsip kit
```

Data awal ada di `server/seed/*.json` (tanpa biner). `server/seed.js` menjalankan DDL idempoten dan seed berversi `contribut-2026-12-26-v1`; seed tidak menimpa setelah ditandai selesai. Satu tabel JSON `catalog_items` dan `prompts` menyimpan objek asli lengkap plus kolom indeks (type, category, search text), sehingga isi katalog tetap sama dengan ZIP pengguna.

### Tabel

| Tabel | Kolom penting |
| --- | --- |
| `catalog_items` | id (PK varchar), data JSON, type, category, title, likes, updated_at |
| `prompts` | id (PK varchar), data JSON, title, updated_at |
| `app_settings` | k (PK), v JSON (AI base URL, model, temperature, maxTokens; seed version) |
| `users` | id PK AI, openId unique, name, email, role varchar (admin/user), createdAt, updatedAt |
| `generations` | id PK AI, title, topic, status, model, result MEDIUMTEXT, ipHash, createdAt |

### API

`GET /api/catalog`, `GET /api/catalog/:id`, `GET /api/prompts`, `GET /api/prompts/:id` membaca DB. `GET /api/ai/status` hanya mengembalikan `{configured, providerReady, model}`. `POST /api/script/topics` memakai prompt pilihan, konteks dan referensi untuk menghasilkan/menormalisasi tepat 10 rekomendasi unik (satu retry perbaikan format), diberi rate limit per IP. `POST /api/script/generate` menerima topik pilihan, konteks, referensi dan prompt sumber; menghasilkan naskah dengan adegan lengkap melalui AI, membatasi generasi sukses (8/jam), lalu memvalidasi JSON. Frontend membuat bundel ZIP tanpa dependency server-side: menggabungkan berkas Markdown naskah, setiap adegan dan prompt, template sumber, brief, README serta ZIP skill gratis yang diambil dari storage publik same-origin; bundel dibatalkan jika salah satu skill gagal. Isi generasi tidak menyimpan IP mentah. `GET /api/auth/me`, `GET /api/auth/login`, `GET /api/oauth/callback`, `POST /api/auth/logout` memakai OAuth Manus. Admin: `GET/PUT /api/admin/ai`, `POST /api/admin/ai/test`, `GET /api/admin/stats`, dilindungi cek role admin server-side.

### Secret dan autentikasi

`AI_PROVIDER_API_KEY` (secret, target all) dan `ADMIN_EMAIL` (secret). Key tidak pernah disimpan di DB atau browser. Session: cookie `webdev_app_session`, JWT HS256 yang diverifikasi dengan `MANUS_JWT_SECRET`, cek `appId === MANUS_PROJECT_ID`, SameSite=None; Secure (Lax tanpa Secure hanya untuk localhost HTTP). Login memakai nonce cookie single-use; callback hanya redirect ke path aplikasi. Pengguna baru hasil gateway disinkronkan dengan `GetUserInfoWithJwt`.

### Penyedia AI

Base URL OpenAI-compatible (default `https://generativelanguage.googleapis.com/v1beta/openai`, model `gemini-3.5-flash`, sesuai API key Gemini milik pemilik), dibatasi HTTPS, tanpa kredensial di URL, host tidak boleh localhost/IP privat, redirect ditolak, timeout 90 detik, respons dibatasi 1 MiB. Request `POST {base}/chat/completions` dengan `response_format: json_object`, maksimal 3000 token default. HTTP 503 di-retry satu kali dengan jeda pendek; jika konten/struktur bukan JSON valid, server meminta perbaikan format satu kali. 429 tidak di-retry. Log hanya status/kode, tanpa isi key atau respons mentah.

## Desain — Ruang Potong Elektrik

- **Design Movement:** Ruang editing film digital, mengambil referensi workstation NLE dan papan contact sheet, bukan landing page SaaS generik.
- **Core Principles:** Katalog sebagai ruang kerja; setiap kartu punya slot dan metadata; aksen neon hanya menandai aksi; informasi padat tetapi mudah dipindai.
- **Color Philosophy:** `#111318` sebagai ruang gelap studio, `#B7FF3C` sebagai lampu rekaman yang menandai aksi, permukaan `#181B22`, garis `#2A2F3A`, teks `#E8ECF1` dan `#9AA3B2`.
- **Layout Paradigm:** Rail kiri seperti browser materi; kanvas utama modular; detail memakai dua kolom: media besar dan panel metadata/aksi. Mobile menjadi kolom tunggal.
- **Signature Elements:** Monogram slot `AS` bergaya klip film; garis timeline bertitik; label jenis materi monospace dengan kode warna.
- **Interaction Philosophy:** Hover menampilkan garis aksen; klik langsung ke detail; aksi utama berwarna neon, sekunder garis.
- **Animation:** Transisi 160–240 ms, translate 4px, tidak berlebihan; menghormati prefers-reduced-motion.
- **Typography System:** Space Grotesk 600/700 untuk heading, 400/500 untuk isi; monospace sistem untuk kode/angka; skala judul 44–64 px di desktop, 32 px di mobile.
- **Brand Essence:** Studio naskah dan prompt untuk kreator short-form yang ingin cepat dari ide ke produksi; tajam, praktis, elektrik.
- **Brand Voice:** Ringkas dan berorientasi aksi. Contoh: "Masukkan topik. Keluar naskah siap kamera." dan "Prompt gratis, tanpa gerbang."
- **Wordmark & Logo:** `Adegan` tebal + `Studio` bergaris, dengan monogram AS sebagai klip film neon.
- **Signature Brand Color:** Electric lime `#B7FF3C`.
