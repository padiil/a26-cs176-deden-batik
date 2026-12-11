# Onboarding tim FS (front-end dan back-end)

Untuk Najwa (FE) dan Dwi Arbi (BE). Semua kode capstone dikumpulkan di repo ini: di akhir proyek repo ini yang diunduh sebagai ZIP dan dikirim lewat form Project Brief, jadi FE dan BE juga harus ada di sini.

Alur PR, aturan commit, dan aturan rahasia ada di [`CONTRIBUTING.md`](../CONTRIBUTING.md).

## 0. Akses

1. Terima undangan di https://github.com/padiil/a26-cs176-deden-batik/invitations (undangannya juga masuk ke email).
2. Clone:
   ```bash
   git clone git@github.com:padiil/a26-cs176-deden-batik.git        # SSH
   git clone https://github.com/padiil/a26-cs176-deden-batik.git    # atau HTTPS
   ```
3. Akses board [Project #6](https://github.com/users/padiil/projects/6) terpisah dari akses repo. Kalau board belum bisa dibuka, kabari Fadhil.

## 1. Baca dulu

| File | Bagian | Untuk |
|---|---|---|
| [`api/backend.openapi.yaml`](api/backend.openapi.yaml) | Semua endpoint. Paling enak dibaca di [editor.swagger.io](https://editor.swagger.io) → File → Import file | FE, BE |
| [`api/api-notes.md`](api/api-notes.md) | §1 Konvensi, §8 Environment variable | FE, BE |
| [`api/api-notes.md`](api/api-notes.md) | §2–§6: model `Order`, impor, metrik dashboard, prediksi, ringkasan | BE |
| [`api/api-notes.md`](api/api-notes.md) | §9 Checklist sinkron FE | FE |
| [`../db/migrations/001_init.sql`](../db/migrations/001_init.sql) | Tabel yang sudah dibuat di Neon | BE |

## 2. Pindahkan kode lama

FE masuk ke `frontend/`, BE masuk ke `backend/`. Kedua folder itu sengaja belum dibuat, karena perintah impor di bawah gagal kalau folder tujuannya sudah berisi file.

Issue: FE #13, BE #20.

### a. Cek riwayat repo lama

Jalankan di folder repo lama:

```bash
git log --all --name-only --format= | sort -u | grep -E '(^|/)\.env(\..+)?$|\.pem$|\.key$' | grep -v '\.example$'
git log --all --name-only --format= | grep -c '^node_modules/'
```

- Perintah pertama kosong dan perintah kedua `0`: aman, pakai cara **b**.
- Perintah pertama mengeluarkan nama file: rahasia pernah ter-commit. Pakai cara **c**, lalu kabari Fadhil supaya nilai rahasianya diganti di layanannya.
- Perintah kedua lebih dari `0`: `node_modules` pernah ter-commit dan riwayatnya besar. Pakai cara **c**.

### b. Impor dengan riwayat commit (disarankan)

Riwayat commit kamu ikut pindah, jadi kontribusi tetap tercatat atas nama kamu. Tidak perlu `git subtree`, cukup git biasa. Contoh untuk FE; untuk BE ganti `frontend` → `backend` dan `13` → `20`:

```bash
cd a26-cs176-deden-batik
git switch main && git pull
git switch -c chore/13-import-frontend

git remote add old https://github.com/<username>/<repo-lama>.git
git fetch old
# ganti "main" kalau branch utama repo lama namanya lain (mis. master)
git merge -s ours --no-commit --allow-unrelated-histories old/main
git read-tree --prefix=frontend/ -u old/main
git commit -m "chore: import frontend from <repo-lama> with history"
git remote remove old

git push -u origin chore/13-import-frontend
```

Buka PR. Saat merge, pilih **Create a merge commit**, bukan squash. Squash akan membuang riwayat commit lama.

### c. Cadangan: salin tanpa riwayat

Salin isi repo lama ke `frontend/` (atau `backend/`) **tanpa** `.git/`, `node_modules/`, `dist/`, dan `.env`. Lalu commit `chore: import frontend from <repo-lama> (without history)` dan buka PR seperti biasa.

### d. Lengkapi di PR yang sama

- [ ] `README.md` di dalam folder: cara install, run, dan test.
- [ ] `.env.example` berisi semua variable dari api-notes §8, tanpa nilai rahasia.
- [ ] Script di `package.json`: FE `dev` dan `build`; BE `dev` dan `start` (plus `test` kalau ada).
- [ ] `npm install && npm run dev` jalan dari clone baru.

Setelah PR di-merge, archive repo lama: Settings → General → Danger Zone → **Archive this repository**. Mulai sekarang semua kerja di repo ini.

## 3. Kerja paralel tanpa tunnel

FE tidak perlu menunggu laptop BE menyala, dan BE tidak perlu menunggu layanan AI.

**FE sehari-hari: mock dari kontrak**

```bash
npx @stoplight/prism-cli mock docs/api/backend.openapi.yaml     # http://127.0.0.1:4010
```

`frontend/.env`:
```
VITE_API_BASE_URL=http://127.0.0.1:4010
```

Mock membalas dengan contoh dari YAML. Datanya tidak tersimpan (POST tidak benar-benar menambah data), jadi mock dipakai untuk membangun tampilan. Untuk menguji tampilan error, kirim header `Prefer: code=404` (atau kode lain yang ada di kontrak).

**BE sehari-hari: jalan lokal, layanan AI di-mock**

```bash
npx @stoplight/prism-cli mock -p 4011 docs/api/ai-service.openapi.yaml   # http://127.0.0.1:4011
```

`backend/.env` (lokal):
```
AI_SERVICE_URL=http://127.0.0.1:4011
AI_SERVICE_KEY=isi-bebas-untuk-mock
CORS_ORIGIN=http://localhost:5173
DATABASE_URL=<minta ke Fadhil lewat DM>
```

Untuk mencoba layanan AI yang asli, `AI_SERVICE_URL=https://a26-cs176-ai.vercel.app` dan `AI_SERVICE_KEY` diminta ke Fadhil lewat DM.

**Integrasi: FE ke BE asli**

Karena FE dan BE ada di repo yang sama, siapa pun bisa menjalankan keduanya di laptopnya sendiri:

```bash
git pull
cd backend && npm install && npm run dev       # http://localhost:3000/api/v1
cd frontend && npm install && npm run dev      # http://localhost:5173
```

`frontend/.env`:
```
VITE_API_BASE_URL=http://localhost:3000/api/v1
```

**Nanti: staging.** Setelah host BE dipilih (#11), BE ter-deploy otomatis tiap merge ke `main`. FE tinggal mengarahkan `VITE_API_BASE_URL` ke URL staging.

## 4. Rahasia

| Variable | Siapa | Dari mana |
|---|---|---|
| `DATABASE_URL` | BE | Fadhil, lewat DM (role `app_rw` di Neon) |
| `AI_SERVICE_KEY` | BE | Fadhil, lewat DM. Untuk mock, isi bebas |
| `JWT_SECRET` | BE | Buat sendiri untuk lokal: `openssl rand -hex 32` |
| `VITE_API_BASE_URL` | FE | Bukan rahasia |

Semua variable `VITE_*` ikut ter-bundle ke browser dan bisa dibaca siapa saja. Jangan pernah menaruh rahasia di variable `VITE_*`.

## 5. Urutan pengerjaan

**BE (Dwi Arbi)**

| Urutan | Issue | Catatan |
|---|---|---|
| 1 | #20 Pindahkan kode BE | Dasar untuk semua issue BE berikutnya |
| 2 | #5 Auth admin | FE butuh login paling awal |
| 3 | #6 CRUD pesanan | |
| 4 | #7 Impor CSV/XLSX | |
| 5 | #8 Dashboard | Definisi metrik dari Insiroh (api-notes §4) |
| 6 | #9 Prediksi | Panggil layanan AI `/forecast` |
| 7 | #10 Ringkasan | Panggil layanan AI `/summary`, siapkan cadangan |
| paralel | #11 Host BE | Bisa dikerjakan setelah #20 |

**FE (Najwa)**

| Urutan | Issue | Catatan |
|---|---|---|
| 1 | #13 Pindahkan kode FE + deploy Vercel | |
| 2 | #12 Sinkron dengan kontrak | Checklist api-notes §9 |

Kalau ada yang tidak jelas di kontrak, tanya di issue terkait atau buka issue baru berlabel `contract`, supaya jawabannya tercatat.
