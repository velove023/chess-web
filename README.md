# ♟ Beat The Engine (BTE)

**AI-powered chess platform** — Play against Stockfish, earn a Performance Score, compete on the weekly leaderboard.

![Node.js](https://img.shields.io/badge/Node.js-18%2B-brightgreen) ![SQLite](https://img.shields.io/badge/Database-SQLite-blue) ![License](https://img.shields.io/badge/License-MIT-yellow)

---

## Daftar Isi

- [Fitur](#fitur)
- [Arsitektur](#arsitektur)
- [Prasyarat](#prasyarat)
- [Instalasi & Setup](#instalasi--setup)
- [Environment Variables](#environment-variables)
- [Menjalankan Aplikasi](#menjalankan-aplikasi)
- [Struktur Proyek](#struktur-proyek)
- [API Reference](#api-reference)
- [Sistem Performance Score](#sistem-performance-score)
- [Anti-Cheat](#anti-cheat)
- [Deploy ke Production](#deploy-ke-production)
- [Troubleshooting](#troubleshooting)

---

## Fitur

- **Performance Score (PS)** — metrik berbobot gabungan akurasi move, hasil game, dan efisiensi waktu
- **Analisis move-by-move** — eval bar, centipawn loss, dan klasifikasi per move
- **Weekly Leaderboard** — reset otomatis setiap Senin; ranking murni berdasarkan PS
- **Daily Quest** — selesaikan 3 game/hari untuk bonus poin
- **Dashboard Pribadi** — riwayat game lengkap, statistik, grafik akurasi
- **Admin CMS** — kelola user, lihat anomali, edit konten halaman, konfigurasi live
- **Anti-Cheat** — deteksi pola tab-switch, move timing inhuman, eval manipulasi
- **Internasionalisasi** — English & Indonesia (i18n.js, mudah ditambah bahasa baru)
- **Real-time** — Socket.io untuk leaderboard live dan chat admin

---

## Arsitektur

```
chess-arena/
├── server/           ← Backend Node.js
│   ├── server.js     ← Orchestrator: routes, socket, scheduler
│   ├── config.js     ← Env vars & live CONFIG (dari DB)
│   ├── db.js         ← SQLite schema, migrations, prepared statements
│   ├── middleware.js  ← Auth JWT, rate limiter, IP detection
│   ├── helpers.js    ← Game logic helpers (quest, validation, leaderboard)
│   ├── mailer.js     ← Email via SMTP (nodemailer + retry)
│   ├── accuracyEngine.js ← Core PS & accuracy calculation
│   └── ratingEngine.js   ← Rating/points change calculation
├── public/           ← Frontend static files
│   ├── index.html    ← Landing page
│   ├── game.html     ← Chess game interface
│   ├── dashboard.html← User dashboard
│   ├── admin.html    ← Admin panel
│   ├── about.html
│   ├── privacy-policy.html
│   ├── terms-of-service.html
│   ├── style.css     ← Shared stylesheet
│   ├── chess-pieces.css ← Chess piece rendering
│   ├── chess-pieces.js  ← Universal piece renderer (BteChess namespace)
│   └── i18n.js       ← Internasionalisasi EN/ID
├── engines/          ← Stockfish WASM binary (taruh di sini)
├── chess-arena.db    ← SQLite database (auto-created)
├── package.json
├── .env              ← Environment variables (JANGAN di-commit!)
└── .env.example      ← Template env vars
```

**Stack:**
- **Backend:** Node.js 18+, Express 4, Socket.io 4, better-sqlite3
- **Auth:** JWT (jsonwebtoken) + bcryptjs
- **DB:** SQLite (WAL mode, foreign keys ON)
- **Chess Engine:** Stockfish via WebAssembly (browser-side)
- **Email:** nodemailer (SMTP, dengan retry)
- **Frontend:** Vanilla HTML/CSS/JS (no framework)

---

## Prasyarat

| Software | Versi Minimum |
|----------|---------------|
| Node.js  | 18.0.0        |
| npm      | 8+            |

> **Catatan:** Stockfish WASM file harus disalin ke folder `engines/` sebelum menjalankan game.

---

## Instalasi & Setup

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/yourname/chess-arena.git
cd chess-arena
npm install
```

### 2. Setup Environment Variables

```bash
# Salin template
cp .env.example .env

# Edit sesuai kebutuhan
nano .env
```

Lihat bagian [Environment Variables](#environment-variables) untuk detail tiap variabel.

### 3. Generate JWT Secret

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Salin outputnya ke `JWT_SECRET` di file `.env`.

### 4. (Opsional) Setup Stockfish

Letakkan file Stockfish WASM di folder `engines/`:
```
engines/
└── stockfish.js       ← atau stockfish.wasm, tergantung versi
```

### 5. Jalankan

```bash
# Development (auto-restart dengan nodemon)
npm run dev

# Production
npm start
```

Server berjalan di `http://localhost:3000` (atau PORT yang dikonfigurasi).

**Akun default yang di-seed otomatis:**
| Username | Password   | Role  |
|----------|-----------|-------|
| admin    | admin123   | admin |
| demo     | demo123    | user  |

> ⚠️ **GANTI PASSWORD INI** sebelum deploy ke production!

---

## Environment Variables

Salin `.env.example` ke `.env` dan isi nilainya.

| Variabel            | Wajib (Prod) | Default             | Keterangan |
|---------------------|:------------:|---------------------|------------|
| `NODE_ENV`          | ✅            | `development`       | Set `production` untuk prod |
| `PORT`              | ❌            | `3000`              | Port server |
| `JWT_SECRET`        | ✅            | *(crash jika kosong di prod)* | Random string panjang, generate dengan crypto |
| `ALLOWED_ORIGINS`   | ✅            | `http://localhost:3000` | CORS origins, pisahkan dengan koma untuk multiple |
| `SITE_URL`          | ✅            | `http://localhost:PORT` | Base URL untuk link email reset password |
| `ADMIN_PASSWORD`    | ✅            | `admin123`          | Password akun admin default |
| `ADMIN_EMAIL`       | ❌            | `admin@beattheengine.com` | Email akun admin |
| `DEMO_PASSWORD`     | ✅            | `demo123`           | Password akun demo |
| `DEMO_EMAIL`        | ❌            | `demo@beattheengine.com` | Email akun demo |
| `DB_PATH`           | ❌            | `chess-arena.db`    | Path custom untuk file SQLite |
| `SMTP_HOST`         | ❌            | *(kosong = console)* | SMTP server untuk email |
| `SMTP_PORT`         | ❌            | `587`               | Port SMTP |
| `SMTP_SECURE`       | ❌            | `false`             | `true` untuk SSL/TLS (port 465) |
| `SMTP_USER`         | ❌            | —                   | Username SMTP / email akun |
| `SMTP_PASS`         | ❌            | —                   | Password SMTP / App Password |
| `SMTP_FROM`         | ❌            | `"Beat The Engine" <noreply@...>` | Nama + email pengirim |

> **Dev mode tanpa SMTP:** Jika `SMTP_HOST` kosong, link reset password akan tampil di log terminal — cukup untuk testing.

> **Gmail:** Gunakan App Password, bukan password akun. [Panduan Google](https://myaccount.google.com/apppasswords)

---

## Menjalankan Aplikasi

```bash
# Development
npm run dev

# Production
NODE_ENV=production npm start

# Dengan PM2 (recommended untuk production)
pm2 start server/server.js --name bte
pm2 save
pm2 startup
```

### Halaman Utama

| URL              | Keterangan              |
|------------------|-------------------------|
| `/`              | Landing page            |
| `/game.html`     | Game catur vs Stockfish |
| `/dashboard.html`| Dashboard user          |
| `/admin.html`    | Admin panel             |
| `/about.html`    | Tentang platform        |

---

## Struktur Proyek

### Database Schema

Database SQLite dibuat otomatis saat server pertama kali dijalankan.

**Tabel Utama:**

| Tabel            | Keterangan |
|------------------|------------|
| `users`          | Data user: username, email, password hash, role, banned, daily_games |
| `game_logs`      | Log setiap game: moves, evals, PS, anomaly flags |
| `weekly_scores`  | Poin mingguan per user (di-reset setiap Senin) |
| `weekly_archive` | Arsip leaderboard mingguan (max 52 minggu) |
| `reset_tokens`   | Token reset password (expire 1 jam) |
| `revoked_tokens` | JWT token yang sudah di-logout |
| `articles`       | Artikel/konten CMS |
| `pages`          | Konten halaman dinamis (about, privacy, terms) |
| `chat_sessions`  | Sesi live chat user ↔ admin |
| `chat_messages`  | Pesan chat |
| `config`         | Konfigurasi live yang bisa diubah dari admin panel |

---

## API Reference

### Auth

| Method | Endpoint                        | Auth | Keterangan |
|--------|---------------------------------|------|------------|
| POST   | `/api/auth/register`            | ❌    | Daftar akun baru |
| POST   | `/api/auth/login`               | ❌    | Login, dapat JWT |
| GET    | `/api/auth/me`                  | ✅    | Info user saat ini |
| POST   | `/api/auth/logout`              | ✅    | Logout, revoke token |
| POST   | `/api/auth/forgot-password`     | ❌    | Kirim email reset |
| GET    | `/api/auth/reset-token/:token`  | ❌    | Cek validitas token reset |
| POST   | `/api/auth/reset-password`      | ❌    | Set password baru |

### Game

| Method | Endpoint              | Auth | Keterangan |
|--------|-----------------------|------|------------|
| POST   | `/api/game/submit`    | ✅    | Submit game selesai, dapat PS & poin |
| GET    | `/api/leaderboard`    | ❌    | Top 10 weekly leaderboard |
| GET    | `/api/user/games`     | ✅    | Riwayat game user (paginasi) |
| GET    | `/api/user/games/:id` | ✅    | Detail 1 game |

### Admin

| Method | Endpoint                              | Auth  | Keterangan |
|--------|---------------------------------------|-------|------------|
| GET    | `/api/admin/users`                    | Admin | Semua user |
| POST   | `/api/admin/users/:id/ban`            | Admin | Toggle ban user |
| GET    | `/api/admin/gamelogs`                 | Admin | Semua game (paginasi) |
| GET    | `/api/admin/anomalies`                | Admin | Game dengan flag cheat |
| GET/PUT| `/api/admin/config`                   | Admin | Baca/ubah konfigurasi live |
| GET/PUT| `/api/admin/pages/:page`              | Admin | Baca/edit konten halaman |
| POST   | `/api/admin/weekly-reset`             | Admin | Reset leaderboard mingguan manual |
| GET    | `/api/admin/weekly-archive`           | Admin | Arsip leaderboard |
| CRUD   | `/api/admin/articles`                 | Admin | Manajemen artikel |
| GET    | `/api/admin/chat/sessions`            | Admin | Semua sesi chat |
| POST   | `/api/admin/chat/sessions/:sid/close` | Admin | Tutup sesi chat |

### Auth Header

```
Authorization: Bearer <jwt_token>
```

---

## Sistem Performance Score

PS dihitung dari tiga komponen berbobot berdasarkan time control:

| Komponen       | Bullet | Blitz | Rapid |
|----------------|--------|-------|-------|
| Hasil (W/D/L)  | 60%    | 50%   | 40%   |
| Akurasi        | 10%    | 30%   | 50%   |
| Efisiensi Waktu| 30%    | 20%   | 10%   |

**Formula akurasi per move:**
```
accuracy = 100 × e^(-0.0035 × cp_loss)
```

Move dalam *opening book* (20 half-move pertama) dikecualikan dari kalkulasi.

**Quality Label:**

| PS        | Label      |
|-----------|------------|
| 95–100    | Legendary  |
| 85–94     | Brilliant  |
| 75–84     | Excellent  |
| 65–74     | Good       |
| 50–64     | Average    |
| 35–49     | Inaccurate |
| 0–34      | Poor       |

Bobot dapat diubah melalui Admin Panel → Config tanpa restart server.

---

## Anti-Cheat

Sistem mendeteksi kombinasi flag berikut:

| Flag               | Kondisi |
|--------------------|---------|
| `HIGH_PS`          | PS > threshold (default 95) |
| `TAB_SWITCH`       | User berpindah tab saat bermain |
| `INSTANT_MOVES`    | Rata-rata waktu move < 150ms |
| `INHUMAN_TIMING`   | Rata-rata < 300ms dengan std dev < 100ms |
| `SUSPICIOUS_EVALS` | 70%+ move memiliki cp loss = 0 |
| `INHUMAN_ACCURACY` | Rata-rata cp loss < 2 centipawn |
| `EVAL_OUT_OF_RANGE`| Nilai eval di luar range wajar Stockfish |

Jika ≥ 2 flag aktif, game ditandai `suspected: true` dan muncul di Admin → Anomalies.

---

## Deploy ke Production

### Checklist Keamanan

- [ ] Set `NODE_ENV=production`
- [ ] Generate `JWT_SECRET` yang kuat (64+ byte random hex)
- [ ] Set `ADMIN_PASSWORD` dan `DEMO_PASSWORD` ke nilai aman
- [ ] Set `ALLOWED_ORIGINS` ke domain production saja
- [ ] Set `SITE_URL` ke URL production (untuk link email)
- [ ] Konfigurasi SMTP untuk email reset password
- [ ] Jalankan di belakang reverse proxy (Nginx/Caddy) dengan HTTPS
- [ ] Set `app.set('trust proxy', 1)` sudah ada di server.js ✅

### Contoh Nginx Config

```nginx
server {
    listen 443 ssl;
    server_name yourdomain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

### Dengan PM2

```bash
npm install -g pm2
pm2 start server/server.js --name bte --env production
pm2 save
pm2 startup   # ikuti instruksi yang muncul
```

---

## Troubleshooting

**Server tidak mau start:**
- Pastikan Node.js ≥ 18: `node --version`
- Jalankan `npm install`
- Cek error di terminal — biasanya JWT_SECRET kosong di production

**Database error:**
- Pastikan folder tempat `chess-arena.db` berada bisa ditulis oleh proses Node
- Atau set `DB_PATH` ke lokasi yang bisa ditulis

**Email tidak terkirim:**
- Dev mode: link reset tampil di terminal, tidak perlu SMTP
- Production: cek `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` di `.env`
- Gmail: gunakan App Password (bukan password biasa)
- Cek log server untuk error detail setelah 3x retry

**Stockfish tidak jalan:**
- Pastikan file WASM ada di folder `engines/`
- Cek browser console untuk error WASM/SharedArrayBuffer
- Header `Cross-Origin-Embedder-Policy` dan `Cross-Origin-Opener-Policy` harus ada ✅

**Rate limit terkena saat development:**
- Rate limiter per-IP; jika testing dari IP yang sama, tunggu window reset
- Atau restart server untuk reset counter (in-memory)

---

## Changelog

### v1.1.0 (Latest)
- **[Security]** IP detection diperkuat: `x-forwarded-for` hanya dipercaya di production
- **[Security]** Security headers tambahan: X-Content-Type-Options, X-Frame-Options, dll
- **[Security]** Validasi format email saat register
- **[Bug Fix]** Race condition di `checkDailyQuest` diatasi dengan atomic DB update
- **[Bug Fix]** Double rounding di `ratingEngine` dihilangkan
- **[Bug Fix]** `CONFIG` reload sekarang atomik (tidak ada partial state)
- **[Bug Fix]** `authMw` sekarang cek `user.banned` langsung dari DB
- **[Bug Fix]** `SITE_URL` digunakan untuk link reset password (bukan hardcode localhost)
- **[Bug Fix]** Rate limiter: cleanup berkala agar tidak leak memori
- **[Improvement]** `mailer.js`: retry logic 3x dengan exponential backoff
- **[Improvement]** `validateSubmission`: batas max 500 moves
- **[Improvement]** `revokeToken`: validasi input sebelum insert DB
- **[Improvement]** Tab switch handler Socket.io lebih presisi

### v1.0.0
- Initial release

---

## Lisensi

MIT — lihat file `LICENSE` untuk detail.
