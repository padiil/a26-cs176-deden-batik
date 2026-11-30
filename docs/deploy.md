# Panduan Deploy — A26-CS176

Semua layanan pakai paket gratis, tanpa kartu kredit. Urutan di bawah sengaja: tiap langkah butuh hasil langkah sebelumnya.

```
Vercel (FE) ──▶ Render (Express) ──X-API-Key──▶ Hugging Face Space (FastAPI) ──▶ Gemini
                     │
                     ▼
                Neon (Postgres) ◀── DS (read-only)
```

## Aturan akun dan rahasia

- **Satu pemilik per layanan.** Anggota lain diundang lewat fitur tim/collaborator layanan itu. **Jangan bagi password akun.**
- Rahasia (connection string, API key) hanya disimpan di: secret store layanan (env Render, secret HF), `.env` lokal yang di-ignore git, dan password manager. **Tidak lewat grup WhatsApp, tidak di kode, tidak di screenshot, tidak di chat AI.**
- Bocor? Ganti (rotate) di layanannya, jangan cuma hapus pesannya.

| Layanan | Pemilik (usulan) | Yang diundang |
|---|---|---|
| GitHub repo + Projects | Fadhil | Semua anggota (collaborator) |
| Neon | Fadhil | — (bagikan connection string per role, lihat bawah) |
| Hugging Face Space | Fadhil (org tim) | Iqbal |
| Gemini API key | Fadhil | — (hanya ada di secret HF) |
| Render | Dwi | — |
| Vercel | Najwa | — (paket Hobby tidak mendukung tim) |

Fitur undang anggota di paket gratis bisa berubah. Kalau tidak tersedia, pemilik yang mengurus deploy dan anggota lain bekerja lewat GitHub.

## Ringkasan env

| Di mana | Variable | Isi |
|---|---|---|
| Render (BE) | `DATABASE_URL` | connection string role `app_rw` (Neon, pooled) |
| | `JWT_SECRET` | `openssl rand -hex 32` |
| | `JWT_EXPIRES_IN` | `8h` |
| | `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` | hash bcrypt, bukan password asli |
| | `AI_SERVICE_URL` | `https://<org>-<space>.hf.space` |
| | `AI_SERVICE_KEY` | sama persis dengan secret di HF |
| | `CORS_ORIGIN` | URL Vercel FE |
| HF Space (AI) | `AI_SERVICE_KEY` | `openssl rand -hex 32` |
| | `GEMINI_API_KEY`, `GEMINI_MODEL` | dari Google AI Studio |
| Vercel (FE) | `VITE_API_BASE_URL` | `https://<service>.onrender.com/api/v1` |
| Lokal DS | `DATABASE_URL_READONLY` | connection string role `ds_readonly` |

---

## 1. GitHub

1. Buat repo kosong `a26-cs176-deden-batik` (tanpa README, sudah ada di lokal).
2. Push dari lokal:
   ```bash
   git remote add origin git@github.com:<owner>/a26-cs176-deden-batik.git
   git push -u origin main
   ```
3. Settings → Collaborators: undang 5 anggota.
4. Settings → Branches: proteksi `main` (wajib PR + 1 approval). Perubahan kontrak di `docs/api/` butuh approval Dwi + Najwa.
5. Projects → New project (Board). Satu issue per endpoint/fitur, ditautkan ke kontrak.
6. Repo boleh private selama pengerjaan. Cek ketentuan playbook soal visibilitas sebelum pengumpulan.

## 2. Neon (database bersama)

1. Daftar di neon.tech (login GitHub). Buat project `a26-cs176`, region **AWS Asia Pacific (Singapore)**, Postgres 17.
2. Jalankan skema dan role: ikuti [`db/README.md`](../db/README.md).
3. Ambil connection string per role (Dashboard → Connect → pilih role). Untuk back-end pakai yang **pooled**.
4. Kirim ke pemiliknya lewat jalur privat (password manager share / DM yang dihapus setelah disalin):
   - `app_rw` → Dwi (untuk Render)
   - `ds_readonly` → Fadil D. dan Insiroh
5. Free tier Neon menidurkan compute saat idle; query pertama setelah tidur sedikit lebih lambat. Normal.

## 3. Hugging Face Space (layanan AI)

1. Daftar di huggingface.co. Buat **organization** tim (misalnya `a26-cs176`), undang Iqbal.
2. New Space → owner: org tim, SDK: **Docker**, hardware: CPU basic (gratis), visibility: **Public**. Public perlu supaya Render bisa memanggil tanpa token HF; akses tetap dijaga `X-API-Key`.
3. Settings → **Variables and secrets** → tambah sebagai *secret*: `AI_SERVICE_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`.
4. Push isi folder `ai-service/` ke repo Space (Space memakai `ai-service/README.md` sebagai konfigurasi dan `Dockerfile` untuk build):
   ```bash
   # login sekali: hf auth login   (token tipe write, simpan di password manager)
   git remote add space https://huggingface.co/spaces/<org>/<space>
   git subtree split --prefix ai-service -b space-deploy
   git push space space-deploy:main --force
   git branch -D space-deploy
   ```
   `--force` hanya menimpa repo Space, bukan repo GitHub.
5. Cek: `curl https://<org>-<space>.hf.space/health` → `{"status":"ok",...}`. Swagger: `/docs`.
6. Space gratis tidur setelah lama tidak dipakai (bisa ±48 jam); request pertama butuh waktu build/start.

## 4. Render (back-end Express)

Butuh folder `backend/` di repo (atau repo BE Dwi).

1. Daftar di render.com (login GitHub). New → **Web Service** → pilih repo.
2. Region **Singapore**, Root Directory `backend`, Build `npm ci`, Start `npm start`, plan **Free**.
3. Environment → isi variable BE dari tabel di atas.
4. Health check path: `/api/v1/health`.
5. Free instance tidur setelah ±15 menit tanpa request; request pertama bisa makan puluhan detik.

## 5. Vercel (front-end)

1. Daftar di vercel.com (login GitHub) → Add New → Project → pilih repo FE.
2. Framework: Vite, Root Directory `frontend` (kalau monorepo).
3. Environment Variables: `VITE_API_BASE_URL`.
4. React Router butuh rewrite supaya refresh di halaman dalam tidak 404. Tambah `frontend/vercel.json`:
   ```json
   { "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
   ```
5. Setelah dapat URL Vercel, isi `CORS_ORIGIN` di Render dengan URL itu lalu redeploy BE.

## 6. Sebelum uji coba dan demo

- 10 menit sebelumnya: buka `GET <render>/api/v1/health` (ikut membangunkan Neon dan HF lewat pengecekan `aiService`).
- Hari demo: pasang ping tiap 10 menit (misalnya cron-job.org) ke URL health yang sama, matikan setelah demo.
- Siapkan rekaman demo cadangan (Project Plan, risiko server tidur).

## Checklist

- [ ] Repo GitHub + collaborator + Projects board
- [ ] Neon: skema, role `app_rw` dan `ds_readonly`, connection string terkirim
- [ ] HF Space: secret terisi, `/health` OK
- [ ] Render: env terisi, `/api/v1/health` OK, `aiService: ok`
- [ ] Vercel: `VITE_API_BASE_URL` terisi, login dari HP berhasil
- [ ] `CORS_ORIGIN` = URL Vercel
- [ ] Tidak ada rahasia di repo (`git log -p | grep -i -E "key|secret|password"` bersih)
