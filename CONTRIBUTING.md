# Cara kerja di repo ini

Berlaku untuk semua anggota tim A26-CS176. Baca sekali dari atas sampai bawah, lalu lanjut ke panduan sesuai peranmu:

- Front-end / back-end: [`docs/onboarding-fs.md`](docs/onboarding-fs.md)
- Data science / AI: [`docs/onboarding-ds-ai.md`](docs/onboarding-ds-ai.md)

## 1. Persiapan (sekali saja)

### Terminal

Di Windows, pakai **Git Bash** (ikut terpasang bersama Git for Windows). Di VS Code: menu Terminal → New Terminal → klik panah ▾ di sebelah tombol `+` → **Git Bash**.

Semua perintah di dokumen repo ini ditulis untuk Git Bash. Di PowerShell atau CMD banyak yang gagal (`&&`, `grep`, `cp`, `source`).

### Program yang perlu terpasang

| Untuk | Program | Cek versi |
|---|---|---|
| Semua | [Git for Windows](https://git-scm.com/download/win) 2.23 atau lebih baru | `git --version` |
| FE, BE | [Node.js](https://nodejs.org) 20 atau lebih baru (versi LTS) | `node -v` |
| DS, AI | [Python](https://www.python.org/downloads/) 3.12 | `py -3.12 --version` (Windows) atau `python3 --version` |

### Identitas git

```bash
git config --global user.name "Nama Kamu"
git config --global user.email "email-kamu@contoh.com"
```

Pakai email yang **terverifikasi di akun GitHub** (GitHub → Settings → Emails). Kalau berbeda, commit tidak tercatat atas namamu dan deploy Vercel bisa diblokir (lihat bagian 6).

## 2. Langkah pertama

1. Kirim username GitHub-mu ke **Fadhil (lead, GitHub `padiil`)** lewat chat pribadi WhatsApp.
2. Terima undangan di https://github.com/padiil/a26-cs176-deden-batik/invitations (undangannya juga masuk ke email).
3. Clone repo:
   ```bash
   git clone https://github.com/padiil/a26-cs176-deden-batik.git
   cd a26-cs176-deden-batik
   ```
   Saat pertama kali clone atau push, Git for Windows membuka browser untuk login GitHub.
4. Minta akses board [Project #6](https://github.com/users/padiil/projects/6) ke Fadhil. Akses board terpisah dari akses repo. Selama belum bisa membuka board, tetap kerjakan issue-mu dan minta Fadhil memindahkan kartunya.
5. Lanjut ke panduan peranmu (link di atas).

## 3. Alur satu tugas

1. **Pilih issue** di [Project #6](https://github.com/users/padiil/projects/6) atau tab [Issues](https://github.com/padiil/a26-cs176-deden-batik/issues) (filter pakai label `frontend`, `backend`, `ai`, `data-science`). Di issue itu, klik **Assignees → assign yourself**, lalu pindahkan kartunya ke **In Progress**.

2. **Buat branch** dari `main` terbaru:
   ```bash
   git switch main
   git pull
   git switch -c feat/6-crud-orders
   ```
   Format nama: `<jenis>/<nomor-issue>-<ringkas>`.

   | Jenis | Dipakai untuk |
   |---|---|
   | `feat` | fitur, notebook, dataset |
   | `fix` | perbaikan bug |
   | `chore` | setup, pindah file, konfigurasi |
   | `docs` | dokumentasi saja |

3. **Commit** sedikit-sedikit:
   ```bash
   git status                          # cek dulu: tidak ada .env, foto, atau data mentah
   git add backend/src/routes/orders.js
   git commit -m "feat: add order list endpoint with filters"
   ```
   - Tambahkan file **per nama**. Jangan `git add .`, supaya file rahasia atau data mentah tidak ikut.
   - Pesan commit memakai bahasa Inggris dengan awalan seperti riwayat repo: `feat:`, `fix:`, `chore:`, `docs:`.

4. **Push**:
   ```bash
   git push -u origin feat/6-crud-orders    # push berikutnya cukup: git push
   ```

5. **Buka Pull Request (PR)**:
   - Buka repo di GitHub dan klik banner kuning **Compare & pull request**. Base harus `main`.
   - Isi template PR. Tulis `Closes #6` kalau PR ini menyelesaikan issue #6. Kalau baru sebagian, tulis `Refs #6` supaya issue tidak tertutup otomatis.
   - Di kolom **Reviewers**, pilih orang sesuai tabel di bagian 4, lalu klik **Create pull request**.

6. **Tunggu review.** Kalau reviewer minta perubahan, commit dan push lagi ke branch yang sama; PR ikut ter-update.

7. **Merge.** Setelah di-approve, **pembuat PR** yang klik merge dan memilih **Squash and merge**. Branch terhapus otomatis.

   Pengecualian: PR yang mengimpor repo lama memakai **Create a merge commit**. Squash akan membuang riwayat commit lama.

8. **Kembali ke `main`** untuk tugas berikutnya:
   ```bash
   git switch main
   git pull
   ```

## 4. Review PR

`main` diproteksi: PR butuh **1 approval**, dan kamu tidak bisa meng-approve PR sendiri.

Cara review:

1. Buka PR, lalu tab **Files changed**. Baca perubahannya.
2. Klik **Review changes** (kanan atas). Pilih **Approve**, **Request changes**, atau **Comment**.
3. Klik **Submit review**.

Yang dicek: sesuai issue dan kontrak API, tidak ada rahasia atau data mentah, dan ada cara mengujinya di deskripsi PR.

| PR dari | Reviewer |
|---|---|
| FE (Najwa) | Dwi Arbi atau Fadhil |
| BE (Dwi Arbi) | Najwa atau Fadhil |
| DS (Fadil D. / Insiroh) | DS yang satunya; Fadhil kalau keduanya berhalangan |
| AI (Iqbal) | Fadhil |
| AI (Fadhil) | Iqbal |

PR yang mengubah kontrak (`docs/api/`) harus disetujui **Dwi Arbi dan Najwa** (kalau salah satunya pembuat PR, cukup yang lain). Kalau menyentuh `ai-service.openapi.yaml`, juga Iqbal atau Fadhil. GitHub sudah membolehkan merge setelah 1 approval, jadi aturan ini kita jaga sendiri.

## 5. Kalau `main` sudah berubah atau ada konflik

Cara paling gampang: tombol **Update branch** di halaman PR (muncul kalau branch-mu tertinggal dari `main`).

Lewat terminal:

```bash
git switch feat/6-crud-orders
git fetch origin
git merge origin/main
```

Kalau muncul konflik, VS Code menandai file yang bentrok. Di tiap blok, pilih **Accept Current Change**, **Accept Incoming Change**, atau **Accept Both Changes**, lalu simpan file. Setelah itu:

```bash
git add <file-yang-konflik>
git commit
git push
```

Jangan `git push --force`, dan jangan rebase branch yang sudah punya PR. Kalau bingung, berhenti dan tanya di grup sebelum mencoba-coba.

## 6. Deploy

Vercel paket gratis (Hobby) dengan repo private hanya men-deploy otomatis commit yang **author-nya pemilik akun Vercel** ([sumber](https://vercel.com/docs/deployments/troubleshoot-project-collaboration)). Commit orang lain tetap masuk `main`, tapi deploy-nya menunggu.

| Folder | Project Vercel milik | Cara deploy perubahan orang lain |
|---|---|---|
| `ai-service/` | Fadhil | Setelah PR orang lain di-merge, Fadhil memicu deploy dengan commit kosong ke `main` |
| `frontend/` | Najwa | Ikut ter-deploy saat PR Najwa berikutnya di-merge. Kalau mendesak, kabari Najwa/Fadhil |

Solusi permanennya dibahas di #22. Host back-end belum dipilih (#11).

## 7. Kontrak API

Bentuk request dan response mengikuti [`docs/api/backend.openapi.yaml`](docs/api/backend.openapi.yaml) dan [`docs/api/ai-service.openapi.yaml`](docs/api/ai-service.openapi.yaml). Aturan yang tidak bisa ditulis di OpenAPI ada di [`docs/api/api-notes.md`](docs/api/api-notes.md). Hal yang belum diputuskan dikumpulkan di #21.

Mau mengubah bentuk response? Ubah YAML-nya di PR yang sama dengan kodenya. Prosedurnya ada di `api-notes.md` bagian "Cara mengubah kontrak". Jangan ubah diam-diam di kode.

## 8. Rahasia dan data

- Jangan commit `.env`, API key, password, atau connection string. Yang di-commit hanya `.env.example` tanpa nilai rahasia.
- Rahasia hanya dikirim lewat **chat pribadi WhatsApp dengan Fadhil (lead)**. Setelah ditempel ke `.env`, hapus pesannya. Jangan kirim rahasia di grup, issue, PR, screenshot, atau chat AI (ChatGPT, Gemini, Claude, dll).
- Sebelum commit, jalankan `git status`. File `.env` tidak boleh muncul di daftar.
- Kalau rahasia terlanjur ter-commit atau terkirim ke tempat lain, kabari Fadhil. Nilainya harus **diganti** di layanannya (Neon, Vercel, dll). Menghapus file atau pesan saja tidak cukup.
- Foto nota dan data mentah UMKM (nama pelanggan, harga, rekening, nomor HP):
  - tidak pernah di-commit;
  - tidak diunggah ke ChatGPT, Gemini, atau OCR online;
  - disimpan di folder Drive privat tim.
- Notebook yang membaca data mentah: **Clear All Outputs** sebelum commit.

Aturan akun dan rahasia selengkapnya: [`docs/deploy.md`](docs/deploy.md).

## 9. Siapa yang dihubungi

| Area | Orang | GitHub |
|---|---|---|
| Lead: repo, akses, rahasia, layanan AI, Gemini | Fadhil Gani | `padiil` |
| Front-end | Najwa Shafa Syahidah | `247007111052-lang` |
| Back-end, host back-end | Dwi Arbi Nugroho | `kashizuki` |
| Model prediksi, kontak UMKM (PIC) | Iqbal Mutaqin | menyusul |
| Definisi metrik, dataset deret waktu | Insiroh Amaliana | menyusul |
| Transkripsi nota, cleaning data | Fadil Darmawan (Fadil D.) | menyusul |

**Fadhil** (lead) dan **Fadil D.** (DS) adalah dua orang yang berbeda. Rahasia selalu ke Fadhil (lead, `padiil`).
