# Checklist Pengujian (Testing Checklist) — Website KAPPAMA

Dokumen ini memuat skenario pengujian komprehensif per fitur, per peran pengguna, pengujian batas waktu (auto-approve 24 jam), keamanan dasar, aksesibilitas, dan performa seluler.

---

## 1. Pengujian Matriks Hak Akses & Rute Terlarang

| Skenario Uji | Pengunjung (Anonim) | Anggota (Pending / Rejected) | Anggota (Active) | Admin Konten | Super Admin |
|---|:---:|:---:|:---:|:---:|:---:|
| Buka `/` (Beranda publik) | ✅ 200 OK | ✅ 200 OK | ✅ 200 OK | ✅ 200 OK | ✅ 200 OK |
| Buka `/profil/*`, `/program-kerja`, `/galeri` | ✅ 200 OK | ✅ 200 OK | ✅ 200 OK | ✅ 200 OK | ✅ 200 OK |
| Buka `/daftar` | ✅ Tampil tombol login | ➡️ Arahkan `/status` | ➡️ Arahkan `/anggota` | ➡️ Arahkan `/admin` | ➡️ Arahkan `/admin` |
| Buka `/onboarding` | ➡️ Redirect Login | ✅ Boleh (jika data belum lengkap) | ➡️ Arahkan `/anggota` | ➡️ Arahkan `/admin` | ➡️ Arahkan `/admin` |
| Buka `/status` | ➡️ Redirect Login | ✅ Tampil status & sisa waktu | ➡️ Arahkan `/anggota` | ✅ Boleh | ✅ Boleh |
| Buka `/anggota` (Direktori) | ❌ 401 / Redirect Login | ❌ 403 Ditolak (ke `/status`) | ✅ 200 OK | ✅ 200 OK | ✅ 200 OK |
| Buka `/profil-saya` | ❌ 401 Redirect | ✅ Boleh sunting profil | ✅ Boleh sunting profil | ✅ Boleh | ✅ Boleh |
| Buka `/admin/persetujuan` | ❌ 401 Redirect | ❌ 403 Forbidden | ❌ 403 Forbidden | ✅ 200 OK | ✅ 200 OK |
| Buka `/admin/program-kerja` & `/admin/galeri` | ❌ 401 Redirect | ❌ 403 Forbidden | ❌ 403 Forbidden | ✅ 200 OK | ✅ 200 OK |
| Buka `/admin/peran` (Manajemen Role) | ❌ 401 Redirect | ❌ 403 Forbidden | ❌ 403 Forbidden | ❌ 403 Forbidden | ✅ 200 OK |
| Buka `/admin/audit-log` & `/admin/ekspor` | ❌ 401 Redirect | ❌ 403 Forbidden | ❌ 403 Forbidden | ❌ 403 Forbidden | ✅ 200 OK |

---

## 2. Pengujian Batas Waktu Auto-Active 24 Jam (Unit & Integration Test)

- [ ] **Skenario T1 (23 jam 59 menit sejak submit):**
  - Akun pendaftar masih berstatus `pending`.
  - Percobaan membuka `/api/members` menghasilkan HTTP `403 Forbidden`.
  - Halaman `/status` menampilkan sisa waktu hitung mundur ~1 menit.
- [ ] **Skenario T2 (Tepat 24 jam 00 menit sejak submit):**
  - Kueri `getEffectiveStatus()` mengembalikan status `active` dengan flag `isAutoPromoted: true`.
  - Pengguna otomatis dapat mengakses `/anggota` (direktori).
  - Status tersimpan ke DB: `status = 'active'`, `approval_type = 'auto'`.
  - Riwayat tercatat di `audit_logs`.
- [ ] **Skenario T3 (Penolakan oleh Admin pada jam ke-12):**
  - Admin Konten menolak pendaftar dengan alasan wajib.
  - Status berubah menjadi `rejected`.
  - Pada jam ke-25 (lewat 24 jam dari waktu awal), status **TETAP** `rejected` (tidak auto-aktif).
- [ ] **Skenario T4 (Pengajuan Ulang oleh Pendaftar yang Ditolak):**
  - Pendaftar memperbaiki data dan mengirim ulang formulir.
  - Waktu `submitted_at` ter-reset ke `NOW()`.
  - Status kembali menjadi `pending`, hitungan 24 jam baru dimulai.

---

## 2.1 Uji Integrasi Otomatis (Vitest) — Fase 3

Berkas: `functions/api-authz.test.ts` (28 test), `functions/clerk-auth.test.ts` (16 test), dan `src/services/api.test.ts` (3 test). Jalankan dengan `pnpm test`.

Mock: `@neondatabase/serverless` (tagged-template tiruan) dan `functions/lib/clerk-auth` (sesi Clerk). Endpoint diuji langsung melalui `app.request()` Hono dengan `basePath /api`.

- [x] **Direktori 401/403:** pengunjung tanpa sesi `401`; anggota `pending` dan `rejected` `403`; anggota `active` `200`.
- [x] **UU PDP direktori:** `addressDetail` tidak pernah ada di payload; `whatsapp`/`email` menjadi `null` saat `hide_contact = true`.
- [x] **IDOR detail anggota:** anggota lain tidak menerima `addressDetail`; pemilik menerima; admin menerima dan memicu audit `ADMIN_VIEWED_ADDRESS_DETAIL`.
- [x] **Detail anggota non-aktif:** anggota `pending` menerima `403`.
- [x] **Peran:** Admin Konten ditolak `403` di `PUT /admin/users/:id/role`; Super Admin berhasil dan audit `USER_ROLE_CHANGED` tidak memuat email.
- [x] **Super Admin terakhir:** pencabutan ditolak `409 LAST_SUPER_ADMIN`.
- [x] **Penolakan:** alasan kosong `422`; audit `MEMBER_REJECTED` tidak menyimpan teks alasan.
- [x] **Auto-approve:** 23 jam 59 menit `pending`; tepat 24 jam `active`; 24 jam 01 menit `active`.
- [x] **Tolak lalu ajukan ulang:** status kembali `pending` dan `submitted_at` ter-reset.
- [x] **Tangguhkan setelah auto-aktif:** `suspend` pertama `200`, kedua `404`; `restore` mengembalikan `active`.
- [x] **Turnstile fail-closed:** tanpa `TURNSTILE_SECRET_KEY` dan saat `siteverify` menjawab gagal, onboarding `400 BOT_VERIFICATION_FAILED`.

- [x] **Kode alasan auth (BUG 1):** setiap `error.code` (`TOKEN_MISSING`, `TOKEN_MALFORMED`, `TOKEN_EXPIRED`, `TOKEN_NOT_YET_VALID`, `ISSUER_MISMATCH`, `AZP_MISMATCH`, `SIGNATURE_INVALID`, `JWKS_FETCH_FAILED`, `EMAIL_UNVERIFIED`, `CLERK_BACKEND_ERROR`) mengembalikan pesan yang sesuai dan log server hanya `[auth] code=<KODE> path=<path>` (tanpa token/email).
- [x] **Toleransi jam 10 detik:** `exp`/`nbf`/`iat` selisih ≤ 10 detik diterima; lebih dari itu ditolak dengan kode yang tepat.
- [x] **Issuer & azp:** issuer diturunkan dari `CLERK_PUBLISHABLE_KEY`; `azp` diizinkan bagi `CLERK_AUTHORIZED_PARTIES`, origin frontend API Clerk, dan `localhost`/`127.0.0.1` pada `pk_test_` (proxy Vite 5173 → Wrangler 8788).
- [x] **Sesi belum login:** pesan "Silakan login" hanya untuk `TOKEN_MISSING`; kode lain menampilkan pesan sesuai alasannya.
- [x] **Token segar & retry:** klien memakai `getToken({ skipCache: true })` setiap permintaan dan mengulang sekali pada `401` dengan token baru; `fetchProfile` tidak lagi menandai `incomplete` saat error.
- [x] **Lookup publik anti-500:** kelima endpoint lookup dapat diakses tanpa login; bila DB gagal balas `200` dengan `{ "data": [] }` dan log `code=LOOKUP_DB_ERROR`; hasil unik dan urut abjad (`Lainnya` di akhir).
- [x] **Seed idempotent (BUG 2):** `pnpm db:seed` dijalankan dua kali berturut-turut; jumlah tetap `universities 14, study_programs 84, industries 13, districts 12, villages 172, org_periods 1, org_leaders 4`.
- [x] **Prodi Polinema (BUG 3):** 36 entri kampus utama Malang (17 D4, 11 D3, 1 D2, 5 S2, 1 S3 + "Lainnya") dari polinema.ac.id, verifikasi 29 Oktober 2026; nama kanonik tanpa prefiks jenjang, `degree_level` terpisah, label dropdown menampilkan jenjang.

Status terakhir: `8 berkas uji, 89 test lulus`.

---

## 3. Pengujian Privasi & Perlindungan Data (UU PDP)

- [ ] **Kebocoran Alamat Detail:**
  - Ambil respons JSON dari endpoint `GET /api/members` dan `GET /api/members/:username`.
  - Pastikan properti `addressDetail` **TIDAK ADA** dalam payload respons JSON.
- [ ] **Saklar Sembunyikan Kontak (`hide_contact`):**
  - Anggota A menyalakan opsi "Sembunyikan kontak saya dari direktori".
  - Anggota B melihat profil Anggota A di direktori: field WhatsApp dan Email tampil sebagai `null` / tertutup.
  - Admin Konten atau Super Admin melihat profil Anggota A: nomor kontak tetap dapat dilihat untuk keperluan validasi.
- [ ] **Audit Trail Akses Data Sensitif:**
  - Setiap kali admin membuka detail lengkap anggota atau mengekspor data, periksa tabel `audit_logs` untuk memastikan nama admin, waktu, dan aksi tercatat.
  - Pastikan metadata audit log tidak membocorkan plain password, alamat lengkap, atau token.

---

## 4. Pengujian Unggahan Berkas (Uploads)

- [ ] Unggah foto dengan ukuran > 5 MB: Ditolak oleh validasi klien dan server (`400 Bad Request`).
- [ ] Unggah file bukan gambar (misal: file `.exe` atau `.sh` yang diubah ekstensi menjadi `.jpg`): Ditolak oleh server berbasis pemeriksaan Magic Number MIME type.
- [ ] Unggah foto valid: Berhasil dikompresi menjadi WebP dengan ukuran ≤ 400 KB di Cloudinary (`StorageService`).
- [ ] Unggah PDF AD/ART dengan ukuran > 10 MB: Ditolak oleh server.
- [ ] Batas maksimal jumlah foto: Uji coba mengunggah foto ke-31 pada Program Kerja ditolak sistem.

---

## 5. Pengujian Responsivitas & Kinerja Mobile

- [x] Buka semua halaman publik pada viewport 360px (lebar layar smartphone kecil). Pastikan tidak ada horizontal scrollbar liar (*overflow-x*).
- [x] Navbar mobile: Menu hamburger responsif, mudah ditutup, dan link navigasi dapat diklik tanpa tumpang tindih.
- [x] PDF Viewer AD/ART: Tampil tertanam atau menampilkan tombol alternatif unduh langsung di peramban mobile (iOS Safari & Android Chrome).
- [x] Sematan video YouTube menggunakan domain `youtube-nocookie.com` dengan atribut `loading="lazy"`.
- [x] Seluruh teks narasi pengurus dan foto bertanda `[Placeholder - Menunggu Teks/Foto Resmi Pengurus]`.
- [ ] Lighthouse Mobile Audit (Target: Performance ≥ 85, Accessibility ≥ 90, SEO ≥ 90).

---

## 6. Verifikasi Modul Halaman Publik (Fase 2)
- [x] **Beranda (`/`):** Hero section, quick links card, 4 pilar keunggulan, proker unggulan, kilas galeri, CTA banner, footer multi-kolom.
- [x] **Profil (`/profil`):** Definisi organisasi resmi PRD, sejarah placeholder, kontak sekretariat.
- [x] **Visi & Misi (`/profil/visi-misi`):** Pernyataan visi dan 4 butir misi terstruktur.
- [x] **Struktur Organisasi (`/profil/struktur`):** Filter/pemilih periode (2026/2027 dan 2025/2026), 4 jabatan inti (Pembina, Penasihat, Ketua, Wakil Ketua Umum).
- [x] **AD / ART (`/profil/ad-art`):** Penampil dokumen PDF tertanam (`<object>`), tombol unduh, tombol buka di tab baru, arsip riwayat versi.
- [x] **Program Kerja (`/program-kerja`):** Pencarian teks, filter tahun, filter universitas mitra, kartu responsif, empty state.
- [x] **Detail Program Kerja (`/program-kerja/:slug`):** Deskripsi rinci, tujuan, sasaran peserta, penanggung jawab, galeri foto, video YouTube.
- [x] **Galeri (`/galeri` & `/galeri/:slug`):** Grid album per tahun, jumlah foto, lightbox modal pratinjau foto, video aftermovie.
- [x] **Pendaftaran (`/daftar`):** Ringkasan syarat 12 kecamatan Pacitan, alur 3 langkah, tombol pendaftaran Google.
- [x] **Kebijakan Privasi & Syarat Penggunaan:** Kepatuhan UU PDP No. 27/2022, ditandai draf menunggu tinjauan pengurus.
- [x] **Halaman 404:** Tampilan error route ramah pengguna dengan tombol kembali ke beranda.

---

## 7. Verifikasi Panel Konten (Fase 4A)

### 7.1 Otorisasi & Peran
- [ ] Anonim membuka `/admin`, `/admin/program-kerja`, `/admin/galeri`: diarahkan ke login; panggilan API `/api/admin/content/*` dan `/api/admin/uploads/signature` membalas `401`.
- [ ] Login sebagai `member` membuka `/admin`: halaman penolakan akses tampil, menu admin tidak dirender, dan API membalas `403 FORBIDDEN`.
- [ ] Login sebagai `content_admin`: sidebar menampilkan Dashboard, Persetujuan, Program Kerja, Galeri, Profil Organisasi, Struktur, AD/ART.
- [ ] Login sebagai `super_admin`: seluruh menu tampil dan semua endpoint konten dapat dipakai.
- [ ] Draf program/album tidak muncul di `/program-kerja`, `/galeri`, beranda, maupun `/api/public/*`; membuka slug draf langsung membalas `404`.
- [ ] Setiap kali menyimpan/menghapus/menerbitkan konten, baris baru `audit_logs` bertindak `CONTENT_*` muncul tanpa judul/deskripsi lengkap di metadata.

### 7.2 Profil, Struktur, AD/ART
- [ ] Ubah Tentang/Visi/Misi, simpan, lalu muat ulang `/profil` dan `/profil/visi-misi`: teks baru tampil, misi tampil berurutan.
- [ ] Tambah periode baru, isi 4 jabatan inti, tandai aktif, lalu pilih periode pada `/profil/struktur`: data berpindah sesuai periode.
- [ ] Hapus pengurus dengan foto: baris hilang dari daftar admin dan foto hilang dari Cloudinary.
- [ ] Unggah PDF AD/ART ≤ 10 MB: berkas muncul di `/profil/ad-art` dan dapat diunduh. Berkas > 10 MB atau bukan PDF ditolak dengan pesan ramah.
- [ ] Jika Cloudinary menolak PDF: isi kolom tautan Google Drive atau `/docs/ad-art-kappama-sample.pdf`, simpan, lalu pastikan tautan terbuka dari halaman publik.

### 7.3 Program Kerja & Galeri
- [ ] Buat program baru: isi judul, slug, tahun, ringkasan, deskripsi, unggah sampul; simpan sebagai draf dan pastikan belum tampil di publik.
- [ ] Unggah beberapa foto sekaligus (batas 30/program, 60/album): progres unggah tampil, foto masuk berurutan, kaption dapat diubah, dan urutan dapat disimpan.
- [ ] Tambah video YouTube dengan URL `watch`, `youtu.be`, dan `embed`: hanya ID yang disimpan, iframe di halaman detail memakai `youtube-nocookie.com`.
- [ ] Coba unggah foto ke-31 (program) atau ke-61 (album): ditolak dengan kode `MEDIA_LIMIT`.
- [ ] Terbitkan program/album: muncul di halaman publik dan filter tahun/universitas. Kembalikan ke draf: hilang dari publik.
- [ ] Hapus program/album: hilang dari panel dan publik, seluruh foto beserta sampul terhapus dari penyimpanan.

### 7.4 Validasi Unggahan
- [ ] Unggah `.txt` yang diubah menjadi `.jpg`: ditolak server (`422 VALIDATION_ERROR`), bukan hanya oleh klien.
- [ ] Unggah gambar > 5 MB: ditolak dengan pesan ukuran maksimal.
- [ ] Unggah PDF pada AD/ART > 10 MB atau bertipe lain: ditolak `422`.
- [ ] Tanpa kredensial Cloudinary: panel menampilkan pesan penyimpanan belum dikonfigurasi (`503 STORAGE_NOT_CONFIGURED`) dan menawarkan kolom tautan cadangan.

### 7.5 UI & Aksesibilitas
- [ ] Semua formulir memiliki label, pesan galat terbaca pembaca layar, dan fokus terlihat jelas.
- [ ] Tombol hapus selalu memunculkan dialog konfirmasi sebelum eksekusi.
- [ ] Halaman admin duiji pada 360px dan desktop: sidebar dapat dibuka/tutup di mobile, tidak ada horizontal scroll.
- [ ] State loading (skeleton), kosong, galat, dan toast sukses tampil pada setiap halaman admin.

---

## 8. Uji Otomatis Panel Admin Lanjutan (Fase 4B)

Berkas uji baru: `shared/utils/export-builder.test.ts` (5 test) dan `functions/admin-4b.test.ts` (10 test).

- [x] **Matriks otorisasi 3 peran:** `member` ditolak `403` di seluruh endpoint Fase 4B; `content_admin` boleh antrean & anggota tetapi `403` di peran, statistik, ekspor, master data, dan audit log; `super_admin` boleh seluruh endpoint.
- [x] **Proteksi target Super Admin:** `content_admin` ditolak `403` saat mencoba menyunting atau menangguhkan anggota yang berstatus peran `super_admin`.
- [x] **Validasi unik edit anggota:** `PUT /api/admin/members/:id` menolak `409 USERNAME_TAKEN` dan `409 WHATSAPP_TAKEN`, serta mencatat `MEMBER_UPDATED` hanya berisi nama kolom yang berubah (`changedFields`) tanpa PII.
- [x] **Perlindungan Super Admin terakhir:** `PUT /api/admin/users/:id/role` mengembalikan `409 LAST_SUPER_ADMIN`.
- [x] **Aksi massal & auto-approve 24 jam:** tolak massal tanpa alasan `422`; pendaftar yang melewati 24 jam dipromosikan otomatis lewat `getEffectiveStatus()` dan tidak ditimpa oleh penolakan.
- [x] **Ekspor CSV & XLSX anti-formula-injection:** payload `=`, `+`, `-`, `@`, `\t`, `\r` (termasuk spasi di depan) diawali petik tunggal `'`; kolom dibatasi allowlist PRD; audit `MEMBERS_EXPORTED` tidak memuat data pribadi.
- [x] **Master data aman:** penghapusan data terpakai menonaktifkan (`is_active = false`), prodi duplikat per `(university_id, name, degree_level)` ditolak `409`.

---

## 9. Panduan Uji Manual Super Admin — Fase 4A & Fase 4B

Panduan langkah demi langkah berikut disiapkan untuk dijalankan langsung oleh pemilik proyek menggunakan akun **Super Admin**.

### Prasyarat Lingkungan
1. Jalankan frontend (`pnpm dev`) dan Pages Functions (`pnpm dev:functions`) di lingkungan lokal, atau buka deployment `*.pages.dev`.
2. Pastikan `/api/health` menampilkan `version: "0.6.0"`, `database.status: "ok"`, `clerkConfigured: true`, dan `storage.provider: "cloudinary"`.
3. Login menggunakan akun Google yang terdaftar sebagai `super_admin` (`BOOTSTRAP_SUPER_ADMIN_EMAIL`).
4. *(Opsional jika pendaftar dummy belum tersedia di DB dev)* Untuk menguji antrean persetujuan pada akun dummy `calon.pendaftar@gmail.com` (`dian_permatasari`), jalankan secara sadar `SEED_DUMMY_MEMBERS=true node db/seed-members.js` (PowerShell: `$env:SEED_DUMMY_MEMBERS="true"; node db/seed-members.js`). Setelah seluruh uji selesai, bersihkan kembali dengan `db/cleanup-dummy.js`.

---

### 9.1 Skenario Uji Manual Fase 4A (Manajemen Konten)

| ID | Skenario | Langkah Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| **M-4A-1** | **Unggah Foto & Video Program Kerja + Cek Draf Tidak Bocor** | 1. Buka `/admin/program-kerja` → klik **Tambah Program**.<br>2. Isi judul (mis. `Uji Draf Bakti Sosial`), slug `uji-draf-baksos`, tahun `2026`, ringkasan, deskripsi, biarkan status **Draf**.<br>3. Unggah 1 foto sampul (JPG/PNG/WebP ≤ 5 MB), simpan.<br>4. Di halaman edit program, unggah 2–3 foto galeri sekaligus dan tambahkan 1 tautan video YouTube (`https://youtu.be/...`), ubah kaption/urutan.<br>5. Buka jendela incognito/tanpa login ke `/program-kerja` dan `/program-kerja/uji-draf-baksos`.<br>6. Kembali ke `/admin/program-kerja`, klik tombol **Terbitkan**, lalu muat ulang `/program-kerja/uji-draf-baksos` di incognito. | - Progres unggah tampil; foto terkompresi WebP dan muncul pratinjau.<br>- Saat berstatus **Draf**: tidak tampil di `/program-kerja` maupun beranda, dan `/program-kerja/uji-draf-baksos` menampilkan halaman tidak ditemukan (`404`).<br>- Saat **Diterbitkan**: langsung tampil di publik lengkap dengan galeri foto dan iframe `youtube-nocookie.com`. | [ ] |
| **M-4A-2** | **Penolakan Unggahan Tidak Valid** | 1. Pada unggahan foto program/album, coba pilih berkas > 5 MB atau berkas `.txt` yang diganti ekstensi menjadi `.jpg`.<br>2. Pada `/admin/ad-art`, coba pilih berkas bukan PDF atau PDF > 10 MB. | Sistem menolak unggahan dengan pesan ramah berbahasa Indonesia (`422 VALIDATION_ERROR`) dan tidak menyimpan berkas ke Cloudinary. | [ ] |
| **M-4A-3** | **Unggah PDF AD/ART & Cadangan Tautan** | 1. Buka `/admin/ad-art`, isi judul & tanggal berlaku, centang **Aktif**.<br>2. Unggah berkas PDF ≤ 10 MB lalu simpan.<br>3. Buka `/profil/ad-art` di tab publik/incognito: cek viewer PDF & tombol **Unduh PDF**.<br>4. *Jika Cloudinary akun gratis memblokir pengiriman PDF:* isi kolom cadangan tautan dengan tautan Google Drive (akses siapa saja memiliki tautan) atau `/docs/ad-art-kappama-sample.pdf`, simpan, lalu uji ulang `/profil/ad-art`. | - Hanya 1 dokumen AD/ART yang berstatus aktif; versi lama masuk riwayat.<br>- Viewer PDF dan tombol unduh bekerja di desktop dan mobile (360px), baik lewat Cloudinary maupun tautan cadangan. | [ ] |
| **M-4A-4** | **Galeri Album (Draf vs Terbit) & Hapus Berkonfirmasi** | 1. Buka `/admin/galeri` → **Tambah Album**, simpan sebagai **Draf**, cek tidak muncul di `/galeri`.<br>2. Unggah beberapa foto, terbitkan, cek lightbox di `/galeri/:slug`.<br>3. Klik **Hapus** pada album uji. | - Muncul dialog konfirmasi sebelum hapus.<br>- Setelah dikonfirmasi, album hilang dari panel dan halaman publik, serta aset Cloudinary terhapus. | [ ] |
| **M-4A-5** | **Profil Organisasi, Struktur Periode & Anti-XSS** | 1. Di `/admin/profil-organisasi`, masukkan teks uji yang mengandung `<script>alert(1)</script>` pada Tentang/Visi/Misi lalu simpan.<br>2. Di `/admin/struktur`, tambah periode/pengurus uji lalu cek `/profil`, `/profil/visi-misi`, dan `/profil/struktur`. | - Tag `<script>` dibuang server dan tidak pernah dieksekusi di browser.<br>- Perubahan tampil sesuai periode aktif di halaman publik. | [ ] |

---

### 9.2 Skenario Uji Manual Fase 4B (Anggota, Peran, Statistik, Ekspor, Master Data, Audit Log)

| ID | Skenario | Langkah Uji | Hasil yang Diharapkan | Status |
|---|---|---|---|:---:|
| **M-4B-1** | **Antrean Persetujuan: Detail, Tolak & Setujui (`calon.pendaftar`)** | 1. Buka `/admin/persetujuan`. Cari pendaftar dummy **Dian Permatasari** (`dian_permatasari` / `calon.pendaftar@gmail.com`).<br>2. Periksa tampilan **Sisa auto-approve** (< 24 jam).<br>3. Klik **Detail** untuk melihat data lengkap termasuk Alamat Detail.<br>4. Uji tombol **Tolak** dengan alasan kosong (harus tertahan), lalu isi alasan ≥ 3 karakter dan konfirmasi tolak.<br>5. *(Opsional uji setujui & aksi massal)* Jika ingin menguji **Setujui** atau **Setujui Terpilih**, reset status dummy kembali `pending` (atau daftar akun uji kedua), centang kotak pilih, lalu klik **Setujui Terpilih** dan konfirmasi dialog. | - Sisa waktu 24 jam tampil akurat.<br>- Membuka **Detail** menampilkan alamat detail dengan label audit dan mencatat `ADMIN_VIEWED_ADDRESS_DETAIL`.<br>- Tolak mewajibkan alasan ≥ 3 karakter; akun berpindah status ke `rejected` dan hilang dari antrean pending.<br>- Setujui/aksi massal memunculkan konfirmasi lalu mengubah status ke `active` (`approval_type = manual`). | [ ] |
| **M-4B-2** | **Manajemen Anggota: Filter, Edit + Validasi Unik, Suspend & Pulihkan** | 1. Buka `/admin/anggota`. Uji filter status, tipe (Mahasiswa Aktif/Alumni), kampus, angkatan, kecamatan, dan pencarian nama.<br>2. Klik **Edit** pada salah satu anggota dummy (mis. `bagas_pacitan`): coba ubah `username` atau `whatsapp` menjadi milik anggota lain (`sitirahma` / `+6282198765432`) lalu simpan.<br>3. Ubah kembali ke data valid (mis. ubah angkatan atau kota kerja), simpan.<br>4. Klik **Tangguhkan** pada `bagas_pacitan`: pastikan alasan ≥ 3 karakter wajib diisi, lalu konfirmasi.<br>5. Cek status berubah menjadi `suspended`, lalu klik **Pulihkan**, isi alasan ≥ 3 karakter, dan konfirmasi. | - Filter & pagination berfungsi.<br>- Username/WA duplikat ditolak dengan pesan konflik (`409 USERNAME_TAKEN` / `409 WHATSAPP_TAKEN`).<br>- Edit valid tersimpan dan toast sukses muncul.<br>- Suspend mengubah status ke `suspended`; Pulihkan mengembalikan status ke `active`. | [ ] |
| **M-4B-3** | **Manajemen Peran & Perlindungan `LAST_SUPER_ADMIN`** | 1. Buka `/admin/peran`.<br>2. Periksa baris akun Super Admin Anda sendiri saat jumlah Super Admin = 1: pastikan dropdown peran terkunci (`disabled`).<br>3. Ubah peran akun uji lain dari `Anggota` → `Admin Konten`, konfirmasi dialog.<br>4. *(Jika login dengan akun Admin Konten uji)* Buka `/admin`: pastikan menu **Khusus Super Admin** tidak tampil dan akses langsung ke `/admin/peran`, `/admin/ekspor`, `/admin/master-data`, `/admin/audit-log` menampilkan halaman penolakan akses; serta di `/admin/anggota` baris Super Admin bertanda **Dilindungi**.<br>5. Kembalikan peran akun uji ke `Anggota`. | - Super Admin terakhir tidak dapat dicabut baik di UI maupun di server (`409 LAST_SUPER_ADMIN`).<br>- Peran berpindah mulus dengan dialog konfirmasi.<br>- `Admin Konten` tidak dapat mengakses fitur khusus Super Admin maupun menyunting/menangguhkan Super Admin. | [ ] |
| **M-4B-4** | **Dashboard Statistik & Grafik Aksesibel** | 1. Buka `/admin` sebagai Super Admin.<br>2. Periksa angka kartu ringkasan dan 5 grafik: Aktif vs Alumni, Tren Pendaftar per Bulan, per Perguruan Tinggi, per Angkatan, dan per 12 Kecamatan Pacitan.<br>3. Klik tombol **Tabel Alternatif** pada setiap grafik, lalu klik **Lihat Grafik** kembali.<br>4. Cek tampilan pada lebar layar 360 px (DevTools Mobile). | - Seluruh angka cocok dengan data database nyata.<br>- Setiap grafik memiliki mode tabel alternatif dengan persentase dan tidak ada horizontal overflow di 360 px. | [ ] |
| **M-4B-5** | **Ekspor Data CSV & XLSX + Cek Anti Formula Injection** | 1. Buka `/admin/ekspor`.<br>2. Pilih filter (mis. Status: `Semua Status`), uji toggle kolom (mis. **Standar** tanpa Alamat Detail, lalu coba sertakan Alamat Detail).<br>3. Pilih format **CSV (.csv)** → klik **Unduh Data** → konfirmasi dialog UU PDP.<br>4. Ulangi dengan format **Excel (.xlsx)**.<br>5. Buka kedua berkas di Excel/LibreOffice dan periksa kolom `WhatsApp` (`+62...`) serta teks diawali `=`/`+`/`-`/`@` bila ada.<br>6. Periksa tab Network DevTools: pastikan URL ekspor tidak memuat token autentikasi. | - Dialog konfirmasi UU PDP tampil sebelum unduhan.<br>- Kedua berkas `.csv` dan `.xlsx` terbuka normal tanpa korup.<br>- Nomor `+62...` atau sel berawalan karakter formula diawali petik tunggal (`'`) sehingga aman dari formula injection.<br>- Token dikirim hanya di header `Authorization`. | [ ] |
| **M-4B-6** | **Master Data & Dropdown Bebas Duplikat** | 1. Buka `/admin/master-data`.<br>2. Pada tab **Perguruan Tinggi**: pastikan 24 kampus Malang tercantum (0 duplikat). Tambah 1 kampus uji baru, ubah, lalu hapus (terhapus permanen karena belum dipakai).<br>3. Coba klik **Nonaktifkan** pada kampus yang sudah dipakai prodi/anggota (mis. UB): pastikan status berubah **Nonaktif**, bukan terhapus — lalu aktifkan kembali via **Edit**.<br>4. Pada tab **Program Studi**: coba tambah prodi yang sudah ada dengan kampus & jenjang sama (mis. POLINEMA `D4 Teknik Elektronika`) → harus ditolak `409`.<br>5. Buka tab **Wilayah Pacitan**: verifikasi 12 kecamatan & 172 desa/kelurahan tampil baca-saja.<br>6. Cek dropdown kampus & prodi pada `/onboarding` dan `/anggota`. | - Data master terpakai tidak pernah terhapus permanen (hanya dinonaktifkan).<br>- Prodi duplikat per `(kampus, nama, jenjang)` ditolak `409`.<br>- Dropdown `/onboarding` dan `/anggota` rapi, urut abjad (`Lainnya` di akhir), dan tanpa duplikat. | [ ] |
| **M-4B-7** | **Audit Log Baca-Saja & Kepatuhan UU PDP** | 1. Buka `/admin/audit-log`.<br>2. Uji filter **Aktor**, **Aksi** (mis. `MEMBERS_EXPORTED`, `MEMBER_UPDATED`, `MEMBER_APPROVED`, `MEMBER_REJECTED`, `MEMBER_SUSPENDED`, `ADMIN_VIEWED_ADDRESS_DETAIL`, `CONTENT_*`, `MASTER_*`), dan rentang **Dari/Sampai Tanggal**.<br>3. Periksa isi kolom **Metadata Aman** pada setiap baris. | - Seluruh aksi uji M-4A & M-4B tercatat kronologis.<br>- Tidak ada tombol edit/hapus (baca-saja).<br>- Kolom metadata **tidak memuat** alamat detail, nomor WA, email, password/token, atau teks alasan penolakan mentah. | [ ] |
| **M-4B-8** | **Pembersihan Akun Dummy Pasca-Uji** | 1. Setelah seluruh uji manual selesai, jalankan dry-run di terminal:<br>`node db/cleanup-dummy.js`<br>2. Verifikasi daftar yang tampil hanya berawalan `user_dummy_*` dan tidak ada akun asli.<br>3. Jalankan penghapusan permanen:<br>`node db/cleanup-dummy.js --confirm` | - Dry-run hanya menampilkan daftar tanpa menghapus data.<br>- Dengan `--confirm`, hanya akun `user_dummy_*` beserta profil/alumni terkait yang terhapus; akun Super Admin dan anggota asli tetap utuh. | [ ] |
