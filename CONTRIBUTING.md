# Cara kerja di repo ini

Berlaku untuk semua anggota tim A26-CS176. Anggota FE/BE yang baru masuk: baca juga [`docs/onboarding-fs.md`](docs/onboarding-fs.md).

## Alur satu tugas

1. Ambil issue di [Project #6](https://github.com/users/padiil/projects/6). Assign ke diri sendiri, pindahkan kartunya ke **In Progress**.
2. Buat branch dari `main` terbaru:
   ```bash
   git switch main && git pull
   git switch -c feat/6-crud-orders
   ```
   Format nama: `<jenis>/<nomor-issue>-<ringkas>`. Jenis: `feat`, `fix`, `chore`, `docs`.
3. Commit kecil-kecil. Pesan commit pakai bahasa Inggris dengan awalan yang sama seperti riwayat repo:
   ```
   feat: add order list endpoint with filters
   fix: count import rows from the file header
   docs: describe dashboard metrics
   ```
4. Push lalu buka Pull Request ke `main`. Isi template PR, dan tulis `Closes #6` supaya issue tertutup otomatis saat PR di-merge.
5. Minta satu anggota lain me-review. `main` diproteksi: PR butuh **1 approval** sebelum bisa di-merge.
6. Merge dengan **Squash and merge**. Branch terhapus otomatis setelah merge.

Pengecualian: PR yang mengimpor kode dari repo lama memakai **Create a merge commit**. Squash akan membuang riwayat commit lama. Lihat [`docs/onboarding-fs.md`](docs/onboarding-fs.md#2-pindahkan-kode-lama).

## Kontrak API

Bentuk request dan response mengikuti [`docs/api/backend.openapi.yaml`](docs/api/backend.openapi.yaml) dan [`docs/api/ai-service.openapi.yaml`](docs/api/ai-service.openapi.yaml). Aturan yang tidak bisa ditulis di OpenAPI ada di [`docs/api/api-notes.md`](docs/api/api-notes.md).

Mau mengubah bentuk response? Ubah YAML-nya di PR yang sama dengan kodenya. Prosedurnya di `api-notes.md` bagian "Cara mengubah kontrak". Jangan ubah diam-diam di kode.

## Rahasia dan data

- Jangan commit `.env`, API key, password, atau connection string. Yang di-commit hanya `.env.example` tanpa nilai rahasia.
- Rahasia dikirim lewat **DM**, tidak di grup WhatsApp, tidak di issue, tidak di screenshot.
- Kalau rahasia terlanjur ter-commit atau terkirim ke grup, kabari Fadhil. Nilainya harus **diganti** di layanannya (Neon, Vercel, dll). Menghapus file saja tidak cukup karena riwayat git tetap menyimpannya.
- Foto nota dan data mentah UMKM (nama pelanggan, harga, rekening) tidak pernah di-commit.

Aturan lengkap: [`docs/deploy.md`](docs/deploy.md) bagian "Aturan akun dan rahasia".

## Siapa yang dihubungi

| Area | Orang |
|---|---|
| Repo, akses, rahasia, layanan AI | Fadhil |
| Back-end | Dwi Arbi |
| Front-end | Najwa |
| Model prediksi, kontak UMKM | Iqbal |
| Data dan definisi metrik | Insiroh, Fadil D. |
