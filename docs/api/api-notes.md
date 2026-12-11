# Catatan Kontrak API

Kontrak resmi ada di dua file OpenAPI:

| File | Untuk | Dipanggil oleh |
|---|---|---|
| [`backend.openapi.yaml`](backend.openapi.yaml) | API publik Express `/api/v1` | Front-end |
| [`ai-service.openapi.yaml`](ai-service.openapi.yaml) | API internal FastAPI | Back-end saja |

File ini berisi aturan yang tidak bisa ditulis di OpenAPI: definisi metrik, aturan impor, logika fallback, dan keputusan yang belum final. **Baca keduanya.**

Versi kontrak: **0.2.0**, 12 Desember 2026. Perubahan dari 0.1.0 ada di [Changelog](#changelog).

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
- `dataSource` hanya boleh `real` atau `dummy`. Di request `POST /orders` opsional (default `real`); di response selalu ada. Di **impor wajib** (bagian 3). Playbook melarang data dummy tampil seolah data asli.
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
- Batas: 2 MB, 5000 baris data.
- **`dataSource` wajib** (`real` atau `dummy`) dan berlaku untuk semua baris di file. Kosong → 400 `VALIDATION_ERROR`, `field: dataSource`, "Pilih jenis data: asli atau dummy." Form impor FE memakai pilihan "Data asli" / "Data dummy" **tanpa pilihan bawaan**, supaya file dummy tidak tersimpan sebagai data asli karena lupa memilih.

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
- Kalau `meta.dataSourceMix.dummy > 0`, FE menampilkan label "Mengandung data dummy".

Kalau DS memutuskan "jumlah pesanan" berarti jumlah nota, ubah tabel ini lewat PR dulu, baru kode.

## 5. Prediksi

### Series

- Yang diprediksi: 5 motif teratas (total `quantity` sepanjang riwayat, dihitung ulang tiap refresh), `lainnya`, dan `total`.
- `seriesId` = slug: huruf kecil, spasi jadi `-`, buang karakter selain `a-z0-9-`. BE dan AI memakai fungsi slug yang sama.
- Minimal 6 bulan riwayat per series (windowing 6 bulan). Riwayat dihitung dari bulan pertama motif muncul sampai bulan data terakhir, termasuk bulan bernilai 0.

### Alur

1. Setelah impor sukses, atau 10 detik setelah create/update/delete terakhir (debounce), back-end menandai prediksi `stale` dan menjalankan refresh di background.
2. Back-end menyusun riwayat bulanan per series. **Bulan tanpa pesanan diisi 0**; layanan AI menolak riwayat yang bolong.
3. Back-end memanggil `POST /forecast` (timeout 30 detik) lalu menyimpan hasil.
4. `GET /forecast` membaca hasil tersimpan, jadi grafik tetap tampil walau layanan AI sedang tidur.

### Tampilan FE per `status`

| `status` | Tampilan |
|---|---|
| `ok` | Garis aktual solid, garis prediksi putus-putus, area `lower`–`upper`, label **"prediksi"** |
| `insufficient_data` | "Data belum cukup (minimal 6 bulan)" |
| `unavailable` | "Layanan prediksi sedang tidak tersedia", grafik aktual saja |

FE membaca `status` dari server, tidak menghitung sendiri syarat 6 bulan. `stale: true` → boleh tampilkan "Prediksi sedang diperbarui".

### Model (layanan AI)

- `value/lower/upper` sudah dikembalikan ke satuan asli (inverse transform), dibulatkan, minimal 0, `lower ≤ value ≤ upper`.
- Cara menghitung rentang ditulis di `interval_method` dan README model. Usulan: kuantil residual data validasi, interval 80%.

## 6. Ringkasan insight

### Alur

1. FE `POST /summary` dengan periode.
2. Back-end mengambil angka dashboard + prediksi tersimpan, membentuk `facts` (maks 5 motif, 5 kota, 7 prediksi berstatus `ok`).
3. Back-end memanggil `POST /summary` layanan AI (timeout 20 detik).
4. Hasil disimpan dan dikembalikan bersama `facts`. FE menampilkan teks + tabel angka sumber + badge "dibuat otomatis".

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

## 7. Dataset deret waktu (DS → AI)

File `data-science/data/processed/monthly_series.csv` (di-commit). Format *long*: satu baris = satu series × satu bulan. Isinya sama dengan yang dikirim back-end ke `/forecast`, tapi bentuknya berbeda: untuk `/forecast`, kelompokkan per `series_id`, urutkan per `month`, lalu ambil `month` dan `quantity` saja. Aturan series dan slug ada di §5.

| Kolom | Tipe | Keterangan |
|---|---|---|
| `month` | `YYYY-MM` | |
| `series_id` | string | slug motif, `lainnya`, atau `total` |
| `series_label` | string | `Ondel`, `Lainnya`, `Total` |
| `quantity` | integer ≥ 0 | bulan kosong = 0 |
| `data_source` | `real` / `dummy` / `mixed` | |

Split latih/uji berdasarkan waktu: 6 bulan terakhir = data uji.

## 8. Environment variable

| Bagian | Variable |
|---|---|
| FE | `VITE_API_BASE_URL` |
| BE | `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN=8h`, `AI_SERVICE_URL`, `AI_SERVICE_KEY`, `CORS_ORIGIN`. Sejak 0.2.0 tidak ada lagi `ADMIN_USERNAME`/`ADMIN_PASSWORD_HASH`: akun admin di tabel `admins` |
| AI | `AI_SERVICE_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_TIMEOUT_SECONDS=10`, `MODEL_PATH` |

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
- [ ] (0.2.0) Form impor: pilihan asli/dummy wajib, tanpa pilihan bawaan.

## 10. Keputusan terbuka

Celah lain yang ditemukan saat review onboarding (impor `dataSource`, batas 5000 baris, slug acuan, `Tidak Diketahui`, rentang dummy, validasi model) dikumpulkan di issue #21.

| # | Pertanyaan | Usulan | Pemilik |
|---|---|---|---|
| 1 | Nota tidak mencantumkan kota pelanggan. Dari mana `customerCity`? | Minta admin memetakan tiap pelanggan ke kota sekali saja | Iqbal (PIC), Fadil D. |
| 2 | Motif dan warna digabung di nota. Granularitas motif? | Pisah `motif` + `color`; daftar motif baku dari DS | Fadil D., Insiroh |
| 3 | Baris tanpa motif ("Batik", "Batik 2x cap", "sample merah") | Konfirmasi admin; sementara `Tidak Diketahui`, dikecualikan dari top motif | Fadil D., Iqbal |
| 4 | Data riil baru Juni 2026 | Training dengan dummy 36 bulan berlabel; minta nota bulan lain secepatnya | Iqbal, Insiroh |
| 5 | Jumlah pesanan = potong atau nota? | Potong | Insiroh |
| 6 | Metode rentang prediksi | Kuantil residual 80% | Iqbal |

## Changelog

- **0.2.0** (12 Des 2026), hasil pencocokan FE/BE dengan kontrak (PR kontrak v0.2.0):
  - **Merusak klien lama:** `dataSource` wajib di `POST /orders/import`; `User` punya field wajib `mustChangePassword`; endpoint lain bisa membalas 403 `PASSWORD_CHANGE_REQUIRED`.
  - Baru: `PUT /auth/password`, kode error `PASSWORD_CHANGE_REQUIRED`, tabel `admins` (migration 002), skrip `npm run reset-password`. Env `ADMIN_USERNAME`/`ADMIN_PASSWORD_HASH` dihapus.
  - Ditulis: urutan relevansi `q`; filter `motif`/`customerCity` diisi dari `/orders/options`; tidak ada endpoint `/motif`.
  - Contoh `facts` di `POST /summary` diisi.
  - Deskripsi basi "Render" dan "Space URL" diganti.
- **0.1.0** (30 Nov 2026): draft pertama.
