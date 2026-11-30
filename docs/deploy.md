# Panduan Deploy — A26-CS176

Semua layanan pakai paket gratis, tanpa kartu kredit.

```
Vercel (FE) ──▶ Render: Express ──X-API-Key──▶ Render: FastAPI ──▶ Gemini
                     │
                     ▼
                Neon (Postgres) ◀── DS (read-only)
```

> **Perubahan dari Project Plan:** layanan AI di-host di **Render**, bukan Hugging Face Spaces. Per November 2026, Space Docker/Gradio di Hugging Face butuh paket berbayar (PRO/Team), baik di akun pribadi maupun organization. Catat perubahan ini di project brief.

## Status (30 Nov 2026)

| Layanan | Status |
|---|---|
| GitHub `padiil/a26-cs176-deden-batik` | Private, sudah di-push. Collaborator belum diundang |
| Neon `a26-cs176-deden-batik` (Singapore, PG 18, db `deden_batik`) | Skema `001_init.sql` sudah jalan; role `app_rw` dan `ds_readonly` sudah dibuat (bukan `neon_superuser`) |
| Render: layanan AI | Belum |
| Render: back-end | Menunggu kode BE |
| Vercel: front-end | Menunggu repo FE |

## Aturan akun dan rahasia

- **Satu pemilik per layanan.** Anggota lain diundang lewat fitur tim/collaborator layanan itu. **Jangan bagi password akun.**
- Rahasia (connection string, API key) hanya disimpan di: env layanan (Render/Vercel), `.env` lokal yang di-ignore git, dan password manager. **Tidak lewat grup WhatsApp, tidak di kode, tidak di screenshot, tidak di chat AI.**
- Bocor? Ganti (rotate) di layanannya, jangan cuma hapus pesannya.

| Layanan | Pemilik | Yang diundang |
|---|---|---|
| GitHub repo + Projects | Fadhil (`padiil`) | Semua anggota (collaborator) |
| Neon | Fadhil | — (bagikan connection string per role) |
| Render | Fadhil (layanan AI), Dwi (BE) | Lihat catatan di bawah |
| Gemini API key | Fadhil | — (hanya di env Render layanan AI) |
| Vercel | Najwa | — (paket Hobby tidak mendukung tim) |

Fitur undang anggota di paket gratis bisa berubah. Kalau tidak tersedia, pemilik yang mengurus deploy dan anggota lain bekerja lewat GitHub (deploy otomatis tiap push ke `main`).

## Ringkasan env

| Di mana | Variable | Isi |
|---|---|---|
| Render (BE) | `DATABASE_URL` | connection string role `app_rw` (Neon, **pooled**) |
| | `JWT_SECRET` | `openssl rand -hex 32` |
| | `JWT_EXPIRES_IN` | `8h` |
| | `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` | hash bcrypt, bukan password asli |
| | `AI_SERVICE_URL` | URL Render layanan AI, contoh `https://a26-cs176-ai.onrender.com` |
| | `AI_SERVICE_KEY` | sama persis dengan di layanan AI |
| | `CORS_ORIGIN` | URL Vercel FE |
| Render (AI) | `AI_SERVICE_KEY` | nilai acak panjang (tombol Generate di Render, atau `openssl rand -hex 32`) |
| | `GEMINI_API_KEY`, `GEMINI_MODEL` | dari Google AI Studio |
| Vercel (FE) | `VITE_API_BASE_URL` | `https://<be-service>.onrender.com/api/v1` |
| Lokal DS | `DATABASE_URL_READONLY` | connection string role `ds_readonly` |

---

## 1. GitHub ✅

Repo `padiil/a26-cs176-deden-batik` (private) sudah ada dan berisi kode.

Sisa:
1. Settings → Collaborators: undang 5 anggota.
2. Settings → Branches: proteksi `main` (wajib PR + 1 approval). Perubahan di `docs/api/` butuh approval Dwi + Najwa.
3. Projects → New project (Board). Satu issue per endpoint/fitur.
4. Cek ketentuan playbook soal visibilitas repo sebelum pengumpulan.

## 2. Neon ✅

Project `a26-cs176-deden-batik`, region AWS Asia Pacific 1 (Singapore), Postgres 18, database `deden_batik`.

Sudah dijalankan lewat SQL Editor: [`db/migrations/001_init.sql`](../db/migrations/001_init.sql) lalu [`db/roles_neon_console.sql`](../db/roles_neon_console.sql).

Role `app_rw` dan `ds_readonly` dibuat dengan password acak yang tidak pernah ditampilkan. Untuk memakai role:

1. Neon console → project → **Postgres database → Roles** → baris role → **Reset password**.
2. Salin connection string yang muncul **langsung** ke tujuannya:
   - `app_rw` → env `DATABASE_URL` di Render BE (pakai host *pooled*, ada `-pooler` di hostnya)
   - `ds_readonly` → kirim privat ke Fadil D. dan Insiroh untuk `.env` lokal mereka
3. Jangan simpan di catatan bersama. Reset lagi kapan pun kalau bocor.

Owner (`neondb_owner`) hanya untuk migrasi, tidak dipakai aplikasi.

Free tier Neon menidurkan compute saat idle; query pertama setelah tidur sedikit lebih lambat.

## 3. Render — layanan AI (FastAPI)

1. render.com → login dengan GitHub → izinkan akses ke repo `a26-cs176-deden-batik`.
2. New → **Web Service** → pilih repo.
3. Isi:
   - Name: `a26-cs176-ai`
   - Region: **Singapore**
   - Branch: `main`
   - Root Directory: `ai-service`
   - Runtime/Language: **Docker** (pakai `ai-service/Dockerfile`)
   - Instance type: **Free**
   - Health Check Path: `/health`
4. Environment: `AI_SERVICE_KEY` (Generate), `GEMINI_API_KEY`, `GEMINI_MODEL`. Gemini boleh dikosongkan dulu; ringkasan memakai template.
5. Deploy. Cek: `curl https://a26-cs176-ai.onrender.com/health` → `{"status":"ok",...}`. Swagger: `/docs`.

Catatan:
- RAM free 512 MB. TensorFlow penuh tidak muat; model dikonversi ke TFLite/ONNX untuk inferensi.
- Instance free tidur setelah ±15 menit tanpa request; request pertama bisa makan puluhan detik. Back-end memakai timeout 30 detik untuk `/forecast` dan fallback template untuk ringkasan.

## 4. Render — back-end (Express)

Butuh folder `backend/` di repo (atau repo BE Dwi).

1. New → **Web Service** → repo → Region **Singapore**, Root Directory `backend`, Build `npm ci`, Start `npm start`, plan **Free**.
2. Environment: variable BE dari tabel di atas.
3. Health check path: `/api/v1/health`.

Jam instance free dihitung per workspace. Dua service yang sering tidur masih aman; kalau dua-duanya dipaksa selalu bangun, jatah jam bulanan bisa habis.

## 5. Vercel — front-end

1. vercel.com (login GitHub) → Add New → Project → pilih repo FE.
2. Framework: Vite, Root Directory `frontend` (kalau monorepo).
3. Environment Variables: `VITE_API_BASE_URL`.
4. React Router butuh rewrite supaya refresh di halaman dalam tidak 404. Tambah `frontend/vercel.json`:
   ```json
   { "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
   ```
5. Setelah dapat URL Vercel, isi `CORS_ORIGIN` di Render BE lalu redeploy.

## 6. Sebelum uji coba dan demo

- 10 menit sebelumnya: buka `GET <render-be>/api/v1/health`. Pengecekan `aiService` dan `database` di dalamnya ikut membangunkan layanan AI dan Neon.
- Hari demo: ping tiap 10 menit (misalnya cron-job.org) ke URL health yang sama, matikan setelah demo.
- Siapkan rekaman demo cadangan (Project Plan, risiko server tidur).

## Checklist

- [x] Repo GitHub private + push
- [ ] Collaborator + branch protection + Projects board
- [x] Neon: project, skema, role `app_rw` dan `ds_readonly`
- [ ] Neon: reset password role → connection string ke Render BE dan DS
- [ ] Render AI: env terisi, `/health` OK
- [ ] Render BE: env terisi, `/api/v1/health` OK, `aiService: ok`
- [ ] Vercel: `VITE_API_BASE_URL` terisi, login dari HP berhasil
- [ ] `CORS_ORIGIN` = URL Vercel
- [ ] Tidak ada rahasia di repo (`git log -p | grep -i -E "key|secret|password"` hanya menemukan nama variable)
