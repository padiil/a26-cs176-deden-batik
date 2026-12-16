# Panduan Deploy — A26-CS176

Semua layanan pakai paket gratis, tanpa kartu kredit.

```
Vercel (FE) ──▶ Express (host: TBD) ──X-API-Key──▶ Vercel: FastAPI ──▶ Gemini
                     │
                     ▼
                Neon (Postgres) ◀── DS (read-only)
```

> **Perubahan dari Project Plan:** layanan AI di-host di **Vercel (Python runtime)**, bukan Hugging Face Spaces. Per November 2026, Space Docker/Gradio di Hugging Face butuh paket berbayar (PRO/Team), dan Render mewajibkan verifikasi kartu kredit walau untuk instance gratis. Catat perubahan ini di project brief.

## Status (11 Des 2026)

| Layanan | Status |
|---|---|
| GitHub `padiil/a26-cs176-deden-batik` | Private, sudah di-push. Board [Projects #6](https://github.com/users/padiil/projects/6). Najwa dan Dwi Arbi diundang 11 Des (Write); 3 anggota lain belum. `main` diproteksi (PR + 1 approval) |
| Neon `a26-cs176-deden-batik` (Singapore, PG 18, db `deden_batik`) | Skema `001_init.sql` sudah jalan; role `app_rw` dan `ds_readonly` sudah dibuat (bukan `neon_superuser`) |
| Vercel: layanan AI | **Live** di https://a26-cs176-ai.vercel.app. `AI_SERVICE_KEY` dan `GEMINI_API_KEY` terpasang (Sensitive). Deploy lewat GitHub Actions (#22) |
| Back-end | Host belum diputuskan (Render butuh kartu). Menunggu kode BE |
| Vercel: front-end | Menunggu repo FE |

## Aturan akun dan rahasia

- **Satu pemilik per layanan.** Anggota lain diundang lewat fitur tim/collaborator layanan itu. **Jangan bagi password akun.**
- Rahasia (connection string, API key) hanya disimpan di: env layanan (Vercel / host BE), `.env` lokal yang di-ignore git, dan password manager. **Tidak lewat grup WhatsApp, tidak di kode, tidak di screenshot, tidak di chat AI.**
- Mengirim rahasia ke anggota: chat pribadi WhatsApp, lalu pesannya dihapus setelah ditempel ke `.env` (lihat `CONTRIBUTING.md` bagian 8).
- Bocor? Ganti (rotate) di layanannya, jangan cuma hapus pesannya.

| Layanan | Pemilik | Yang diundang |
|---|---|---|
| GitHub repo + Projects | Fadhil (`padiil`) | Semua anggota (collaborator) |
| Neon | Fadhil | — (bagikan connection string per role) |
| Vercel (layanan AI) | Fadhil | — (paket Hobby tidak mendukung tim) |
| Host back-end | Dwi | — |
| Gemini API key | Fadhil | — (hanya di env Vercel layanan AI) |
| Vercel | Najwa | — (paket Hobby tidak mendukung tim) |

### Batas Vercel Hobby + repo private

Vercel paket Hobby tidak mendukung kolaborasi di repo private: deploy otomatis hanya jalan untuk commit yang **author-nya pemilik akun Vercel** ([Vercel docs](https://vercel.com/docs/deployments/troubleshoot-project-collaboration)). Squash merge memakai author pembuat PR, jadi lewat Git integration PR anggota lain masuk `main` tapi tidak ter-deploy.

Solusinya (#22): deploy lewat **GitHub Actions + Vercel CLI** dengan token pemilik project, jadi siapa pun author-nya ikut ter-deploy.

| Project | Workflow | Kapan deploy |
|---|---|---|
| Layanan AI (`ai-service/`) | [`.github/workflows/ai-service.yml`](../.github/workflows/ai-service.yml) | PR yang mengubah `ai-service/` → test, lalu **preview** (link dikomentari di PR). Merge ke `main` → test, lalu **production** |
| Front-end (`frontend/`) | belum (menunggu kode FE) | Sementara ikut Git integration Vercel milik Najwa |

Deploy Git integration untuk layanan AI dimatikan (`git.deploymentEnabled: false` di `ai-service/vercel.json`) supaya tidak dobel. Deploy ulang manual: tab **Actions → ai-service → Run workflow** (production dari `main`).

Secret repo (Settings → Secrets and variables → Actions), dipasang Fadhil:

| Secret | Isi |
|---|---|
| `VERCEL_TOKEN` | token Vercel milik Fadhil, scope hanya project `a26-cs176-ai`, **kedaluwarsa 15 Jan 2027** (perpanjang sebelum itu) |
| `VERCEL_ORG_ID` | id team Vercel Fadhil |
| `VERCEL_AI_PROJECT_ID` | id project `a26-cs176-ai` |

PR dari fork tidak mendapat secret, jadi job deploy dilewati (test tetap jalan).

## Ringkasan env

| Di mana | Variable | Isi |
|---|---|---|
| Host BE | `DATABASE_URL` | connection string role `app_rw` (Neon, **pooled**) |
| | `JWT_SECRET` | `openssl rand -hex 32` |
| | `JWT_EXPIRES_IN` | `8h` |
| | `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` | hash bcrypt, bukan password asli |
| | `AI_SERVICE_URL` | URL Vercel layanan AI, contoh `https://a26-cs176-ai.vercel.app` |
| | `AI_SERVICE_KEY` | sama persis dengan di layanan AI |
| | `CORS_ORIGIN` | URL Vercel FE |
| Vercel (AI) | `AI_SERVICE_KEY` | nilai acak panjang (`openssl rand -hex 32`) |
| | `GEMINI_API_KEY`, `GEMINI_MODEL` | dari Google AI Studio |
| Vercel (FE) | `VITE_API_BASE_URL` | `https://<host-be>/api/v1` |
| Lokal DS | `DATABASE_URL_READONLY` | connection string role `ds_readonly` |

---

## 1. GitHub ✅

Repo `padiil/a26-cs176-deden-batik` (private) sudah ada dan berisi kode.

- Proteksi `main`: wajib PR + 1 approval; pemilik repo bisa bypass. Perubahan di `docs/api/` tetap butuh approval Dwi + Najwa (aturan tim, lihat template PR).
- Branch otomatis terhapus setelah PR di-merge.
- Playbook: repo wajib **private**, dan yang dikumpulkan adalah ZIP repo ini (Code → Download ZIP).

Sisa:
1. Settings → Collaborators: undang Fadil D., Insiroh, Iqbal (Najwa dan Dwi Arbi sudah).
2. Project #6 → Settings → Manage access: tambahkan semua anggota (akses board terpisah dari akses repo).

## 2. Neon ✅

Project `a26-cs176-deden-batik`, region AWS Asia Pacific 1 (Singapore), Postgres 18, database `deden_batik`.

Sudah dijalankan lewat SQL Editor: [`db/migrations/001_init.sql`](../db/migrations/001_init.sql) lalu [`db/roles_neon_console.sql`](../db/roles_neon_console.sql).

Role `app_rw` dan `ds_readonly` dibuat dengan password acak yang tidak pernah ditampilkan. Untuk memakai role:

1. Neon console → project → **Postgres database → Roles** → baris role → **Reset password**.
2. Salin connection string yang muncul **langsung** ke tujuannya:
   - `app_rw` → env `DATABASE_URL` di host BE (pakai host *pooled*, ada `-pooler` di hostnya)
   - `ds_readonly` → kirim privat ke Fadil D. dan Insiroh untuk `.env` lokal mereka
3. Jangan simpan di catatan bersama. Reset lagi kapan pun kalau bocor.

Branch **`dev`** (untuk FE/BE di laptop, supaya data uji coba tidak masuk data demo): Neon console → **Branches → New branch** dari `main`, lalu reset password `app_rw` di branch `dev` dan kirim connection string-nya ke Dwi Arbi dan Najwa. Migrasi baru dijalankan di kedua branch. Detail: [`db/README.md`](../db/README.md).

Owner (`neondb_owner`) hanya untuk migrasi, tidak dipakai aplikasi.

Free tier Neon menidurkan compute saat idle; query pertama setelah tidur sedikit lebih lambat.

## 3. Vercel — layanan AI (FastAPI) ✅

Sudah live: project Vercel `a26-cs176-ai`, URL **https://a26-cs176-ai.vercel.app** (`/health`, `/docs`). Langkah di bawah untuk referensi kalau perlu dibuat ulang.

1. vercel.com → Add New → Project → import repo `padiil/a26-cs176-deden-batik` (Vercel GitHub App harus diberi akses ke repo ini).
2. Project name `a26-cs176-ai`, **Root Directory `ai-service`**, Framework Preset **FastAPI** (terdeteksi otomatis dari `app/main.py`).
3. Environment Variables: `AI_SERVICE_KEY`, lalu `GEMINI_API_KEY` dan `GEMINI_MODEL` (boleh menyusul; tanpa Gemini, ringkasan memakai template).
4. Deploy. Cek: `curl https://a26-cs176-ai.vercel.app/health` → `{"status":"ok",...}`. Swagger: `/docs`.

Catatan:
- Deploy lewat GitHub Actions, bukan Git integration Vercel: lihat "Batas Vercel Hobby" di atas.
- Function timeout 30 detik (`ai-service/vercel.json`). Cold start serverless beberapa detik, jauh lebih cepat dari instance yang tidur.
- Batas bundle 500 MB: model diekspor ke ONNX dan dijalankan dengan `onnxruntime`. File model inferensi di-commit di `ai-service/models/` (deploy diambil dari isi repo); lihat `ai-service/README.md` → Model.
- Function serverless tidak menyimpan state antar request. Layanan AI memang stateless, jadi aman.

### `AI_SERVICE_KEY` (rahasia bersama AI ↔ BE)

Disimpan di Vercel sebagai **Sensitive**: nilainya tidak bisa dibaca lagi oleh siapa pun. Saat menyambungkan back-end:

1. Vercel → `a26-cs176-ai` → Settings → Environment Variables → `AI_SERVICE_KEY` → menu ⋯ → **Rotate**.
2. Buat nilai baru (`openssl rand -hex 32` di terminal sendiri), tempel di Vercel, **dan tempel nilai yang sama** ke env `AI_SERVICE_KEY` host BE.
3. Redeploy layanan AI dan BE. Nilai lama langsung ditolak (`401 INVALID_API_KEY`).

Rotasi 1 Des 2026: nilai awal sempat terlihat saat setup, sudah diganti dan nilai lama terverifikasi ditolak.

## 4. Back-end (Express) — host belum diputuskan

Render sekarang minta verifikasi kartu, walau untuk instance gratis. Pilihan:

| Opsi | Catatan |
|---|---|
| Render Free | Paling sederhana untuk Express; butuh kartu untuk verifikasi ($1 otorisasi sementara) |
| Vercel Functions | Tanpa kartu. Express bisa jalan sebagai function, tapi refresh prediksi di background (debounce) harus diganti jadi dipicu request |
| Azure for Students / DigitalOcean (Student Pack) | Server penuh, butuh setup HTTPS dan deploy sendiri |

Apa pun hostnya: env dari tabel di atas, health check `/api/v1/health`.

## 5. Vercel — front-end

Pemilik project: Najwa (akun Vercel sendiri). Baca dulu "Batas Vercel Hobby" di atas.

1. vercel.com (login GitHub) → Add New → Project → import `padiil/a26-cs176-deden-batik`. Kalau repo tidak muncul, kabari Fadhil supaya Vercel GitHub App diberi akses ke repo ini.
2. Framework: Vite, **Root Directory `frontend`**. Di pengaturan Root Directory, aktifkan opsi *skip deployments when there are no changes to the root directory*, supaya push BE/DS/AI tidak memicu build FE.
3. Environment Variables: `VITE_API_BASE_URL`.
4. React Router butuh rewrite supaya refresh di halaman dalam tidak 404. Tambah `frontend/vercel.json`:
   ```json
   { "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
   ```
5. Setelah dapat URL Vercel, isi `CORS_ORIGIN` di host BE lalu redeploy.

## 6. Sebelum uji coba dan demo

- 10 menit sebelumnya: buka `GET <host-be>/api/v1/health`. Pengecekan `aiService` dan `database` di dalamnya ikut membangunkan layanan AI dan Neon.
- Hari demo: ping tiap 10 menit (misalnya cron-job.org) ke URL health yang sama, matikan setelah demo.
- Siapkan rekaman demo cadangan (Project Plan, risiko server tidur).

## Checklist

- [x] Repo GitHub private + push
- [x] Projects board (#6) + 19 issue
- [x] Branch protection `main`
- [ ] Collaborator: Najwa, Dwi Arbi diundang; Fadil D., Insiroh, Iqbal belum
- [x] Neon: project, skema, role `app_rw` dan `ds_readonly`
- [ ] Neon: reset password role → connection string ke host BE dan DS (#18)
- [ ] Neon: branch `dev` + connection string `app_rw` dev ke Dwi Arbi dan Najwa (#18)
- [x] Deploy Vercel layanan AI lewat GitHub Actions supaya PR semua anggota ter-deploy (#22)
- [x] Vercel AI: `AI_SERVICE_KEY` terisi, `/health` OK, auth menolak key salah
- [x] Vercel AI: `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_THINKING`
- [ ] Host BE dipilih, env terisi, `/api/v1/health` OK, `aiService: ok`
- [ ] Vercel: `VITE_API_BASE_URL` terisi, login dari HP berhasil
- [ ] `CORS_ORIGIN` = URL Vercel
- [ ] Tidak ada rahasia di repo (`git log -p | grep -i -E "key|secret|password"` hanya menemukan nama variable)
