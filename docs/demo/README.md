# Paket demo ke UMKM (#24) dan data uji (#23)

Dipakai untuk uji coba bersama PIC Galeri Batik Tasik Deden dan untuk pengujian internal. Acuan: Playbook Tahap 5 → Proses Presentasi kepada UMKM.

## Data yang dipakai

| File | Isi | Dipakai untuk |
|---|---|---|
| [`contoh-impor-dummy-12-bulan.csv`](contoh-impor-dummy-12-bulan.csv) | 1.099 baris pesanan **contoh (dummy)**, Juni 2025 – Mei 2026 | Mengisi database **dev/demo** supaya dashboard, prediksi, dan ringkasan punya isi |
| [`contoh-impor-dengan-kesalahan.csv`](contoh-impor-dengan-kesalahan.csv) | 7 baris: 2 valid, 5 sengaja salah (kolom `keterangan` menjelaskan tiap baris) | Uji impor: baris salah dilewati dengan nomor baris yang benar |
| Nota asli 8–12 Juni 2026 | 40 baris, belum ada asal pelanggan | **Tidak** diimpor ke demo. Dipakai PIC untuk mencoba input manual 1–2 pesanan |

- Semua baris dummy berlabel `DATA CONTOH (DUMMY)` dan nomor nota `DUMMY-xxxx`. Pola motif, warna, dan jumlah diambil dari nota asli; tanggal, kota, dan volume dikarang. Dibuat ulang dengan `python docs/demo/make_demo_files.py`.
- **Dummy hanya masuk database dev** (Neon branch `dev`), tidak pernah ke `main` (api-notes §7 aturan 5). Back-end dev memakai `FORECAST_DATA_SOURCE=all` supaya grafik prediksi muncul dari data contoh.
- **Impor file contoh selalu dengan sumber data `dummy`** (`dataSource=dummy` di `POST /orders/import`). Default-nya `real`; kalau lupa, baris contoh tercatat sebagai data asli. Hapus dengan `DELETE FROM orders WHERE note_ref LIKE 'DUMMY-%'` lalu impor ulang.
- Di produksi, prediksi menampilkan "Data belum cukup" karena data asli baru 1 minggu. Itu perilaku yang benar dan dijelaskan ke PIC.

Hasil yang diharapkan untuk file kesalahan: `imported` = 2, `skipped` = 5, error di baris 3 (tanggal), 4 (jumlah 0), 5 (motif kosong), 7 (jumlah negatif), 8 (asal pelanggan kosong). Baris 6 valid: `02/06/2026` dan `100 pt` → 100.

## Lingkungan demo

| Bagian | Alamat | Catatan |
|---|---|---|
| Back-end | https://a26-cs176-api.vercel.app (Swagger: `/api-docs`) | Neon branch `dev`, database `deden_batik_demo`, sudah berisi 1.099 baris contoh (`dummy`) |
| Layanan AI | https://a26-cs176-ai.vercel.app/health | Naik ke model ridge + Gemini setelah #34, #36, #35 di-merge |
| Front-end | belum ada | Menunggu repo FE (#13) |

Akun `admin` demo dipegang Fadhil (password manager), tidak ditulis di repo atau grup.

## Persiapan (H-1)

- [ ] Jadwal, kanal (disarankan offline di toko), dan perangkat dikonfirmasi dengan PIC lewat Iqbal
- [ ] URL demo (FE dev) dibuka dari laptop **dan** HP; login akun demo berhasil
- [ ] Database dev berisi `contoh-impor-dummy-12-bulan.csv`; dashboard, prediksi bulanan/mingguan, dan ringkasan tampil
- [ ] `/health` layanan AI: `model_loaded: true`, `gemini_configured: true`
- [ ] Cadangan kalau internet/server bermasalah: rekaman layar alur lengkap + screenshot tiap halaman di Drive tim
- [ ] Formulir catatan feedback (tabel di bawah) disiapkan pencatat
- [ ] Akun demo dibagikan lewat chat pribadi, bukan grup, bukan dokumen

## Peran

| Peran | Siapa | Tugas |
|---|---|---|
| Pembuka dan penutup | Iqbal (penghubung PIC) | Perkenalan, tujuan sesi, penjelasan final survey 24–31 Des |
| Konteks masalah | Fadhil | Masalah yang diangkat, bahwa ini prototipe/MVP, data contoh vs asli |
| Demo alur utama | Najwa | Menjalankan aplikasi, lalu memandu PIC mencoba sendiri |
| Pertanyaan teknis | Dwi (BE), Fadhil (AI) | Menjawab pertanyaan data, prediksi, ringkasan |
| Pencatat | Fadil D., Insiroh | Mencatat observasi dan feedback ke tabel, ambil foto/screenshot sesi |

## Alur sesi (± 40 menit)

1. **Pembuka (3 menit).** Tujuan: mencoba alur utama dan minta masukan. Sampaikan: ini prototipe, data yang tampil adalah **data contoh**, bukan penjualan toko.
2. **Masalah (3 menit).** Sekarang pesanan dicatat di buku; motif laris, asal pembeli, dan perkiraan bulan depan bergantung ingatan.
3. **Demo satu alur utama (10 menit), tanpa pindah ke fitur lain dulu:**
   1. Login sebagai admin.
   2. **Dashboard**: total pesanan, motif terlaris, asal kota, tren bulanan dengan musim yang di-highlight.
   3. **Prediksi**: pilih Bulanan, lalu Mingguan. Jelaskan garis putus-putus = perkiraan dan area = rentang kemungkinan.
   4. **Ringkasan**: buat ringkasan periode terakhir; tunjukkan rekomendasi dan label data contoh.
   5. **Riwayat pesanan**: cari motif, filter kota dan tanggal.
4. **PIC mencoba sendiri (12 menit).** Admin memasukkan 1–2 pesanan dari nota asli (tanpa nama pembeli), lalu melihat dashboard berubah. Pencatat mengamati: langkah yang membingungkan, yang terlewat, hasil yang tidak sesuai, pertanyaan.
5. **Impor (3 menit, opsional).** Unggah `contoh-impor-dengan-kesalahan.csv`; tunjukkan pesan baris yang ditolak.
6. **Keterbatasan (3 menit), disampaikan terbuka:**
   - Prediksi baru bisa dipakai setelah ada riwayat nota asli minimal 6 bulan / 12 minggu; angka akurasi model saat ini dari data contoh.
   - Kalender musim belum memuat Ramadan/Idul Fitri.
   - Ringkasan dibuat AI dari angka dashboard dan dicek otomatis. Kalau layanan AI lambat, muncul ringkasan cadangan.
   - Belum ada dampak bisnis yang diukur.
7. **Tanya jawab dan penutup (5 menit).** Jelaskan final survey 24–31 Des. Minta izin foto/screenshot untuk dokumentasi.

## Catatan feedback

| No | Halaman/langkah | Yang terjadi / dikatakan PIC | Jenis | Prioritas |
|---|---|---|---|---|
| 1 | | | Kesalahan fungsi / Kebutuhan belum terpenuhi / Saran / Di luar scope | Wajib sebelum 20 Des / Kalau sempat / Setelah capstone |

## Setelah sesi

- [ ] Rangkuman hasil dikirim ke PIC (lewat Iqbal) dan diminta koreksi
- [ ] Feedback "wajib" dibuat issue berlabel `bug` atau `feedback-umkm`; perubahan dicatat dengan feedback yang jadi dasarnya
- [ ] Foto/screenshot disimpan di Drive tim untuk Project Brief, tanpa data atau identitas yang tidak diizinkan
- [ ] PIC menerima instruksi final survey (periode 24–31 Des)
