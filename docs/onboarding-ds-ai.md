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
| [`api/api-notes.md`](api/api-notes.md) §7 | Kolom `monthly_series.csv` dan pembagian data latih/uji |
| [`api/api-notes.md`](api/api-notes.md) §10 dan issue #21 | Keputusan yang masih terbuka, banyak yang milik DS |
| [`templates/template-impor-pesanan.csv`](templates/template-impor-pesanan.csv) | Header file yang bisa diimpor ke aplikasi |

### b. Alur data

```
foto nota (Drive privat)
  → transkripsi (Google Sheet privat)                      Fadil D., #16
  → data-science/data/processed/orders_real_*.csv          di-commit, tanpa nama/harga
dummy 36 bulan
  → data-science/data/processed/orders_dummy.csv           Insiroh, #17
file processed
  → diimpor ke aplikasi (halaman impor, dataSource real/dummy)
  → database Neon → dashboard
file processed
  → 05_timeseries → data-science/data/processed/monthly_series.csv → Iqbal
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
| Insiroh | Keputusan DS di #21 (metrik, `Tidak Diketahui`, slug, rentang dummy) → #17 dummy + `monthly_series.csv` **versi awal secepatnya** → kamus data | Iqbal menunggu `monthly_series.csv` untuk melatih model |
| Keduanya | Setelah BE #8 selesai: cocokkan angka dashboard dengan notebook | Skenario uji Dashboard |

## 3. AI (Iqbal)

### a. Baca dulu

| File | Isi |
|---|---|
| [`../ai-service/README.md`](../ai-service/README.md) | Cara menjalankan, layout, deploy, kebijakan file model |
| [`api/ai-service.openapi.yaml`](api/ai-service.openapi.yaml) | Kontrak `/forecast` (input riwayat bulanan, output titik + rentang) |
| [`api/api-notes.md`](api/api-notes.md) §5, §7 | Aturan prediksi dan dataset |
| [`../ai-service/app/forecasting.py`](../ai-service/app/forecasting.py) | Interface `Forecaster` dan `StubForecaster` yang harus diganti |
| Issue #14, #21 bagian Model | Kriteria selesai dan keputusan yang masih terbuka |

### b. Jalankan dan tes

Setelah setup di bagian 1 (dari folder `ai-service`, venv aktif), isi `.env` dengan `AI_SERVICE_KEY=dev-local` (untuk lokal isi bebas). Lalu:

```bash
python -m uvicorn app.main:app --reload    # Swagger: http://localhost:8000/docs
python -m pytest -q                        # semua test kontrak harus lulus
```

### c. Dari training sampai produksi

1. **Training** di `ai-service/training/` (notebook + `requirements-train.txt` berisi `tensorflow`, `tf2onnx`, dll). Colab dengan GPU boleh. Folder ini tidak ikut ter-deploy.
2. **Data**: `data-science/data/processed/monthly_series.csv` dari Insiroh (#17). Sebelum file itu ada, mulai dari baseline naif dan pipeline dengan data dummy kecil yang formatnya sama (api-notes §7).
3. **Ekspor** model terpilih ke ONNX:
   - `ai-service/models/forecaster.onnx`: model inferensi, **di-commit** (deploy diambil dari isi repo, jadi file model harus ada di repo).
   - `ai-service/models/forecaster.json`: konstanta normalisasi, kuantil residual untuk rentang, nama dan versi model. **Di-commit.**
   - Checkpoint training (`.keras`, `.h5`) **tidak** di-commit (sudah di-ignore). Simpan di Google Drive.
4. **Runtime**: di `ai-service/requirements.txt` cukup tambah `numpy` dan `onnxruntime`. **Jangan** masukkan `tensorflow`; bundle Vercel dibatasi 500 MB.
5. **Kode**: ganti `StubForecaster` di `app/forecasting.py`. `MODEL_PATH` (di `app/config.py`) belum dipakai kode mana pun; beri default `models/forecaster.onnx`. Perilaku yang diharapkan:
   - file model tidak ada dan `MODEL_PATH` kosong → tetap pakai stub, supaya test dan dev orang lain tetap jalan;
   - `MODEL_PATH` diisi tapi gagal dimuat → `/health` membalas `status: degraded`, `model_loaded: false`, dan `/forecast` membalas 503 `MODEL_NOT_LOADED` (keduanya sudah ada di kontrak).
6. **Hasil evaluasi**: isi tabel MAE/RMSE di `ai-service/README.md`.
7. **Deploy**: otomatis lewat GitHub Actions. PR-mu dapat preview, dan setelah di-merge langsung ke production ([CONTRIBUTING](../CONTRIBUTING.md) bagian 6).

### d. Urutan pengerjaan

| Urutan | Issue | Catatan |
|---|---|---|
| 1 | #14 baseline + pipeline evaluasi | Bisa mulai sekarang dengan data dummy kecil |
| 2 | #21 bagian Model | Putuskan data validasi dan normalisasi |
| 3 | #14 LSTM vs GRU, ekspor ONNX, ganti stub | Butuh `monthly_series.csv` dari Insiroh (#17) |
| paralel | Kontak admin UMKM | Teruskan pertanyaan dari DS (api-notes §10) |
