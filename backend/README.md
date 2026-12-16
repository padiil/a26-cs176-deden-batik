# Backend Batik Deden

Backend RESTful API untuk sistem penjualan dan penyimpanan data **Batik Deden** (Dicoding Backend Project). Dibangun dengan **Node.js**, **Express.js**, dan **PostgreSQL**, terintegrasi dengan layanan AI internal (FastAPI) untuk prakiraan permintaan dan ringkasan insight.

---

## Prasyarat

Pastikan perangkat sudah terinstal:

- **Node.js** v18 atau lebih baru
- **npm** v9 atau lebih baru
- **PostgreSQL** v14 atau lebih baru
- *(Opsional)* Layanan AI internal (FastAPI) untuk fitur `/forecast` dan `/summary`

---

## Instalasi

### 1. Clone repository

```bash
git clone https://github.com/kashizuki/backend-batik-deden.git
cd backend-batik-deden
```

### 2. Install dependensi

```bash
npm install
```

### 3. Konfigurasi variabel lingkungan

Salin file contoh dan isi nilainya:

```bash
cp .env.example .env
```

Buka `.env` lalu sesuaikan setiap variabel:

```env
PORT=
HOST=

PGUSER=
PGPASSWORD=
PGHOST=
PGDATABASE=
PGPORT=

JWT_SECRET=
JWT_EXPIRES_IN=

ADMIN_USERNAME=
ADMIN_PASSWORD_HASH=
DATABASE_URL=
NODE_ENV=
FRONTEND_URL=
CORS_ORIGIN=



AI_SERVICE_URL=
AI_SERVICE_KEY=

# Sumber data prediksi: real (default) | all
FORECAST_DATA_SOURCE=
```

> **Catatan:** Server akan berhenti (`process.exit(1)`) jika variabel `JWT_SECRET`, `PGUSER`, `PGPASSWORD`, `PGHOST`, `PGDATABASE`, atau `PGPORT` kosong saat startup.

### 4. Siapkan database

Buat database PostgreSQL terlebih dahulu:

```sql
CREATE DATABASE data_penjualan_batik_deden;
```

Lalu jalankan migrasi untuk membuat semua tabel:

```bash
npm run migrate up
```

### 5. Buat akun admin

```bash
npm run reset-password -- --username admin --password sandi-aman-minimal-8-karakter
```

Perintah ini membuat akun admin baru atau me-reset sandi akun yang sudah ada. Setelah login, admin akan diminta mengganti sandi lewat `PUT /api/v1/auth/password`.

---

## Menjalankan Server

### Mode development (dengan auto-reload)

```bash
npm run dev
```

### Mode production

```bash
npm start
```

Server berjalan di `http://localhost:3000` (atau sesuai `PORT` di `.env`).

| URL | Keterangan |
| :--- | :--- |
| `http://localhost:3000/api/v1/health` | Cek status server, database, dan AI service |
| `http://localhost:3000/api-docs` | Swagger UI — dokumentasi interaktif API |

---

## Pengujian API

Proyek belum menyertakan test suite otomatis (`npm test` akan menampilkan pesan error). Pengujian dilakukan secara manual lewat Swagger UI atau klien HTTP seperti Postman/curl.

### Langkah dasar

**1. Login untuk mendapatkan token:**

```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username": "admin", "password": "sandi-aman-minimal-8-karakter"}'
```

Respons berisi `accessToken` yang dipakai di langkah berikutnya.

**2. Cek status server (tanpa token):**

```bash
curl http://localhost:3000/api/v1/health
```

**3. Ambil daftar orders (dengan token):**

```bash
curl http://localhost:3000/api/v1/orders \
  -H "Authorization: Bearer <accessToken>"
```

### Menggunakan Swagger UI

Buka `http://localhost:3000/api-docs`, klik **Authorize**, masukkan `Bearer <accessToken>`, lalu coba endpoint langsung dari browser.

---

## Perintah Tambahan

| Perintah | Keterangan |
| :--- | :--- |
| `npm run dev` | Jalankan server dalam mode development (nodemon) |
| `npm start` | Jalankan server dalam mode production |
| `npm run migrate up` | Jalankan semua migrasi database |
| `npm run migrate down` | Rollback migrasi terakhir |
| `npm run reset-password` | Buat atau reset akun admin (interaktif) |
| `npm run seed-dummy` | Isi data dummy (wajib `ALLOW_DUMMY_SEED=true` di `.env`) |

### Seeder data dummy (opsional)

Tambahkan `ALLOW_DUMMY_SEED=true` di `.env`, lalu:

```bash
npm run seed-dummy
```

Seeder membuat akun `admin_dummy` dengan sandi `password123` dan orders dummy. Seeder bersifat idempoten — aman dijalankan berulang kali.

---

## Struktur Direktori

```
backend-batik-deden/
├── .env.example                  # Template variabel lingkungan
├── package.json
├── migrations/                   # Migrasi database (node-pg-migrate)
├── docs/api/                     # Kontrak API (OpenAPI YAML + catatan implementasi)
└── src/
    ├── server.js                 # Entry point
    ├── app.js                    # Inisialisasi Express, CORS, Swagger UI
    ├── config/
    │   ├── db.js                 # PostgreSQL connection pool
    │   ├── aiClient.js           # HTTP client ke layanan AI
    │   └── email.js              # Transport SMTP (nodemailer)
    ├── routes/router.js          # Definisi semua endpoint /api/v1
    ├── controllers/              # Handler request per fitur
    ├── services/                 # Logika bisnis per fitur
    ├── repositories/             # Query SQL ke database
    ├── middlewares/              # Auth, validasi, rate limit, upload
    ├── validators/               # Skema validasi Joi
    ├── exceptions/               # Kelas error (ClientError, NotFoundError, dll.)
    ├── scripts/resetPassword.js  # CLI reset/buat akun admin
    └── seeders/seedDummy.js      # Seeder data dummy
```

---

## Referensi API

Base URL: `http://localhost:3000/api/v1`

Semua endpoint kecuali `GET /health`, `POST /auth/login`, `POST /auth/lupa-sandi`, dan `POST /auth/atur-ulang-sandi` memerlukan header:

```
Authorization: Bearer <accessToken>
```

### Autentikasi

| Method | Endpoint | Auth | Keterangan |
| :---: | :--- | :---: | :--- |
| `POST` | `/auth/login` | ✗ | Login dengan `username` & `password` |
| `POST` | `/auth/logout` | ✓ | Cabut token aktif |
| `GET` | `/auth/me` | ✓ | Profil admin yang sedang login |
| `PUT` | `/auth/password` | ✓ | Ganti kata sandi |
| `POST` | `/auth/lupa-sandi` | ✗ | Kirim tautan reset ke email |
| `POST` | `/auth/atur-ulang-sandi` | ✗ | Atur ulang sandi dengan token reset |

### Orders

| Method | Endpoint | Auth | Keterangan |
| :---: | :--- | :---: | :--- |
| `GET` | `/orders` | ✓ | Daftar orders (filter, sort, paginasi) |
| `POST` | `/orders` | ✓ | Tambah satu order |
| `GET` | `/orders/options` | ✓ | Nilai unik motif, kota, dan rentang tanggal |
| `GET` | `/orders/:id` | ✓ | Detail satu order |
| `PUT` | `/orders/:id` | ✓ | Perbarui order |
| `DELETE` | `/orders/:id` | ✓ | Hapus order |
| `GET` | `/orders/import/template` | ✓ | Unduh template CSV impor |
| `POST` | `/orders/import` | ✓ | Impor file `.csv` / `.xlsx` (maks 2 MB, 5000 baris) |

### Dashboard, Forecast & Summary

| Method | Endpoint | Auth | Keterangan |
| :---: | :--- | :---: | :--- |
| `GET` | `/dashboard` | ✓ | Metrik ringkasan periode tertentu |
| `GET` | `/forecast` | ✓ | Prediksi permintaan tersimpan |
| `POST` | `/forecast/refresh` | ✓ | Picu refresh prediksi di background |
| `POST` | `/summary` | ✓ | Buat ringkasan insight |
| `GET` | `/summary/history` | ✓ | Riwayat ringkasan tersimpan |
| `GET` | `/summary/:id` | ✓ | Detail satu ringkasan |
| `GET` | `/health` | ✗ | Status server, database, dan AI service |

Dokumentasi lengkap tersedia di `docs/api/backend.openapi.yaml` dan Swagger UI (`/api-docs`).
