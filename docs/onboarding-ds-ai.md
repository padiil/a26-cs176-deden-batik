# Onboarding tim DS dan AI

Untuk Fadil D. dan Insiroh (data science) serta Iqbal (AI). Semua kode, notebook, dan dataset bersih capstone dikumpulkan di repo ini. Di akhir proyek, repo inilah yang diunduh sebagai ZIP dan dikirim lewat form Project Brief.

Sebelum mulai, selesaikan dulu [`CONTRIBUTING.md`](../CONTRIBUTING.md) bagian 1 dan 2: Git Bash, Python 3.12, identitas git, undangan, dan clone. Semua perintah di bawah dijalankan di **Git Bash**, dari folder hasil clone (`a26-cs176-deden-batik`), kecuali disebut lain.

Lebih nyaman di Google Colab? Boleh. Lihat [bagian 2c](#c-notebook-dan-git).

## 1. Setup Python

Tiap folder punya environment sendiri: DS di `data-science/`, AI di `ai-service/`.

```bash
cd data-science                         # Iqbal: cd ai-service
py -3.12 -m venv .venv                  # Linux/Mac: python3.12 -m venv .venv
source .venv/Scripts/activate           # Linux/Mac: source .venv/bin/activate
python -m pip install -r requirements.txt   # Iqbal: requirements-dev.txt
cp .env.example .env
```

- Setiap membuka terminal baru, aktifkan lagi dengan `source .venv/Scripts/activate`. Tanda aktif: `(.venv)` di awal baris.
- Edit `.env` lewat VS Code. Pastikan namanya persis `.env`, bukan `.env.txt` (Notepad suka menambah `.txt`).
- Folder `.venv/` dan file `.env` tidak ikut ke git.
- Notebook di VS Code: buka file `.ipynb` → **Select Kernel** (kanan atas) → pilih `.venv`.

## 2. Data science (Fadil D., Insiroh)

### a. Baca dulu

| File | Isi |
|---|---|
| [`../data-science/README.md`](../data-science/README.md) | Layout notebook, sumber data, privasi, format file |
| [`api/api-notes.md`](api/api-notes.md) §4 | Definisi metrik dashboard. Angka notebook harus sama dengan dashboard |
| [`api/api-notes.md`](api/api-notes.md) §5 | Series prediksi (top 5 motif + `lainnya` + `total`) dan aturan slug |
| [`api/api-notes.md`](api/api-notes.md) §5, §7 | Kalender musiman; kolom `monthly_series.csv`/`weekly_series.csv`, fitur waktu, **aturan data dummy**, pembagian latih/uji |
| [`api/api-notes.md`](api/api-notes.md) §10 dan issue #21 | Keputusan yang masih terbuka, banyak yang milik DS |
| [`templates/template-impor-pesanan.csv`](templates/template-impor-pesanan.csv) | Header file yang bisa diimpor ke aplikasi |

### b. Alur data

```
foto nota (Drive privat)
  → transkripsi (Google Sheet privat)                      Fadil D., #16
  → data-science/data/processed/orders_real_*.csv          di-commit, tanpa nama/harga
dummy (pola mengikuti data asli, jumlah ≤ data asli; hanya untuk uji pipeline)
  → data-science/data/processed/orders_dummy.csv           Insiroh, #17
orders_real_*.csv
  → diimpor ke aplikasi (halaman impor) → database Neon main → dashboard + prediksi
orders_dummy.csv
  → hanya database dev (npm run seed-dummy), TIDAK ke Neon main
file processed
  → 05_timeseries → monthly_series.csv + weekly_series.csv → Iqbal
```

- **Database masih kosong** sampai fitur impor (#7) selesai. Sampai saat itu, kerjakan semuanya dari CSV di `data/processed/`.
- Setelah #7 selesai, file processed diimpor lewat aplikasi oleh Dwi Arbi atau Fadhil (lead), karena role DS hanya bisa membaca.
- Untuk mengecek isi database, pakai connection string `ds_readonly` (dari Fadhil lewat chat pribadi, #18):
  ```sql
  SELECT data_source, count(*) FROM orders GROUP BY 1;
  ```

### c. Notebook dan git

- **Satu notebook, satu pemilik.** File `.ipynb` yang diedit dua orang sekaligus hampir pasti konflik dan susah digabung. Pembagiannya ada di [`../data-science/README.md`](../data-science/README.md).
- **Notebook yang membaca data mentah** (`01a`, `02`, `03`): jalankan **Clear All Outputs** sebelum commit, supaya tabel berisi nama pelanggan atau harga tidak ikut. Notebook `04` dan `05` yang hanya membaca `data/processed/` boleh menyimpan output grafik.
  - VS Code: tombol **Clear All Outputs** di toolbar notebook.
  - Jupyter: Edit → Clear All Outputs.
  - Colab: Edit → Clear all outputs.
- Commit file per nama, jangan `git add .`:
  ```bash
  git add data-science/notebooks/03_cleaning.ipynb data-science/data/processed/orders_real_2026-06.csv
  ```

**Kalau kerja di Google Colab:**

1. Buat branch dulu di GitHub: halaman repo → tombol branch `main` (kiri atas) → ketik nama branch (mis. `feat/16-transkripsi-nota`) → **Create branch**.
2. Buka notebook: Colab → File → Open notebook → tab **GitHub** → centang **Include private repos** → izinkan akses → pilih repo dan branch-mu.
3. Simpan ke GitHub: File → **Save a copy in GitHub** → pilih branch-mu (**bukan `main`**) → isi pesan commit.
4. Connection string disimpan di panel **Secrets** (ikon kunci di kiri), tidak ditulis di sel:
   ```python
   import os
   from google.colab import userdata
   os.environ["DATABASE_URL_READONLY"] = userdata.get("DATABASE_URL_READONLY")
   ```
5. Data mentah: unggah ke sesi Colab atau mount Drive privat. Jangan pernah masukkan ke repo.

Alternatif tanpa Colab-GitHub: unduh `.ipynb`, lalu di GitHub buka branch-mu → **Add file → Upload files**.

Setelah itu buka PR seperti biasa ([CONTRIBUTING](../CONTRIBUTING.md) bagian 3 langkah 5).

### d. Urutan pengerjaan

| Orang | Urutan | Catatan |
|---|---|---|
| Fadil D. | #16 transkripsi nota Juni + daftar pertanyaan untuk admin → `02_assessing` → `03_cleaning` → `orders_real_*.csv` | Pertanyaan ke admin UMKM dikirim lewat Iqbal (PIC); jawabannya dicatat di api-notes §10 |
| Insiroh | Keputusan DS di #21 (metrik, `Tidak Diketahui`, slug) → #17 `seasonal_events.csv` + dummy (aturan api-notes §7) + `monthly_series.csv`/`weekly_series.csv` **versi awal secepatnya** → kamus data | Iqbal menunggu file series untuk membangun pipeline |
| Keduanya | Setelah BE #8 selesai: cocokkan angka dashboard dengan notebook | Skenario uji Dashboard |

## 3. AI (Iqbal)

### a. Baca dulu

| File | Isi |
|---|---|
| [`../ai-service/README.md`](../ai-service/README.md) | Cara menjalankan, layout, deploy, kebijakan file model |
| [`api/ai-service.openapi.yaml`](api/ai-service.openapi.yaml) | Kontrak `/forecast` (input riwayat bulanan atau mingguan, output titik + rentang) |
| [`api/api-notes.md`](api/api-notes.md) §5, §7 | Aturan prediksi dan dataset |
| [`../ai-service/app/forecasting.py`](../ai-service/app/forecasting.py) | Interface `Forecaster` dan `StubForecaster` yang harus diganti |
| Issue #14, #21 bagian Model | Kriteria selesai dan keputusan yang masih terbuka |

### b. Jalankan dan tes

Setelah setup di bagian 1 (dari folder `ai-service`, venv aktif), isi `.env` dengan `AI_SERVICE_KEY=dev-local` (untuk lokal isi bebas). Lalu:

```bash
python -m uvicorn app.main:app --reload    # Swagger: http://localhost:8000/docs
python -m pytest -q                        # semua test kontrak harus lulus
```

### c. Dari eksperimen sampai produksi

Hasil mentoring DS 12 Des mengubah rencana awal (LSTM/GRU + ONNX). Detail di [api-notes §5 dan §7](api/api-notes.md).

1. **Data asli dulu.** 80% pekerjaan ML ada di data. Data asli baru 1 minggu; bantu Fadil D. dan teruskan pertanyaan ke UMKM (nota bulan lain, bulan-bulan ramai: api-notes §10 no. 4 dan 7).
2. **Eksperimen** di `ai-service/training/` (notebook + `requirements-train.txt`). Bandingkan **minimal 2 model** dengan metrik yang sama (playbook): baseline naif vs model sederhana dengan fitur waktu. Bulanan dan mingguan.
3. **Evaluasi di data asli** (rolling-origin). Dummy hanya untuk memastikan pipeline jalan, tidak untuk memilih model.
4. **Kode produksi**: ganti `StubForecaster` di `app/forecasting.py`. `predict` **melatih model pada `series.history` lalu memprediksi**, di setiap request. Tidak ada file bobot; setiap refresh BE = retrain (permintaan mentor).
5. **Runtime**: dependensi kecil di `ai-service/requirements.txt` (mis. `numpy`, `pandas`, `scikit-learn` atau `statsmodels`). **Jangan** `tensorflow`; bundle Vercel dibatasi 500 MB.
6. **Hasil evaluasi**: isi tabel di `ai-service/README.md`, termasuk daftar fitur yang dipakai dan alasannya (mentor menanyakan ini).
7. **Submission**: simpan snapshot model hasil notebook (`.pkl`/`.joblib`) di Google Drive, bagikan ke `capstone@student.devacademy.id`, tautkan di README (#30).
8. **Deploy**: otomatis lewat GitHub Actions. PR-mu dapat preview, dan setelah di-merge langsung ke production ([CONTRIBUTING](../CONTRIBUTING.md) bagian 6).

### d. Urutan pengerjaan

| Urutan | Issue | Catatan |
|---|---|---|
| 1 | #14 baseline + pipeline evaluasi (bulanan dan mingguan) | Bisa mulai sekarang dengan dummy kecil, khusus uji pipeline |
| 2 | Kontak admin UMKM | Minta nota bulan lain + bulan ramai (api-notes §10 no. 4 dan 7). Paling menentukan |
| 3 | #14 model sederhana + fitur waktu, ganti stub | Evaluasi di data asli begitu datanya ada |
| paralel | Kontak admin UMKM | Teruskan pertanyaan dari DS (api-notes §10) |
