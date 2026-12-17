# Data Science — Deden Batik (A26-CS176)

Pemilik: Fadil Darmawan (Fadil D.) dan Insiroh Amaliana.

Isi folder ini: notebook data wrangling (gathering → assessing → cleaning), analisis pola permintaan, kamus data, kalender musiman, dan dataset deret waktu bulanan + mingguan untuk model prediksi.

> **Hasil mentoring DS 12 Des:** 80% pekerjaan ML ada di data. Prediksi produksi hanya dari data asli; dummy hanya untuk uji pipeline, polanya mengikuti data asli, dan jumlahnya tidak melebihi data asli. Prioritas pertama: dapatkan nota bulan lain dan daftar bulan ramai dari UMKM. Aturan lengkap: [api-notes §7](../docs/api/api-notes.md).

**Baru masuk?** Mulai dari [`../docs/onboarding-ds-ai.md`](../docs/onboarding-ds-ai.md): setup Python, notebook dan git (termasuk Colab), dan urutan kerja.

## Setup

```bash
cd data-science
py -3.12 -m venv .venv                  # Linux/Mac: python3.12 -m venv .venv
source .venv/Scripts/activate           # Linux/Mac: source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env                    # isi connection string ds_readonly (dari Fadhil, lead)
```

## Layout dan pemilik notebook

Satu notebook dipegang satu orang supaya tidak konflik di git.

| Notebook | Isi | Pemilik | Baca data mentah? |
|---|---|---|---|
| `notebooks/01a_transkripsi_nota.ipynb` | Membaca hasil transkripsi nota (dari Sheet privat) | Fadil D. | Ya → clear output sebelum commit |
| `notebooks/01b_dummy.ipynb` | Membuat data dummy untuk uji pipeline (pola dari data asli, jumlah ≤ data asli) | Insiroh | Tidak |
| `notebooks/02_assessing.ipynb` | Kualitas, struktur, kecocokan dengan pertanyaan bisnis | Fadil D. | Ya → clear output |
| `notebooks/03_cleaning.ipynb` | Nama motif dan kota baku, duplikat, nilai kosong | Fadil D. | Ya → clear output |
| `notebooks/04a_analysis_*.ipynb`, `04b_analysis_*.ipynb` | Menjawab pertanyaan bisnis + rekomendasi. Satu file per orang | Keduanya | Tidak |
| `notebooks/05_timeseries.ipynb` | Membuat `monthly_series.csv` dan `weekly_series.csv` untuk tim AI | Insiroh | Tidak |
| `data/processed/seasonal_events.csv` | Kalender musiman (Ramadan, Idul Fitri, tahun ajaran baru, Hari Batik Nasional, akhir tahun, bulan ramai dari UMKM) | Insiroh | — |
| `data-dictionary.md` | Kamus data: arti tiap kolom, nilai yang boleh, sumber | Insiroh | — |

```
data/
  processed/     data bersih (di-commit): tanpa harga, tanpa nama/kontak pelanggan
  raw/           TIDAK di-commit (di-ignore git)
  interim/       TIDAK di-commit (di-ignore git)
```

## Pertanyaan bisnis

Project Plan menugaskan DS merumuskan pertanyaan bisnis, tapi daftarnya belum ditulis. Usulan awal di bawah diturunkan dari tujuan Project Plan (motif terbanyak, asal pelanggan, tren). **Finalkan lewat PR yang mengubah bagian ini**, lalu tiap pertanyaan dijawab di notebook `04`:

1. Motif apa yang paling banyak dipesan (dalam potong), dan apakah urutannya berubah dari waktu ke waktu?
2. Dari daerah mana pelanggan paling banyak memesan, dan motif apa yang diminati di tiap daerah?
3. Bagaimana tren jumlah pesanan per bulan dan per minggu, dan musim apa yang paling ramai (Lebaran, tahun ajaran baru, Hari Batik Nasional, akhir tahun)?
4. Berapa perkiraan permintaan 1–3 bulan atau 1–4 minggu ke depan untuk motif teratas, dan seberapa yakin perkiraan itu?
5. Apa yang sebaiknya dilakukan pemilik toko (stok, produksi, promosi) berdasarkan jawaban 1–4? Jawaban ini jadi dasar aturan rekomendasi (api-notes §6).

## Sumber data

| Sumber | Isi | Status |
|---|---|---|
| Real | Nota tulisan tangan dari admin UMKM, dikirim lewat WhatsApp, ditranskripsi manual | Baru 8–12 Juni 2026 (5 nota, 40 baris, 1 minggu). Bulan lain dan bulan ramai sudah/harus diminta (#16) |
| Dummy | Pesanan buatan untuk uji pipeline, pola dari data asli | Belum dibuat (#17). Tidak masuk database produksi |

Data dummy tidak pernah ditampilkan seolah data asli UMKM (aturan playbook). Setiap baris di setiap output membawa kolom `data_source` (`real` atau `dummy`).

## Format file di `data/processed/`

Pakai header yang sama dengan [template impor](../docs/templates/template-impor-pesanan.csv), ditambah kolom `data_source`, supaya file bisa langsung diimpor ke aplikasi:

```
tanggal,motif,warna,jumlah,asal_pelanggan,no_nota,data_source
2024-03-12,Ondel,Oren Gold,100,Bandung,D-0312-1,dummy
```

- `tanggal` format `YYYY-MM-DD`; `jumlah` dalam potong (bilangan bulat > 0).
- Nama file: `orders_real_<periode>.csv` dan `orders_dummy.csv`. Real dan dummy **selalu file terpisah**. Hanya file real yang diimpor ke database produksi; file dummy hanya untuk database dev (lewat skrip BE).
- Nama motif dan kota memakai daftar baku dari `03_cleaning` (dicatat di kamus data).
- `monthly_series.csv` dan `weekly_series.csv` punya format sendiri: [api-notes §7](../docs/api/api-notes.md) (kolom, fitur waktu, pembagian latih/uji). Aturan series dan slug: [api-notes §5](../docs/api/api-notes.md).

## Privasi

- Foto nota dan transkripsi mentah (nama pelanggan, harga, rekening, nomor HP):
  - **tidak di-commit**;
  - **tidak diunggah** ke ChatGPT, Gemini, atau OCR online;
  - disimpan di folder Drive **privat tim DS**, yang terpisah dari folder model yang dibagikan ke Dicoding.
- Transkripsi dikerjakan di Google Sheet privat dengan kolom: tanggal, no nota, motif, warna, jumlah, nama pelanggan, kota (kalau ada), harga. Kolom nama dan harga **dibuang** sebelum data masuk `data/processed/`.
- `data/processed/` dan database hanya berisi: tanggal, motif, warna, jumlah, kota pelanggan, nomor nota, sumber data.
- Notebook yang membaca data mentah: **Clear All Outputs** sebelum commit.
- Jangan `git add .` di folder ini; tambahkan file per nama.
- Git otomatis mengabaikan semua file di `data/` kecuali `data/processed/`, serta semua gambar (`.jpg`, `.jpeg`, `.png`, `.heic`) dan Excel (`.xlsx`, `.xls`) di folder ini. Grafik cukup tampil di output notebook `04`/`05`.

## Membaca dari database bersama

Database **masih kosong** sampai fitur impor (#7) selesai. Sampai saat itu, kerjakan dari CSV di `data/processed/`. Setelah itu, file processed diimpor lewat aplikasi oleh Dwi Arbi atau Fadhil (lead).

Pakai role baca-saja (`ds_readonly`). Role ini bisa `SELECT` tapi tidak bisa mengubah apa pun. Connection string-nya dari Fadhil (lead) lewat chat pribadi (#18).

```python
import os
import pandas as pd
from sqlalchemy import create_engine
from dotenv import load_dotenv

load_dotenv()
engine = create_engine(os.environ["DATABASE_URL_READONLY"].replace("postgresql://", "postgresql+psycopg://", 1))
orders = pd.read_sql("SELECT * FROM orders ORDER BY order_date", engine)
```

Di Colab, simpan connection string di panel **Secrets** (cara di [onboarding](../docs/onboarding-ds-ai.md#c-notebook-dan-git)), jangan ditulis di sel.

## Kesepakatan dengan tim lain

- **Kolom pesanan** mengikuti skema `Order` di [`../docs/api/backend.openapi.yaml`](../docs/api/backend.openapi.yaml) (di API namanya camelCase: `orderDate`, `customerCity`; di database snake_case: `order_date`, `customer_city`).
- **Metrik dashboard** (arti "jumlah pesanan", "motif terbanyak", `share`): [api-notes §4](../docs/api/api-notes.md). Angka dashboard harus sama dengan notebook untuk periode yang sama.
- **Dataset deret waktu** `monthly_series.csv`, `weekly_series.csv`: api-notes §5 (series, slug, kalender musiman) dan §7 (kolom, fitur waktu, aturan dummy, split).
- **Keputusan yang belum final** (Tidak Diketahui, slug, rentang dummy, pembulatan `share`): #21.

## Pertanyaan untuk admin UMKM

Daftar pertanyaan dan jawabannya dicatat di [api-notes §10](../docs/api/api-notes.md). Pertanyaan dikirim ke admin oleh **Iqbal (PIC)**, bukan langsung oleh DS, supaya admin hanya dihubungi satu orang.
