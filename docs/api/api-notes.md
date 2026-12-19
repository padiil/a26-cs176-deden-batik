# Catatan Kontrak API

Kontrak resmi ada di dua file OpenAPI:

| File | Untuk | Dipanggil oleh |
|---|---|---|
| [`backend.openapi.yaml`](backend.openapi.yaml) | API publik Express `/api/v1` | Front-end |
| [`ai-service.openapi.yaml`](ai-service.openapi.yaml) | API internal FastAPI | Back-end saja |

File ini berisi aturan yang tidak bisa ditulis di OpenAPI: definisi metrik, aturan impor, logika fallback, dan keputusan yang belum final. **Baca keduanya.**

Versi kontrak: **0.2.1** (backend) dan **0.2.0** (layanan AI), 15 Desember 2026. Perubahan dari 0.1.0 ada di [Changelog](#changelog), termasuk hasil mentoring DS 12 Des.

```
React (Vercel) ──▶ Express /api/v1 (host #11) ──X-API-Key──▶ FastAPI (Vercel) ──▶ Gemini
                          │
                          ▼
                   PostgreSQL (Neon)
```

Front-end tidak pernah memanggil FastAPI atau Gemini langsung.

## Cara pakai

Lihat Swagger UI tanpa install apa pun: buka [editor.swagger.io](https://editor.swagger.io), File → Import file, pilih salah satu YAML.

Mock server untuk FE (tidak perlu nunggu back-end):

```bash
npx @stoplight/prism-cli@5.14.2 mock docs/api/backend.openapi.yaml          # http://127.0.0.1:4010
npx @stoplight/prism-cli@5.14.2 mock -p 4011 docs/api/ai-service.openapi.yaml # mock layanan AI untuk BE
```

Set `VITE_API_BASE_URL=http://127.0.0.1:4010` di FE. Prism mengembalikan contoh dari spec; header `Prefer: code=404` memaksa response tertentu.

Back-end: pasang `swagger-ui-express` dan sajikan `backend.openapi.yaml` di `/api-docs`.
Layanan AI: Swagger otomatis di `/docs` dari model Pydantic. Bentuknya harus sama dengan `ai-service.openapi.yaml`.

## Cara mengubah kontrak

1. Ubah YAML (dan file ini kalau perlu) lewat PR. Jangan ubah shape response diam-diam di kode.
2. Naikkan `info.version`. Perubahan yang merusak klien (hapus/rename field) = naik minor selama 0.x.
3. PR kontrak butuh approve minimal dari Dwi (BE) dan Najwa (FE); kalau menyentuh `ai-service.openapi.yaml`, juga Iqbal atau Fadhil.

---

## 1. Konvensi

| Hal | Aturan |
|---|---|
| Nama field | API publik `camelCase`; API AI `snake_case`. Back-end memetakan |
| Tanggal pesanan | `YYYY-MM-DD`, zona Asia/Jakarta |
| Bulan | `YYYY-MM` |
| Minggu | ISO week `YYYY-Www`, Senin–Minggu. `2026-W24` = 8–14 Juni 2026. Postgres: `to_char(order_date, 'IYYY-"W"IW')`. Satu tahun bisa punya minggu ke-53 (2026 punya, 2027 tidak) |
| Timestamp | ISO 8601 UTC |
| Satuan jumlah | potong (`pt` di nota) |
| `share` | desimal 0–1, 3 angka di belakang koma. FE yang memformat persen |
| Pesan error | Bahasa Indonesia, bisa langsung ditampilkan. FE memakai `error.code` untuk logika, bukan `message` |
| Auth | JWT Bearer 8 jam. Bukan cookie, karena FE dan BE beda domain dan cookie lintas situs sering diblokir Safari |

FE: interceptor Axios menangani 401 (`UNAUTHORIZED`, `TOKEN_EXPIRED`) dengan menghapus token lalu redirect ke login.

### Akun admin dan password (sejak 0.2.0)

Akun admin disimpan di tabel `admins` ([`002_admins.sql`](../../db/migrations/002_admins.sql)), bukan di env. Satu akun, tanpa fitur daftar.

| Kebutuhan | Cara |
|---|---|
| Ganti password | Menu di aplikasi setelah login → `PUT /auth/password` (password lama + baru). Balasannya token baru; token lama ditolak sejak saat itu |
| Lupa password | Admin menghubungi pengelola teknis. Pengelola menjalankan `npm run reset-password` di folder `backend/` |
| Akun pertama / serah terima ke UMKM | Sama: `npm run reset-password` membuat akun kalau belum ada |

`npm run reset-password` (milik BE):

1. Minta konfirmasi, lalu membuat password sementara acak 12 karakter.
2. Menyimpan **hash**-nya, `must_change_password = true`, `password_changed_at = now()` (semua token lama ikut tidak berlaku).
3. Menampilkan password sementara **sekali** di terminal. Tidak ditulis ke file atau log.
4. Pengelola mengirim password itu lewat chat pribadi atau telepon, bukan grup, lalu menghapus pesannya setelah dipakai.

Selama `user.mustChangePassword` bernilai `true` (ada di respons login dan `GET /auth/me`):

- FE langsung membuka halaman "Buat password baru" dan mengunci halaman lain.
- BE menolak semua endpoint selain `POST /auth/login`, `GET /auth/me`, `PUT /auth/password`, dan `GET /health` dengan **403 `PASSWORD_CHANGE_REQUIRED`**. FE menangani 403 ini dengan membuka halaman tadi, **bukan** logout.

Aturan `PUT /auth/password`:

| Input | `field` | `message` |
|---|---|---|
| password lama salah | `currentPassword` | Password lama salah. |
| password baru < 8 karakter | `newPassword` | Password baru minimal 8 karakter. |
| password baru > 72 karakter (batas bcrypt) | `newPassword` | Password baru maksimal 72 karakter. |
| password baru sama dengan lama | `newPassword` | Password baru harus berbeda dari password lama. |

Password lama salah = **400**, bukan 401. Kalau 401, interceptor FE akan me-logout admin yang sedang mengetik. Percobaan salah dihitung ke rate limit yang sama dengan login.

Tidak ada endpoint "lupa password" publik: reset lewat email butuh layanan email, token reset, dan pembatasan percobaan, dan akunnya hanya satu. Halaman login cukup menulis "Lupa password? Hubungi pengelola teknis."

## 2. Model `Order`

- Satu baris = satu jenis barang dalam satu nota. Nota Deden Batik bisa berisi puluhan baris (nota 8 Juni 2026 punya 27), jadi `noteRef` dipakai untuk mengelompokkan.
- `motif` dan `customerCity` dinormalisasi server: trim, spasi ganda dibuang, Title Case. `"ondel  "` → `"Ondel"`.
- `color` dan `noteRef` opsional. Ditambahkan karena nota asli menulis motif dan warna jadi satu ("ondel oren gold"). Form FE yang hanya punya tanggal, motif, jumlah, asal tetap valid.
- **Tidak disimpan:** harga, total, DP, nama dan kontak pelanggan (batas pemakaian data di Project Plan).
- `dataSource` hanya boleh `real` atau `dummy`; di response selalu ada. **Database produksi hanya berisi data asli** (hasil mentoring 12 Des: data dummy hanya untuk pipeline, bukan produksi). Karena itu form FE (input dan impor) **tidak** menampilkan atau mengirim `dataSource`, dan server memakai default `real`. Dummy hanya masuk database lokal/dev lewat skrip BE (§7).
- **Motif tidak punya endpoint sendiri** (tidak ada `/motif`). Daftar motif = nilai unik dari pesanan (`GET /orders/options` → `motifs`); motif baru otomatis masuk daftar begitu dipakai di pesanan. Supaya salah ketik tidak jadi motif baru, form FE menampilkan saran dari `motifs` dan meminta konfirmasi ("Motif baru, lanjutkan?") kalau nilainya belum ada di daftar. Sisa salah ketik dirapikan DS saat cleaning.
- **Filter `motif` dan `customerCity` di `GET /orders` = cocok persis** setelah normalisasi. FE mengisinya lewat combobox dari `GET /orders/options` (ketik "jaka" → saran "Jakarta" → dipilih). Cocok sebagian sengaja tidak dipakai: filter "Bandung" akan ikut menangkap "Bandung Barat", sehingga angkanya beda dengan dashboard per kota. Untuk cari teks bebas, pakai `q`.
- **Urutan hasil `q`.** Kalau `q` diisi dan `sort` tidak dikirim: (1) motif sama persis dengan `q`, (2) motif diawali `q`, (3) sisanya (motif mengandung `q`, atau cocok di warna/asal/nota). Di tiap kelompok, `orderDate` terbaru dulu. Contoh `q=parang`: "Parang" → "Parang Rusak" → "Batik Parang Seling". Kalau `sort` dikirim, `sort` yang dipakai.

Pesan validasi (dipakai skenario uji Project Plan):

| Input | `field` | `message` |
|---|---|---|
| jumlah kosong | `quantity` | Jumlah wajib diisi. |
| jumlah 0, -5, teks, desimal | `quantity` | Jumlah harus bilangan bulat lebih dari 0. |
| tanggal masa depan | `orderDate` | Tanggal pesanan tidak boleh melewati hari ini. |
| tanggal salah format | `orderDate` | Format tanggal harus YYYY-MM-DD. |
| motif kosong | `motif` | Motif wajib diisi. |
| asal kosong | `customerCity` | Asal pelanggan wajib diisi. |
| username/password kosong | `username` / `password` | Username wajib diisi. / Password wajib diisi. |

Login salah selalu "Username atau password salah." Jangan bedakan username tidak ada dengan password salah. Rate limit 5 gagal per 15 menit per IP.

## 3. Impor CSV/Excel

Template: [`docs/templates/template-impor-pesanan.csv`](../templates/template-impor-pesanan.csv), juga lewat `GET /orders/import/template`.

| Header (tidak peka huruf besar) | Wajib | Isi |
|---|---|---|
| `tanggal` | ya | `YYYY-MM-DD`, `DD-MM-YYYY`, atau `DD/MM/YYYY`; sel tanggal Excel juga diterima |
| `motif` | ya | |
| `warna` | tidak | |
| `jumlah` | ya | bilangan bulat > 0; akhiran `pt`/`potong` dibuang (`"100 pt"` → 100) |
| `asal_pelanggan` | ya | |
| `no_nota` | tidak | |

Aturan:

- **Nomor baris mengikuti file: header = baris 1, data pertama = baris 2.** Itu yang dilihat admin di Excel. Jangan pakai index array.
- Baris kosong total dilewati tanpa dilaporkan dan tidak dihitung di `totalRows`.
- Baris tidak valid dilewati, baris valid tetap disimpan.
- Kolom tambahan diabaikan.
- `errors` maksimal 100 entri; `skipped` tetap angka sebenarnya.
- File terbaca → selalu 200, walau `imported` = 0. FE menampilkan gagal kalau `imported === 0`.
- Cek tipe file dari ekstensi **dan** isi (parse/magic bytes), bukan `Content-Type` saja. `.pdf` → 415 dari server, bukan hanya dicegah `accept` di input FE.
- Batas: 2 MB, 5000 baris data. Lewat salah satu batas → **seluruh file ditolak, tidak ada baris yang disimpan**:
  - lebih dari 2 MB → 413 `FILE_TOO_LARGE`, "Ukuran file maksimal 2 MB.";
  - lebih dari 5000 baris data → 400 `IMPORT_TOO_MANY_ROWS`, "File berisi lebih dari 5.000 baris data. Pecah file menjadi beberapa bagian." Baris dihitung seperti `totalRows` (header dan baris kosong total tidak dihitung). Parser boleh berhenti di baris data ke-5001.
- Urutan pengecekan: ukuran (413) → tipe file (415) → file kosong / kolom wajib (400) → jumlah baris (400) → validasi per baris (200 dengan `errors`).
- `dataSource` opsional, default `real`, berlaku untuk semua baris di file. Form impor FE tidak menampilkannya. `dummy` hanya dipakai untuk mengisi database lokal/dev (§7).

## 4. Metrik dashboard (pemilik: Insiroh)

| Metrik | Definisi |
|---|---|
| Jumlah pesanan, tren bulanan | `SUM(quantity)` (potong), dikelompokkan per bulan `orderDate` |
| `totalOrderLines` | `COUNT(*)` baris order |
| `totalNotes` | `COUNT(DISTINCT noteRef)`; baris tanpa `noteRef` dihitung masing-masing 1 |
| Motif terbanyak | urut `SUM(quantity)` desc; kalau sama, urut nama |
| Sebaran asal pelanggan | `SUM(quantity)` per `customerCity` |
| `share` | `quantity` item / `totalQuantity` periode |
| `Lainnya` | item di luar `limit` teratas digabung, `isOther: true` |

- Angka harus sama dengan notebook DS untuk periode dan data yang sama (skenario uji Dashboard).
- `monthlyTrend` berisi semua bulan dalam periode; bulan kosong = 0.
- Default periode: 12 bulan terakhir yang ada datanya.
- Periode tanpa data → 200 dengan `isEmpty: true`, bukan error.
- Kalau `meta.dataSourceMix.dummy > 0`, FE menampilkan label "Mengandung data dummy". Di produksi ini tidak pernah terjadi; label tetap dibuat untuk database dev.
- Grafik tren menandai bulan yang beririsan dengan [kalender musiman](#kalender-musiman) (§5).

Kalau DS memutuskan "jumlah pesanan" berarti jumlah nota, ubah tabel ini lewat PR dulu, baru kode.

## 5. Prediksi

Hasil mentoring DS 12 Des yang mengubah bagian ini: prediksi **mingguan** selain bulanan, model **dilatih ulang** tiap ada data baru, prediksi **hanya dari data asli**, model **sederhana** dulu, **fitur waktu**, dan **musim tertentu di-highlight**.

### Series dan granularity

- Yang diprediksi: 5 motif teratas (total `quantity` sepanjang riwayat, dihitung ulang tiap refresh), `lainnya`, dan `total`.
- `seriesId` = slug: huruf kecil, spasi jadi `-`, buang karakter selain `a-z0-9-`. BE dan AI memakai fungsi slug yang sama.
- Dua granularity, dihitung dua-duanya setiap refresh:

| `granularity` | Periode | Horizon | Riwayat minimal per series |
|---|---|---|---|
| `month` | `YYYY-MM` | 1–3 bulan | 6 bulan |
| `week` | `YYYY-Www` (ISO) | 1–4 minggu | 12 minggu |

- Riwayat dihitung dari periode pertama motif muncul sampai periode data terakhir, termasuk periode bernilai 0.
- **Hanya pesanan `data_source = 'real'`** yang dipakai. Data asli saat ini 1 minggu (8–12 Juni 2026 = `2026-W24`), jadi semua series masih `insufficient_data` sampai UMKM mengirim nota lain (§10 no. 4 dan 7). Itu perilaku yang benar, bukan bug.

### Alur (termasuk retrain otomatis)

1. Setelah impor sukses, atau 10 detik setelah create/update/delete terakhir (debounce), back-end menandai prediksi `stale` dan menjalankan refresh di background.
2. Back-end menyusun riwayat per series dari pesanan asli, untuk `month` lalu `week`. **Periode tanpa pesanan diisi 0**; layanan AI menolak riwayat yang bolong.
3. Back-end memanggil `POST /forecast` (timeout 30 detik) sekali per granularity, lalu menyimpan tiap hasil sebagai satu `forecast_runs` ([migration 003](../../db/migrations/003_forecast_granularity.sql)).
4. Layanan AI **melatih model pada riwayat di request itu** lalu memprediksi. Tidak ada bobot model yang disimpan, jadi setiap refresh = retrain dengan data terbaru. Ini cara "auto retrain" dari mentoring.
5. `GET /forecast?granularity=month|week` membaca hasil tersimpan, jadi grafik tetap tampil walau layanan AI sedang tidur.

Env BE `FORECAST_DATA_SOURCE` = `real` (default, wajib di produksi). Di database dev boleh `all` untuk menguji pipeline dengan dummy.

### Tampilan FE per `status`

| `status` | Tampilan |
|---|---|
| `ok` | Garis aktual solid, garis prediksi putus-putus, area `lower`–`upper`, label **"prediksi"** |
| `insufficient_data` | "Data belum cukup (minimal 6 bulan)" atau "(minimal 12 minggu)", dari `minPointsRequired` |
| `unavailable` | "Layanan prediksi sedang tidak tersedia", grafik aktual saja |

FE membaca `status` dari server, tidak menghitung sendiri syarat minimal. `stale: true` → boleh tampilkan "Prediksi sedang diperbarui". Halaman prediksi punya pilihan **Bulanan / Mingguan** (default Bulanan); label minggu ditulis dengan tanggal Seninnya ("Minggu 8 Jun 2026"), bukan `2026-W24`.

### Gaya grafik (hasil mentoring)

- Library chart yang **ringan**; pilihan library di tangan Najwa.
- **Maksimal 3 warna** per grafik, monokrom boleh:
  1. warna utama: garis aktual, garis prediksi (putus-putus), area rentang (warna utama transparan);
  2. warna aksen: hanya untuk highlight musim;
  3. abu-abu: grid, sumbu, teks.
- Palet, font, dan komponen dasar ditulis di panduan desain FE (issue #12), supaya semua halaman memakai warna yang sama.

### Kalender musiman

Musim yang di-highlight di grafik (tren dashboard dan prediksi) dan dipakai sebagai fitur model serta rekomendasi:

| Musim | Kapan | Alasan |
|---|---|---|
| Ramadan dan Idul Fitri | Tanggal berubah tiap tahun (SKB libur nasional) | Puncak belanja pakaian |
| Tahun ajaran baru | Juli | Seragam batik sekolah dan kantor |
| Hari Batik Nasional | 2 Oktober | Banyak instansi memesan batik |
| Akhir tahun (Natal, tahun baru, akhir anggaran instansi) | Desember | Pesanan seragam dan suvenir |
| Bulan ramai menurut pemilik toko | Ditanyakan ke UMKM (§10 no. 7) | Pengalaman langsung, prioritas tertinggi |

- Sumber kebenaran: `data-science/data/processed/seasonal_events.csv` (kolom `start_date,end_date,name`, 2023–2027), dibuat Insiroh (#17).
- FE dan layanan AI menyimpan salinannya sendiri (folder deploy masing-masing tidak bisa membaca `data-science/`). Kalau CSV berubah, salinannya ikut diubah di PR yang sama.
- FE: periode yang beririsan dengan musim diberi pita latar warna aksen + nama musim. Periode dengan nilai aktual tertinggi diberi penanda.

### Model (layanan AI)

- **Mulai dari model sederhana** (saran mentor): baseline naif/rata-rata bergerak, lalu model statistik atau regresi dengan fitur waktu. Model deep learning (LSTM/GRU) hanya kalau datanya cukup dan terbukti lebih baik.
- Playbook mewajibkan **minimal 2 model dibandingkan dengan metrik yang sama** (MAE, RMSE), tabelnya di `ai-service/README.md`.
- Evaluasi **di data asli** (rolling-origin, §7). Dummy hanya membuktikan pipeline jalan.
- Fitur waktu: §7.
- `value/lower/upper` dalam satuan asli, dibulatkan, minimal 0, `lower ≤ value ≤ upper`.
- Cara menghitung rentang ditulis di `interval_method` dan README model. Usulan: kuantil residual, interval 80%.

## 6. Ringkasan insight

### Alur

1. FE `POST /summary` dengan periode.
2. Back-end mengambil angka dashboard + prediksi tersimpan, membentuk `facts` (maks 5 motif, 5 kota, 7 prediksi berstatus `ok`).
3. Back-end memanggil `POST /summary` layanan AI (timeout 20 detik).
4. Hasil disimpan dan dikembalikan bersama `facts`. FE menampilkan teks, daftar **rekomendasi**, tabel angka sumber, dan badge "dibuat otomatis".

`facts.forecasts` memakai satu granularity: hasil bulanan kalau ada series berstatus `ok`, kalau tidak hasil mingguan. Tiap item membawa `granularity` dan `nextPeriod`.

### Fallback

| Kejadian | Siapa yang menangani | `source` | `fallbackReason` |
|---|---|---|---|
| Gemini timeout (10 dtk) | Layanan AI | `template` | `GEMINI_TIMEOUT` |
| Kuota Gemini habis (429) | Layanan AI | `template` | `GEMINI_QUOTA_EXCEEDED` |
| Gemini error lain | Layanan AI | `template` | `GEMINI_ERROR` |
| Teks Gemini memuat angka yang tidak ada di `facts` | Layanan AI | `template` | `GEMINI_OUTPUT_REJECTED` |
| Layanan AI mati/timeout | **Back-end** (template sendiri) | `template` | `AI_SERVICE_UNAVAILABLE` |
| Periode tanpa data | Back-end, tanpa memanggil AI | `template` | `NO_DATA` |

Jadi `POST /summary` di back-end praktis tidak pernah gagal karena AI. Back-end harus punya template sendiri; skenario uji "Kegagalan layanan AI" mematikan layanan AI.

### Aturan prompt dan output (layanan AI)

- Prompt hanya berisi `facts`. Instruksi: jangan menambah angka, motif, atau daerah; sebut prediksi sebagai perkiraan; satu paragraf, sekitar 80 kata.
- Arah tren dihitung di kode, bukan oleh LLM: `(value − last_actual_quantity) / max(last_actual_quantity, 1)`. Lebih dari +5% = `naik`, kurang dari −5% = `turun`, selain itu `stabil`.
- Validasi output: setiap angka di teks harus ada di `facts` atau hasil format persen dari `share`.
- `data_source` bukan `real` → ringkasan wajib menyebut data mengandung data dummy.
- Nama model Gemini dari env `GEMINI_MODEL`, jangan hardcode.

### Rekomendasi (sejak 0.2.0, hasil mentoring)

Ringkasan tidak cukup berisi insight; pemilik toko juga perlu tahu harus berbuat apa. `recommendations` berisi 0–3 kalimat aksi, dibuat dari aturan tetap di kode. Gemini hanya boleh memperhalus kalimatnya, tidak boleh menambah aksi atau angka.

| Urutan | Kondisi | Contoh kalimat |
|---|---|---|
| 1 | Ada musim di [kalender](#kalender-musiman) dalam 3 bulan setelah periode | "Menjelang Hari Batik Nasional (2 Oktober), siapkan stok motif terlaris lebih awal." |
| 2 | Motif teratas yang diprediksi `naik` | "Siapkan stok Ondel lebih banyak untuk bulan Juli 2026: perkiraan 240–380 potong." |
| 2 | Motif teratas yang diprediksi `turun` | "Permintaan Ondel diperkirakan turun (240–380 potong). Tahan produksi baru dan habiskan stok yang ada dulu." |
| 3 | Kota teratas `share ≥ 0,5` | "Sebagian besar pesanan dari Jakarta (71,0%). Prioritaskan promosi dan pengiriman ke Jakarta." |
| 4 | Tidak ada prediksi `ok` | "Catat setiap pesanan di aplikasi secara rutin supaya prediksi bisa dibuat." |

- Maksimal 3, diambil dari urutan teratas. Periode tanpa data → kosong.
- Validasi angka sama dengan `summary`; tanggal dari kalender musiman boleh muncul.
- Template cadangan BE (`AI_SERVICE_UNAVAILABLE`) memakai aturan yang sama, tanpa baris 1 kalau BE tidak punya kalender.
- Aturan 1–4 sudah jalan di layanan AI (#15). "Dalam 3 bulan" = musim pertama yang **mulai** setelah `period.to` dan paling lambat 3 bulan setelahnya. Satu tanggal ditulis "(2 Oktober)", rentang ditulis "(mulai 1 Juli)".
- Salinan kalender di `ai-service/app/seasonal_events.csv` masih sementara (Tahun ajaran baru, Hari Batik Nasional, Akhir tahun; 2023–2027). Ramadan/Idul Fitri ikut setelah file DS dari #17 ada.

## 7. Dataset deret waktu dan data dummy (DS → AI)

### File

| File | Satu baris = | Kolom periode |
|---|---|---|
| `data-science/data/processed/monthly_series.csv` | satu series × satu bulan | `period` = `YYYY-MM` |
| `data-science/data/processed/weekly_series.csv` | satu series × satu minggu ISO | `period` = `YYYY-Www` |

Isinya sama dengan yang dikirim back-end ke `/forecast`, tapi format *long*: untuk `/forecast`, kelompokkan per `series_id`, urutkan per `period`, lalu ambil `period` dan `quantity` saja. Aturan series dan slug ada di §5.

| Kolom | Tipe | Keterangan |
|---|---|---|
| `period` | `YYYY-MM` / `YYYY-Www` | |
| `series_id` | string | slug motif, `lainnya`, atau `total` |
| `series_label` | string | `Ondel`, `Lainnya`, `Total` |
| `quantity` | integer ≥ 0 | periode kosong = 0 |
| `data_source` | `real` / `dummy` | file asli dan dummy terpisah, jangan dicampur |

### Fitur waktu (usulan awal; DS dan Iqbal memfinalkan)

Mentor meminta variabel waktu ditambahkan ke data. Fitur dihitung di pipeline dari `period`, tidak perlu disimpan di CSV:

| Fitur | Bulanan | Mingguan |
|---|---|---|
| Posisi dalam tahun | `month` (1–12) | `week_of_year` (1–53), `month` dari hari Senin |
| Musim (kalender §5) | `is_ramadan`, `is_idul_fitri_month`, `is_school_start`, `is_hari_batik`, `is_year_end` | sama, per minggu; plus `weeks_to_idul_fitri` |
| Riwayat | `lag_1`, `lag_2`, rata-rata bergerak 3 bulan | `lag_1`, `lag_2`, rata-rata bergerak 4 minggu |
| Tren | indeks periode (0, 1, 2, …) | sama |

Daftar final (fitur yang benar-benar dipakai + alasannya) ditulis di `ai-service/README.md`, karena mentor menanyakan "fitur apa saja yang dipakai".

### Aturan data dummy (hasil mentoring)

1. **Dummy hanya untuk pipeline**: menguji notebook, kode training, test layanan AI, dan database dev. Bukan untuk prediksi produksi, bukan untuk nilai akurasi.
2. **Pola dummy mengikuti data asli**: sebaran motif, sebaran kota, dan jumlah per baris diambil dari nota asli; musiman dari kalender §5.
3. **Jumlah dummy tidak melebihi data asli** di eksperimen yang mencampur keduanya. Kalau ada eksperimen campuran, tulis rasionya di README model.
4. **Model produksi dan evaluasi akhir hanya memakai data asli.** Metrik dari dummy boleh ditulis sebagai uji pipeline, diberi label jelas.
5. Database produksi (Neon `main`) tidak pernah berisi dummy. Database dev diisi lewat skrip BE `npm run seed-dummy`, yang menolak jalan kecuali `ALLOW_DUMMY_SEED=true` (env ini tidak pernah di-set di host produksi).

### Pembagian latih/uji

Berdasarkan waktu, tidak diacak. Karena data asli pendek, pakai *rolling-origin* (latih sampai periode t, uji periode t+1, geser maju). Bulanan: 3 bulan terakhir jadi uji. Mingguan: 4 minggu terakhir.

## 8. Environment variable

| Bagian | Variable |
|---|---|
| FE | `VITE_API_BASE_URL` |
| BE | `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN=8h`, `AI_SERVICE_URL`, `AI_SERVICE_KEY`, `CORS_ORIGIN`, `FORECAST_DATA_SOURCE=real`. Hanya di dev: `ALLOW_DUMMY_SEED=true`. Sejak 0.2.0 tidak ada lagi `ADMIN_USERNAME`/`ADMIN_PASSWORD_HASH`: akun admin di tabel `admins` |
| AI | `AI_SERVICE_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_TIMEOUT_SECONDS=10`. `MODEL_PATH` dihapus di 0.2.0: model dilatih per request, tidak ada file bobot |

Tiap folder menyertakan `.env.example` tanpa nilai rahasia.

## 9. Checklist sinkron FE (progres 30 Nov)

FE sudah jalan sebelum kontrak ini ada. Yang perlu dicocokkan:

- [ ] Nama field di mock vs skema `Order` (`orderDate`, `customerCity`).
- [ ] Nomor baris error impor sesuai bagian 3. Bug impor yang sedang diperbaiki kemungkinan di sini.
- [ ] `.pdf` ditolak 415 oleh server.
- [ ] Grafik prediksi membaca `status` per series.
- [ ] Kartu ringkasan menampilkan `facts` dan menangani `source: template`.
- [ ] Label "Mengandung data dummy".
- [ ] Interceptor 401.
- [ ] (0.2.0) Halaman ganti password + halaman "Buat password baru" saat `user.mustChangePassword`; 403 `PASSWORD_CHANGE_REQUIRED` membuka halaman itu, bukan logout.
- [ ] (0.2.0) Halaman dan panggilan "lupa password" dihapus; login menulis "Lupa password? Hubungi pengelola teknis."
- [ ] (0.2.0) Motif: saran dari `/orders/options` + konfirmasi motif baru. Daerah: combobox dari `customerCities`.
- [ ] (0.2.0) Form input dan impor **tidak** punya pilihan asli/dummy; semua data dari app = asli.
- [ ] (0.2.0) Halaman prediksi: pilihan Bulanan/Mingguan (`granularity`), field `period`/`pointsAvailable`/`minPointsRequired`/`lastActualPeriod`, label minggu pakai tanggal Senin.
- [ ] (0.2.0) Grafik: maksimal 3 warna, highlight kalender musiman, penanda periode tertinggi (§5).
- [ ] (0.2.0) Kartu ringkasan menampilkan `recommendations` sebagai daftar.
- [ ] (0.2.0) Panduan desain: palet, font, komponen (#12).
- [ ] (0.2.1) Impor: tampilkan `error.message` untuk `IMPORT_TOO_MANY_ROWS` (400) dan `FILE_TOO_LARGE` (413).

## 10. Keputusan terbuka

Celah lain yang ditemukan saat review onboarding (impor `dataSource`, batas 5000 baris (diputuskan di 0.2.1, §3), slug acuan, `Tidak Diketahui`, rentang dummy, validasi model) dikumpulkan di issue #21.

| # | Pertanyaan | Usulan | Pemilik |
|---|---|---|---|
| 1 | Nota tidak mencantumkan kota pelanggan. Dari mana `customerCity`? | Minta admin memetakan tiap pelanggan ke kota sekali saja | Iqbal (PIC), Fadil D. |
| 2 | Motif dan warna digabung di nota. Granularitas motif? | Pisah `motif` + `color`; daftar motif baku dari DS | Fadil D., Insiroh |
| 3 | Baris tanpa motif ("Batik", "Batik 2x cap", "sample merah") | Konfirmasi admin; sementara `Tidak Diketahui`, dikecualikan dari top motif | Fadil D., Iqbal |
| 4 | Data riil baru 1 minggu (8–12 Juni 2026) | **Diputuskan (mentoring 12 Des):** prediksi hanya dari data asli; dummy hanya untuk pipeline. Minta nota/catatan bulan lain secepatnya | Iqbal (PIC), Fadil D. |
| 5 | Jumlah pesanan = potong atau nota? | Potong | Insiroh |
| 6 | Metode rentang prediksi | Kuantil residual 80% | Iqbal |
| 7 | Bulan/minggu apa saja yang ramai pesanan, dan kenapa (Lebaran, tahun ajaran, Hari Batik, pesanan instansi)? | Tanya pemilik toko; jawabannya masuk kalender musiman (§5) | Iqbal (PIC), Insiroh |

## Changelog

- **0.2.1** (15 Des 2026), backend saja:
  - Baru: kode error `IMPORT_TOO_MANY_ROWS` (400) untuk impor lebih dari 5000 baris data. Sebelumnya batas ini tertulis tanpa response. File ditolak utuh, sama seperti file lebih dari 2 MB.
  - Ditulis: urutan pengecekan impor (§3).
- **0.2.0** (12 Des 2026), hasil pencocokan FE/BE dengan kontrak dan mentoring DS 12 Des (PR kontrak v0.2.0):
  - **Merusak klien lama:** `User` punya field wajib `mustChangePassword`; endpoint lain bisa membalas 403 `PASSWORD_CHANGE_REQUIRED`.
  - **Merusak klien lama (mentoring):** prediksi punya `granularity` (`month`/`week`). Di backend: `GET /forecast` dapat parameter `granularity` dan `historyPoints` (ganti `historyMonths`); `lastActualMonth` → `lastActualPeriod`; `monthsAvailable`/`minMonthsRequired` → `pointsAvailable`/`minPointsRequired`; `month` → `period` di `actual` dan `forecast`. `Summary` punya field wajib `recommendations`; `facts.forecasts[].nextMonth` → `nextPeriod` + `granularity`. Di layanan AI: `ForecastRequest.granularity` wajib, `history[].month` → `period`, nama field yang sama di response, `SummaryResponse.recommendations`.
  - Mentoring: prediksi hanya dari data asli; dummy hanya untuk pipeline dan database dev; `dataSource` di impor kembali opsional (default `real`) dan tidak ditampilkan FE; model dilatih ulang setiap refresh; fitur waktu; kalender musiman; aturan gaya grafik; aturan rekomendasi. Migration 003. Env `FORECAST_DATA_SOURCE`, `ALLOW_DUMMY_SEED`; `MODEL_PATH` dihapus.
  - Baru: `PUT /auth/password`, kode error `PASSWORD_CHANGE_REQUIRED`, tabel `admins` (migration 002), skrip `npm run reset-password`. Env `ADMIN_USERNAME`/`ADMIN_PASSWORD_HASH` dihapus.
  - Ditulis: urutan relevansi `q`; filter `motif`/`customerCity` diisi dari `/orders/options`; tidak ada endpoint `/motif`.
  - Contoh `facts` di `POST /summary` diisi.
  - Deskripsi basi "Render" dan "Space URL" diganti.
- **0.1.0** (30 Nov 2026): draft pertama.
