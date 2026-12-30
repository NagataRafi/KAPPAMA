# Keamanan & Perlindungan Privasi Data — Website KAPPAMA

Dokumen ini memuat model ancaman, protokol mitigasi, kepatuhan terhadap Undang-Undang Pelindungan Data Pribadi (UU PDP No. 27 Tahun 2022), serta tata kelola serah terima akses kepengurusan KAPPAMA.

---

## 1. Kepatuhan UU Pelindungan Data Pribadi (UU No. 27/2022)

Sebagai organisasi yang memproses data pribadi mahasiswa dan pelajar, KAPPAMA menerapkan prinsip dasar pelindungan data:
1. **Dasar Hukum & Persetujuan Eksplisit:** 
   - Setiap pendaftar wajib mencentang persetujuan pemrosesan data saat onboarding. Waktu (*timestamp*) dan versi klausul persetujuan disimpan di kolom `consent_at` dan `consent_version`.
2. **Minimisasi Data & Pembatasan Tujuan:**
   - Hanya mengumpulkan data yang relevan untuk kebutuhan keorganisasian dan jejaring alumni.
   - Kolom detail alamat (`address_detail`: RT/RW/Dusun) digolongkan sebagai **data sensitif/pribadi ketat**. Data ini **hanya** dapat diakses oleh pemilik data dan pengurus (Admin Konten / Super Admin) untuk verifikasi. Data ini **TIDAK PERNAH** dikembalikan pada endpoint direktori anggota umum.
3. **Privasi Komunikasi:**
   - Nomor WhatsApp dan email dilengkapi saklar pengaturan `hide_contact`. Jika diaktifkan anggota, kontak tidak akan ditampilkan kepada sesama anggota biasa di direktori.
4. **Hak Subjek Data:**
   - **Hak Akses & Koreksi:** Setiap anggota dapat melihat dan memperbarui data profilnya melalui menu `/profil-saya`.
   - **Hak Penghapusan (Right to be Forgotten):** Anggota berhak mengajukan permohonan penonaktifan atau penghapusan data secara mandiri atau melalui Super Admin.
   - **Hak Portabilitas Data:** Fasilitas ekspor data diri mandiri dalam format terstruktur.

---

## 2. Model Ancaman & Kontrol Keamanan

| Vektor Ancaman | Risiko | Kontrol Mitigasi Teknis |
|---|---|---|
| **Bot Scraping & Registrasi Massal** | Spam database, kehabisan kuota gratis, data palsu | Cloudflare Turnstile diverifikasi di server; rate-limiting per IP pada endpoint onboarding; proteksi bot bawaan Clerk |
| **Insecure Direct Object Reference (IDOR)** | Anggota mengedit profil orang lain atau mengakses data sensitif anggota lain | Verifikasi kepemilikan data (`userId === auth.userId`) atau validasi peran admin (`role IN ('content_admin', 'super_admin')`) di tingkat server |
| **Cross-Site Scripting (XSS)** | Penyusupan script melalui deskripsi program kerja, profil, atau nama pengurus | Konten **tidak menerima HTML**: tag dibuang di server (`stripHtmlTags`), klien merender sebagai teks React (auto-escape). YouTube hanya disimpan sebagai ID 11 karakter hasil ekstraksi server. Ditambah CSP ketat melalui Cloudflare `_headers`. |
| **Data Exfiltration oleh Pihak Ketiga** | Kebocoran data direktori | Seluruh endpoint direktori `/api/members/*` mewajibkan token JWT Clerk dengan status keanggotaan `active`; pencarian tidak diindeks mesin pencari (`robots.txt: Disallow /anggota/`, `noindex`) |
| **Penyalahgunaan Akun Admin** | Admin mengekspor atau menyunting data tanpa tanggung jawab | Setiap aktivitas ekspor data, persetujuan, penolakan, penangguhan (*suspend*), dan perubahan peran dicatat permanen di `audit_logs` |
| **Penyusupan Berkas Unggahan** | Unggahan malware / eksekusi skrip berbahaya lewat file gambar | Validasi MIME type & ekstensi gambar; upload menggunakan direct signed upload Cloudinary berumur pendek yang dibatasi folder dan ukuran; `CLOUDINARY_API_SECRET` tersimpan aman di server dan tidak pernah terekspos ke klien |
| **Pemalsuan Identitas / Sesi** | Penyerang mengaku sebagai anggota atau admin | Server hanya menerima JWT Clerk yang ditandatangani Clerk (RS256, JWKS `https://api.clerk.com/v1/jwks`, cek `exp`/`nbf`). Email diambil dari Clerk Backend API dan wajib berstatus `verified`. Header `X-Clerk-User-Id` dan `X-User-Email` diabaikan sepenuhnya. Tanpa `CLERK_SECRET_KEY`, semua endpoint terautentikasi gagal tertutup (`401`). |
| **Verifikasi Bot Gagal Terbuka** | Pendaftaran tanpa Turnstile saat konfigurasi kosong | `verifyTurnstileToken()` fail-closed: `TURNSTILE_SECRET_KEY` kosong atau `siteverify` gagal berarti `400 BOT_VERIFICATION_FAILED`. Pintasan token uji dihapus; kunci uji Cloudflare tetap lewat `siteverify`. |

### 2.1 Cakupan Audit Log Wajib

| Aksi | Aktor | Data yang dicatat | Data pribadi yang DILARANG dicatat |
|---|---|---|---|
| `ONBOARDING_SUBMITTED` | Pendaftar | tipe anggota, tahun angkatan | nama, WA, alamat, email |
| `MEMBER_APPROVED` / `MEMBER_REJECTED` / `MEMBER_AUTO_APPROVED` | Admin / Sistem | tipe persetujuan (`manual`/`auto`), penanda `bulk`, penanda `reasonProvided` | teks alasan penolakan, nama, WA |
| `MEMBER_UPDATED` | Admin Konten / Super Admin | daftar nama kolom yang berubah (`changedFields`) | nilai lama/baru data pribadi |
| `MEMBER_SUSPENDED` / `MEMBER_RESTORED` | Admin Konten / Super Admin | status tujuan, penanda `reasonProvided` | teks alasan, data profil |
| `USER_ROLE_CHANGED` | Super Admin | peran lama dan baru | email/nama pengguna |
| `SUPER_ADMIN_BOOTSTRAPPED` | Sistem | sumber bootstrap (`bootstrap_email`) | email bootstrap |
| `ADMIN_VIEWED_ADDRESS_DETAIL` | Admin | ID profil, nama field (`address_detail`), kanal akses | isi alamat |
| `MEMBERS_EXPORTED` | Super Admin | format (`csv`/`xlsx`), jumlah baris, daftar kolom, penanda filter | nama, email, WA, kata pencarian |
| `MASTER_*` | Super Admin | aksi CRUD/nonaktifkan, ID entitas, status aktif | — |
| `CONTENT_*` (mis. `CONTENT_PROGRAM_CREATED`, `CONTENT_PROGRAM_PUBLISHED`, `CONTENT_ALBUM_DELETED`) | Admin Konten / Super Admin | aksi, ID entitas, status, tipe media | judul/deskripsi lengkap, isi PDF, URL berkas |
| `CONTENT_BYLAWS_*` | Admin Konten / Super Admin | ID dokumen, status aktif | isi/tembusan PDF |

---

## 3. Analisis Risiko Fitur Auto-Aktif 24 Jam

PRD menetapkan bahwa jika pendaftar berstatus `pending` selama 24 jam tanpa ditolak oleh admin, statusnya berubah otomatis menjadi `active` (`approval_type = 'auto'`).

### Potensi Risiko:
Pendaftar yang bukan mahasiswa Pacitan (misal: spammer) bisa mendapatkan akses ke direktori anggota dan melihat nama serta profil anggota lain setelah 24 jam jika admin luput memeriksa antrean.

### Prosedur Mitigasi:
1. **Penyaringan Awal Ketat di Onboarding:**
   - Pendaftar wajib memilih Kecamatan yang valid dari 12 Kecamatan di Pacitan.
   - Validasi Turnstile wajib lulus sebelum data masuk status `pending`.
2. **Notifikasi Rutin:**
   - Ringkasan email transaksional dikirimkan kepada Super Admin saat ada antrean pendaftar baru yang menunggu tinjauan.
3. **Pemberian Hak Penangguhan Belakangan:**
   - Admin Konten dan Super Admin memiliki tombol langsung `Tangguhkan (Suspend)` dan `Tolak` pada setiap anggota yang telah terlanjur aktif jika ditemukan ketidaksesuaian data di kemudian hari.
4. **Pernyataan Kerahasiaan Pengurus:**
   - Seluruh pemegang peran Admin Konten dan Super Admin diwajibkan menyetujui pakta integritas kerahasiaan data keanggotaan KAPPAMA.

---

## 4. Retensi Data & Keamanan Cadangan (Backup)

- **Masa Retensi:** Data anggota aktif disimpan selama berstatus mahasiswa di Malang. Saat lulus, anggota dialihkan ke tipe `alumni`.
- **Soft-Delete:** Akun yang dihapus oleh pengguna akan ditandai `deleted_at = NOW()` dan disembunyikan dari seluruh kueri publik maupun internal. Data fisik akan dibersihkan secara terjadwal setelah periode tenggang 30 hari.
- **Pencatatan Audit Trail:** Berkas log di tabel `audit_logs` tidak mencantumkan nilai data sensitif mentah (misal: dilarang mencatat plaintext nomor WhatsApp, alamat lengkap, atau password/token), melainkan hanya referensi field yang berubah dan ID aktor.

---

## 5. Prosedur Pergantian Pengurus (Handover Protocol)

Untuk menjamin kelangsungan akses dan mencegah terkunci saat pergantian kepengurusan tahunan KAPPAMA:
1. **Aturan Minimal Super Admin:** Sistem database menolak penurunan peran atau penonaktifan jika hanya tersisa 1 (satu) Super Admin aktif di organisasi.
2. **Prosedur Serah Terima Tahunan:**
   - Super Admin demisioner mengangkat minimal 2 (dua) orang pengurus baru terpilih (misal: Ketua Umum dan Sekretaris Jenderal baru) menjadi `super_admin` melalui menu `/admin/peran`.
   - Pengurus baru mengonfirmasi akses mereka berhasil.
   - Peran pengurus demisioner diturunkan menjadi `member` atau `alumni`.
   - Seluruh mutasi peran ini tercatat otomatis di `audit_logs`.
3. **Prosedur Darurat (Emergency Recovery):**
   - Jika seluruh admin kehilangan akses, pemilik proyek dapat memanfaatkan environment variable darurat `BOOTSTRAP_SUPER_ADMIN_EMAIL` di Cloudflare Pages untuk mengembalikan hak akses akun resmi organisasi.

---

## 6. Kontrol Konten & Unggahan Berkas (Fase 4A)

### 6.1 Otorisasi Panel Konten
- Seluruh endpoint `/api/admin/content/*` dan `/api/admin/uploads/signature` memeriksa sesi Clerk **dan** peran pada tabel `users`. Tanpa sesi → `401`; peran `member`/`alumni`/`pending` → `403 FORBIDDEN`.
- UI `/admin` hanya alat bantu: sidebar menyembunyikan menu sesuai peran, tetapi penolakan sebenarnya terjadi di server. Tidak ada data yang bergantung pada pemeriksaan klien.
- Draf (`status = 'draft'`) tidak pernah dikembalikan oleh endpoint publik. Uji regresi di `functions/content-authz.test.ts` memverifikasi filter `status = 'published' AND deleted_at IS NULL`.

### 6.2 Unggahan Gambar & PDF
- Klien tidak pernah memegang `CLOUDINARY_API_SECRET`. Server membuat tanda tangan unggah (`POST /api/admin/uploads/signature`) dengan `public_id` acak (`crypto.randomUUID()`) dan folder tertutup (`kappama/programs|albums|leaders|org|bylaws`).
- Validasi ganda: klien memeriksa tipe/ukuran sebelum mengirim, server memvalidasi ulang `contentType` dan `bytes` (gambar JPG/PNG/WebP ≤ 5 MB, PDF ≤ 10 MB). Tipe di luar daftar → `422 VALIDATION_ERROR`.
- `allowed_formats` ikut ditandatangani sehingga Cloudinary menolak ekstensi lain meskipun permintaan dimanipulasi.
- Nama berkas asli tidak dipakai; URL publik hanya memuat `public_id` acak sehingga tidak membocorkan nama pengunggah atau nama kegiatan internal.
- Aset dihapus saat entri dihapus (foto program/album, foto pengurus, logo, PDF AD/ART). Path statis `/docs/...` dan URL eksternal (mis. Google Drive) dilewati karena bukan milik penyimpanan.

### 6.3 Cadangan Dokumen AD/ART
Cloudinary free dapat menolak **delivery** PDF (kebijakan akun). Bila itu terjadi:
1. Unggah PDF ke Google Drive dengan izin "siapa saja yang memiliki tautan", lalu tempel tautan pada kolom "Atau tautan dokumen".
2. Atau letakkan berkas di `public/docs/` repositori, lalu isi `/docs/nama-berkas.pdf` (contoh tersedia: `/docs/ad-art-kappama-sample.pdf`).

Kedua jalur tidak menambah layanan berbayar dan tetap ditampilkan pada halaman publik `/ad-art`.

---

## 7. Kontrol Panel Anggota, Peran, Ekspor, & Audit (Fase 4B)

- **Batas peran `content_admin` vs `super_admin`:**
  - `content_admin` hanya dapat mengelola antrean persetujuan, manajemen anggota non-Super-Admin, dan konten. Permintaan dari `content_admin` ke `/api/admin/users`, `/api/admin/stats`, `/api/admin/exports/*`, `/api/admin/master-data/*`, dan `/api/admin/audit-logs` ditolak `403 FORBIDDEN` di server (UI juga menyembunyikan menu & memasang `SuperAdminGuard`).
  - `content_admin` ditolak `403 FORBIDDEN` bila mencoba menyunting (`PUT /api/admin/members/:id`), menangguhkan, atau memulihkan akun yang perannya `super_admin`.
- **Proteksi CSV / Formula Injection pada Ekspor:**
  - Generator CSV dan XLSX (`shared/utils/export-builder.ts`) menyaring seluruh sel dengan `sanitizeSpreadsheetCell()`: setiap nilai yang diawali `=`, `+`, `-`, `@`, `\t`, atau `\r` (termasuk bila didahului spasi) otomatis diberi prefiks petik tunggal (`'`) agar tidak dieksekusi sebagai rumus oleh Excel, LibreOffice, maupun Google Sheets.
  - Kolom yang dapat diekspor dibatasi allowlist ketat PRD (`MEMBER_EXPORT_COLUMNS`); kolom internal (`clerk_user_id`, `ip_hash`, dsb.) tidak pernah diekspor.
  - Token otentikasi dikirim lewat header `Authorization: Bearer` (pengunduhan Blob via `fetchApiBlob`), tidak pernah ditaruh di parameter URL.
- **Audit Log Baca-Saja:** Endpoint `/api/admin/audit-logs` hanya mendukung `GET` (khusus Super Admin); tidak ada endpoint ubah atau hapus catatan audit.
