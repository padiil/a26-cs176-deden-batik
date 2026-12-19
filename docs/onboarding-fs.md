# Onboarding tim FS (front-end dan back-end)

Untuk Najwa (FE) dan Dwi Arbi (BE). Semua kode capstone dikumpulkan di repo ini. Di akhir proyek, repo inilah yang diunduh sebagai ZIP dan dikirim lewat form Project Brief, jadi FE dan BE juga harus ada di sini.

Sebelum mulai, selesaikan dulu [`CONTRIBUTING.md`](../CONTRIBUTING.md) bagian 1 dan 2: Git Bash, Node.js, identitas git, undangan, dan clone. Semua perintah di bawah dijalankan di **Git Bash**, dari folder hasil clone (`a26-cs176-deden-batik`), kecuali disebut lain.

## 1. Baca dulu

| File | Bagian | Untuk |
|---|---|---|
| [`api/backend.openapi.yaml`](api/backend.openapi.yaml) | Semua endpoint. Paling enak dibaca di [editor.swagger.io](https://editor.swagger.io) → File → Import file | FE, BE |
| [`api/api-notes.md`](api/api-notes.md) | §1 Konvensi, §8 Environment variable | FE, BE |
| [`api/api-notes.md`](api/api-notes.md) | §2–§6: model `Order`, impor, metrik dashboard, prediksi, ringkasan | BE |
| [`api/api-notes.md`](api/api-notes.md) | §9 Checklist sinkron FE | FE |
| [`../db/migrations/001_init.sql`](../db/migrations/001_init.sql) | Tabel yang **sudah dibuat** di Neon | BE |
| [`../db/migrations/002_admins.sql`](../db/migrations/002_admins.sql) | Tabel akun admin (kontrak 0.2.0) | BE |
| [`../db/migrations/003_forecast_granularity.sql`](../db/migrations/003_forecast_granularity.sql) | Prediksi bulanan + mingguan, kolom rekomendasi (kontrak 0.2.0, mentoring 12 Des) | BE |
| Issue #21 | Hal di kontrak yang belum diputuskan | FE, BE |

## 2. Pindahkan kode lama

FE masuk ke `frontend/`, BE masuk ke `backend/`. Kedua folder itu sengaja belum dibuat, karena perintah impor di bawah gagal kalau folder tujuannya sudah berisi file.

Issue: FE #13, BE #20.

### a. Cek riwayat repo lama

Pindah ke folder repo lama, lalu jalankan:

```bash
git fetch --all
# 1. file rahasia yang pernah ter-commit
git log --all --name-only --format= | sort -u | grep -E '(^|/)\.env(\..+)?$|\.pem$|\.key$' | grep -v '\.example$'
# 2. isi yang mirip rahasia (connection string, password, key)
git log --all -p | grep -n -i -E 'postgres(ql)?://|mongodb(\+srv)?://|secret|api_?key|password' | head -50
# 3. node_modules yang pernah ter-commit
git log --all --name-only --format= | grep -c -E '(^|/)node_modules/'
```

Cara membaca hasilnya:

| Hasil | Artinya | Langkah |
|---|---|---|
| Perintah 1 kosong, perintah 2 hanya menampilkan **nama** variable (mis. `process.env.JWT_SECRET`), perintah 3 = `0` | Aman | Cara **b** |
| Perintah 1 menampilkan nama file, atau perintah 2 menampilkan **nilai asli** (password, `postgres://user:pass@...`) | Rahasia pernah ter-commit | Cara **c**, lalu ganti nilai rahasia itu di layanannya. Rahasia milikmu sendiri (DB pribadi, key pribadi) kamu ganti sendiri; rahasia tim → kabari Fadhil (lead) |
| Perintah 3 lebih dari `0` | `node_modules` pernah ter-commit, riwayatnya besar | Cara **c** |

### b. Impor dengan riwayat commit (disarankan)

Riwayat commit kamu ikut pindah, jadi kontribusimu tetap tercatat. Cukup git biasa, tidak perlu `git subtree`.

Contoh untuk FE. Untuk BE, ganti `frontend` → `backend` dan `13` → `20`:

```bash
cd ../a26-cs176-deden-batik        # kembali ke folder hasil clone (sesuaikan path-nya)
git switch main
git pull
git switch -c chore/13-import-frontend

git remote add old https://github.com/<username>/<repo-lama>.git
git fetch old
# ganti "main" kalau branch utama repo lama namanya lain (mis. master)
git merge -s ours --no-commit --allow-unrelated-histories old/main
git read-tree --prefix=frontend/ -u old/main
git commit -m "chore: import frontend from <repo-lama> with history"

git push -u origin chore/13-import-frontend
```

Buka PR dengan `Refs #13` (bukan `Closes`, karena issue-nya belum selesai sampai langkah d). Saat merge, pilih **Create a merge commit**, bukan squash. Squash akan membuang riwayat commit lama.

Setelah impor, **berhenti commit di repo lama**. Kalau terlanjur ada commit baru di sana, tarik dengan:

```bash
git fetch old
git merge -X subtree=frontend/ old/main
```

Kalau semua sudah pindah, hapus remote-nya: `git remote remove old`.

### c. Cadangan: salin tanpa riwayat

Salin isi repo lama ke `frontend/` (atau `backend/`) **tanpa** `.git/`, `node_modules/`, `dist/`, dan `.env`. Lalu commit `chore: import frontend from <repo-lama> (without history)` dan buka PR seperti biasa (squash boleh).

### d. Lengkapi di PR yang sama

- [ ] `README.md` di dalam folder: cara install, run, dan test.
- [ ] `.env.example` berisi semua variable dari api-notes §8, tanpa nilai rahasia.
- [ ] Script di `package.json`: FE `dev` dan `build`; BE `dev` dan `start` (plus `test` kalau ada).
- [ ] Dari clone baru, `npm install` lalu `npm run dev` jalan.

Khusus BE:

- **Tabel sudah ada di Neon** (`db/migrations/001_init.sql`). Kode BE memakai tabel itu apa adanya. Matikan `sequelize.sync()`, `prisma migrate`/`db push`, atau auto-migrate lain. Role `app_rw` memang tidak bisa membuat atau mengubah tabel.
- Perlu ubah skema? Buat file baru dengan nomor berikutnya (`db/migrations/004_<ringkas>.sql`) lewat PR. Fadhil yang menjalankannya di Neon.
- Daftarkan route `/orders/options` dan `/orders/import/template` **sebelum** `/orders/:id` di Express. Kalau terbalik, `/orders/options` tertangkap sebagai `:id`.

Setelah PR di-merge, rapikan repo lama:

1. Kalau repo lama **publik**, jadikan Private dulu: Settings → General → Danger Zone → Change visibility.
2. Archive: Settings → General → Danger Zone → **Archive this repository**.

Mulai sekarang semua kerja di repo ini.

## 3. Kerja paralel tanpa tunnel

FE tidak perlu menunggu laptop BE menyala, dan BE tidak perlu menunggu layanan AI. Mock memakai **Prism versi 5.14.2**. Versi terbarunya butuh Node 24, jadi versinya selalu ditulis.

### FE sehari-hari: mock dari kontrak

Terminal 1, dari root repo (biarkan tetap jalan):

```bash
npx @stoplight/prism-cli@5.14.2 mock docs/api/backend.openapi.yaml     # http://127.0.0.1:4010
```

`frontend/.env`:

```
VITE_API_BASE_URL=http://127.0.0.1:4010
```

Catatan mock:

- Mock membalas dengan contoh dari YAML. Datanya tidak tersimpan (POST tidak benar-benar menambah data), jadi mock dipakai untuk membangun tampilan.
- Mock **memeriksa token**: semua endpoint selain `/auth/login` dan `/health` membalas 401 tanpa header `Authorization: Bearer ...`. Login dulu ke mock; token apa pun diterima.
- Di kode, tulis path tanpa `/api/v1` (mis. `/orders`). Prefix `/api/v1` hanya ada di `VITE_API_BASE_URL` untuk BE asli.
- Untuk menguji tampilan error, kirim header `Prefer: code=404` (atau kode lain yang ada di kontrak), misalnya sementara di config Axios. Request-nya tetap harus valid menurut kontrak (mis. `id` berformat UUID); kalau tidak, mock membalas 422 lebih dulu.
- Setelah mengubah `.env`, matikan lalu jalankan lagi `npm run dev`.

### BE sehari-hari: jalan lokal, layanan AI di-mock

Terminal 1, dari root repo:

```bash
npx @stoplight/prism-cli@5.14.2 mock -p 4011 docs/api/ai-service.openapi.yaml   # http://127.0.0.1:4011
```

`backend/.env` untuk lokal:

```
PORT=3000
DATABASE_URL=<branch dev, minta ke Fadhil (lead)>
JWT_SECRET=<buat sendiri, lihat bagian 4>
JWT_EXPIRES_IN=8h
AI_SERVICE_URL=http://127.0.0.1:4011
AI_SERVICE_KEY=isi-bebas-untuk-mock
CORS_ORIGIN=http://localhost:5173
FORECAST_DATA_SOURCE=all
ALLOW_DUMMY_SEED=true
```

`DATABASE_URL` untuk lokal mengarah ke **branch `dev`** database Neon (salinan terpisah). Data uji coba (impor, hapus) tidak mengganggu data demo dan data yang dibaca tim DS.

Dua baris terakhir **hanya untuk lokal/dev**: mengizinkan `npm run seed-dummy` mengisi data dummy dan memakai dummy untuk menguji prediksi. Di host produksi keduanya tidak di-set (default `FORECAST_DATA_SOURCE=real`), karena database produksi hanya berisi data asli ([api-notes §7](api/api-notes.md#aturan-data-dummy-hasil-mentoring)).

Akun admin ada di tabel `admins` (sejak kontrak 0.2.0), bukan di `.env`. Untuk login lokal, jalankan sekali di folder `backend/`: `npm run reset-password`. Skrip menampilkan password sementara; login dengan itu, lalu buat password sendiri di halaman "Buat password baru". Aturan lengkap: [api-notes §1](api/api-notes.md#akun-admin-dan-password-sejak-020).

Untuk mencoba layanan AI yang asli: `AI_SERVICE_URL=https://a26-cs176-ai.vercel.app`, dan `AI_SERVICE_KEY` diminta ke Fadhil (lead).

### Integrasi: FE ke BE asli

Karena FE dan BE ada di repo yang sama, siapa pun bisa menjalankan keduanya di laptopnya sendiri. Butuh `backend/.env` (lihat di atas) dan dua terminal, masing-masing dibuka dari root repo:

Terminal 1, back-end:

```bash
cd backend
npm install
npm run dev          # http://localhost:3000/api/v1
```

Terminal 2, front-end:

```bash
cd frontend
npm install
npm run dev          # http://localhost:5173
```

`frontend/.env`:

```
VITE_API_BASE_URL=http://localhost:3000/api/v1
```

### Nanti: staging

Setelah host BE dipilih (#11), BE ter-deploy otomatis dari `main`. FE tinggal mengarahkan `VITE_API_BASE_URL` ke URL staging. Untuk FE di Vercel, baca juga [`CONTRIBUTING.md`](../CONTRIBUTING.md) bagian 6 (batas Vercel gratis).

## 4. Rahasia

| Variable | Siapa | Dari mana |
|---|---|---|
| `DATABASE_URL` (branch `dev`) | BE; FE kalau menjalankan BE sendiri | Fadhil (lead), lewat chat pribadi WhatsApp |
| `AI_SERVICE_KEY` | BE | Fadhil (lead), hanya untuk layanan AI asli. Untuk mock, isi bebas |
| `JWT_SECRET` | BE | Buat sendiri (perintah di bawah) |
| `VITE_API_BASE_URL` | FE | Bukan rahasia |

Membuat `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Password admin tidak lagi lewat `.env`: pakai `npm run reset-password` (bagian 3). Password sementara yang muncul di terminal jangan dikirim ke grup.

Semua variable `VITE_*` ikut ter-bundle ke browser dan bisa dibaca siapa saja. **Jangan pernah menaruh rahasia di variable `VITE_*`.**

## 5. Urutan pengerjaan

**BE (Dwi Arbi)**

| Urutan | Issue | Catatan |
|---|---|---|
| 1 | #20 Pindahkan kode BE | Dasar untuk semua issue BE berikutnya |
| 2 | #5 Auth admin | FE butuh login paling awal |
| 3 | #6 CRUD pesanan | Butuh `DATABASE_URL` branch `dev` (#18) |
| 4 | #7 Impor CSV/XLSX | |
| 5 | #8 Dashboard | Definisi metrik dari Insiroh (api-notes §4, #21) |
| 6 | #9 Prediksi | Panggil layanan AI `/forecast` |
| 7 | #10 Ringkasan | Panggil layanan AI `/summary`, siapkan template cadangan |
| paralel | #11 Host BE | Bisa dikerjakan setelah #20 |

**FE (Najwa)**

| Urutan | Issue | Catatan |
|---|---|---|
| 1 | #13 Pindahkan kode FE + deploy Vercel | Baca batas Vercel gratis di CONTRIBUTING bagian 6 |
| 2 | #12 Sinkron dengan kontrak | Checklist api-notes §9 |

Kalau ada yang tidak jelas di kontrak, tanya di issue terkait atau tambahkan ke #21, supaya jawabannya tercatat.
