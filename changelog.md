# Catatan Perubahan (Changelog) — Website KAPPAMA

Seluruh perubahan penting pada proyek ini didokumentasikan di berkas ini.
Format ini mengacu pada [Keep a Changelog](https://keepachangelog.com/id/1.1.0/) dan mematuhi [Semantic Versioning](https://semver.org/lang/id/).

---

## [0.7.1] - 2027-01-01

### Ditambahkan
- **SEO Dasar (`https://kappama.byngt.my.id`):**
  - `public/sitemap.xml` berisi 10 halaman publik statis dari `App.tsx` (tanpa `/admin`, `/onboarding`, `/status`, `/anggota`, `/profil-saya`).
  - `public/robots.txt` mencantumkan `Sitemap: https://kappama.byngt.my.id/sitemap.xml` dan memblokir perayapan rute privat/admin/API.
  - Utilitas metadata `src/utils/seo.ts` (`PUBLIC_ROUTE_META`, `resolveRouteMeta`, `usePageMeta`) untuk mengisi `<title>`, `<meta name="description">`, `<link rel="canonical">`, Open Graph, Twitter Card, dan `<meta name="robots">` (`index, follow` di halaman publik; `noindex, nofollow` di halaman privat/admin/404), termasuk metadata dinamis pada detail Program Kerja dan Galeri.
  - Uji unit `src/utils/seo.test.ts` (4 test).

---

## [0.7.0] - 2026-12-31

### Ditambahkan
- **Konfigurasi deployment self-hosted & Cloudflare Pages:**
  - `public/_routes.json`: membatasi eksekusi Cloudflare Pages Functions hanya pada `/api/*` agar aset statis dan rute SPA dilayani langsung dari edge.
  - `public/_headers`: header keamanan minimal (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `X-Frame-Options: DENY`, dan `Content-Security-Policy` dengan `frame-ancestors 'none'` yang mengizinkan Clerk, Turnstile, Cloudinary, YouTube-nocookie, dan Google Fonts; tanpa `upgrade-insecure-requests` agar HTTP loopback lokal tetap dapat diuji).
  - `scripts/check-env.mjs`: skrip pemeriksa kelengkapan nama variabel wajib pada `.env` dan `.dev.vars` (serta izin `chmod 600`) tanpa pernah mencetak nilai rahasia.
  - `ecosystem.config.cjs`: konfigurasi PM2 untuk `kappama-web` (`127.0.0.1:8788`, batas restart `max_restarts: 10`, `min_uptime: '10s'`, `exp_backoff_restart_delay: 1000`, `max_memory_restart: '512M'`, timestamp log).

### Diperbaiki
- **Pass-through request non-API di `functions/[[path]].ts`:** meneruskan request di luar `/api/` ke `context.next()` agar `wrangler pages dev dist` melayani `index.html`, rute SPA, dan aset statis dengan HTTP `200` (sebelumnya `404` dari router Hono `basePath('/api')`) tanpa mengubah perilaku endpoint `/api/*` maupun impor file pengujian.

### Dokumen
- `deployment.md` Bagian 5: menambahkan panduan lengkap deployment self-hosted WSL2 via Cloudflare Tunnel (`kappama.byngt.my.id` → `http://127.0.0.1:8788`), keamanan jaringan loopback, PM2 + `pm2-logrotate` + `pm2 startup`, validasi `.env`/`.dev.vars`, verifikasi, update (`git pull` + `pnpm build` + `pm2 restart`), rollback, dan pencadangan.

---

## [0.6.0] - 2026-12-30

### Ditambahkan
- **Panel Admin Fase 4B** (`functions/lib/admin-4b-routes.ts`, `shared/schema/admin-schema.ts`, `shared/utils/export-builder.ts`, `src/services/admin-api.ts`):
  - **Antrean Persetujuan (`/admin/persetujuan`):** pencarian, filter tipe/kampus/kecamatan, modal detail pendaftar (mencatat `ADMIN_VIEWED_ADDRESS_DETAIL`), dan aksi massal (`POST /api/admin/approvals/bulk`) dengan konfirmasi & alasan wajib untuk penolakan. Tetap memakai `getEffectiveStatus()` sebagai satu-satunya sumber status 24 jam.
  - **Manajemen Anggota (`/admin/anggota`):** daftar terpaginasi + filter (status, aktif/alumni, kampus, angkatan, kecamatan, pencarian), sunting data lengkap anggota mana pun (`PUT /api/admin/members/:id`) dengan validasi unik `username` & `whatsapp`, suspend dan pulihkan dengan alasan wajib di UI, proteksi agar `content_admin` tidak dapat menyunting/menangguhkan `super_admin`, serta audit `MEMBER_UPDATED` (hanya nama kolom berubah, tanpa nilai PII).
  - **Manajemen Peran (`/admin/peran`, khusus Super Admin):** daftar pengguna + filter peran/cari (`GET /api/admin/users`), ubah peran dengan dialog konfirmasi dan perlindungan `409 LAST_SUPER_ADMIN`.
  - **Dashboard Statistik (`/admin`, khusus Super Admin):** endpoint SQL agregat `GET /api/admin/stats` (aktif vs alumni, per kampus, angkatan, 12 kecamatan Pacitan, tren pendaftar 12 bulan, pending) serta komponen grafik aksesibel dengan tombol **Tabel Alternatif** dan tabel `sr-only`.
  - **Ekspor CSV & XLSX (`/admin/ekspor`, khusus Super Admin):** generator CSV & XLSX tanpa dependensi (`shared/utils/export-builder.ts`), pemilihan kolom berdasar allowlist PRD, proteksi CSV/Formula Injection (`=`, `+`, `-`, `@`, tab, CR), konfirmasi UU PDP, unduhan via header `Authorization` (tanpa token di URL), dan audit `MEMBERS_EXPORTED`.
  - **Master Data (`/admin/master-data`, khusus Super Admin):** CRUD perguruan tinggi, program studi (unik per kampus & jenjang), bidang industri, serta tampilan baca-saja 12 kecamatan & 172 desa/kelurahan Pacitan. Data yang sedang dipakai dinonaktifkan (`is_active = false`), bukan dihapus.
  - **Audit Log (`/admin/audit-log`, khusus Super Admin):** tampilan baca-saja terpaginasi dengan filter aktor, aksi, dan rentang tanggal.
  - **Skrip pembersih akun dummy (`db/cleanup-dummy.js`):** hanya menyasar `clerk_user_id LIKE 'user_dummy_%'`, default dry-run, eksekusi hapus hanya dengan flag `--confirm`.
- **Unit & Integration Test:** `shared/utils/export-builder.test.ts` (5 test) dan `functions/admin-4b.test.ts` (10 test) mencakup matriks otorisasi 3 peran, proteksi Super Admin dari Admin Konten, `LAST_SUPER_ADMIN`, unik username/WA, anti-formula-injection CSV/XLSX, auto-approve 24 jam pada aksi massal, dan nonaktifkan master data terpakai.

### Diubah
- `AdminLayout.tsx` memisahkan menu umum (`content_admin` & `super_admin`) dengan bagian khusus `super_admin`, dan rute khusus Super Admin dibungkus `SuperAdminGuard` (selain pemeriksaan ketat di server).
- Versi `/api/health` naik menjadi `0.6.0`.
- `roadmap.md`: status Fase 4A dan Fase 4B diperbarui menjadi `Selesai (uji manual pending)`.

---

## [0.5.1] - 2026-12-30

### Ditambahkan
- **Master data kampus & prodi Malang:** Memproses `docs/sumber-data/Daftar_Kampus_dan_Prodi_Kota_Kabupaten_Malang.md` (dipindahkan dari root agar terlacak rapi di Git) ke `db/seed/universities-industries.json`: menambah 10 kampus terverifikasi (6 Kota Malang, 4 Kabupaten Malang; total 14 → 24) dan 12 baris prodi (UM `D4 Akuntansi` & `S1 Akuntansi` dari profil PDDikti + 10 fallback `Lainnya` untuk kampus baru; total 84 → 96). Entri tanpa situs resmi atau masih perlu verifikasi PDDikti dilewati dan dicatat di `database-schema.md` Bagian 6.4.

### Diubah
- `db/seed.js`: memakai `ON CONFLICT ... DO NOTHING` untuk `study_programs` dan `industries`, serta tidak menimpa `is_active` pada `universities` saat rerun agar perubahan status admin tetap terjaga.
- Lookup dan dropdown kampus/prodi (`functions/[[path]].ts`, `OnboardingPage.tsx`, `DirektoriPage.tsx`, `ProgramKerjaPage.tsx`): pengurutan deterministik (`name ASC, degree_level ASC`, `Lainnya` di akhir), label bersih tanpa pengulangan `"Lainnya (Lainnya)"` atau `"S1 Lainnya"`, serta filter prodi direktori bergantung pada kampus terpilih agar tidak menampilkan duplikat lintas kampus.

---

## [0.5.0] - 2026-10-30

### Ditambahkan
- **Panel admin konten (Fase 4A)** di bawah `/admin` dengan `AdminLayout`: sidebar navy `#0F1E36` + aksen emas `#D97706`, menu sesuai peran, breadcrumb, dan dashboard ringkasan (pendaftar menunggu, jumlah konten terbit/draf). Peran `content_admin` dan `super_admin` diperiksa di server; UI hanya menyembunyikan menu.
- **Profil organisasi**: formulir Tentang, Visi, Misi (satu poin per baris), kontak sekretariat, dan logo.
- **Struktur organisasi**: CRUD periode (label, tahun mulai/selesai, aktif) dan pengurus (pembina, penasihat, ketua, wakil ketua umum) dengan foto.
- **AD/ART**: unggah PDF maks 10 MB, status aktif tunggal, riwayat versi, serta opsi cadangan tautan Google Drive atau berkas statis `/docs/...`.
- **Program kerja**: CRUD lengkap (judul, slug unik, tahun, tanggal, lokasi, ringkasan, deskripsi, tujuan, sasaran, PIC, universitas), status draf/terbit, sampul, hingga 30 foto (urutan + kaption) dan sematan YouTube.
- **Galeri**: CRUD album (terhubung opsional ke program kerja), status draf/terbit, sampul, hingga 60 foto dan video YouTube.
- **Signed upload Cloudinary** (`POST /api/admin/uploads/signature`): `public_id` acak di server, folder tertutup, `allowed_formats` ikut ditandatangani, validasi tipe/ukuran di server (JPG/PNG/WebP ≤ 5 MB, PDF ≤ 10 MB). Klien mengompres gambar ke WebP, menampilkan progres unggah, dan tidak pernah memegang API secret.
- **Endpoint publik konten** `/api/public/org`, `/leaders`, `/bylaws`, `/programs`, `/programs/:slug`, `/albums`, `/albums/:slug`, `/stats` yang hanya mengembalikan konten `published` dan belum dihapus.
- **Halaman publik kini memakai data nyata** (beranda, profil, visi-misi, struktur, AD/ART, program kerja, galeri) dengan state loading skeleton, kosong, galat + tombol coba lagi.
- Utilitas `shared/utils/youtube.ts` dan skema Zod `shared/schema/content-schema.ts` (`stripHtmlTags`), dipakai bersama klien dan server.
- Test `functions/content-authz.test.ts` (14 kasus): `401` anonim, `403` member, akses admin konten, validasi tipe/ukuran unggahan, `503` penyimpanan belum dikonfigurasi, signature gambar/PDF, serta filter draf pada endpoint publik.

### Diubah
- `StorageService` menerima `resourceType` (`image`/`raw`/`auto`), `allowedFormats`, dan `deleteImage(publicId, resourceType)` untuk mendukung PDF dan penghapusan aset.
- Konten disimpan sebagai teks biasa; tag HTML dibuang di server dan dirender sebagai teks React, sehingga tidak ada jalur XSS. Video hanya disimpan sebagai ID YouTube 11 karakter.
- `functions/[[path]].ts` mengekspos `resolveConfig().cloudinary.apiKey/apiSecret` khusus server; versi health menjadi `0.5.0`.

### Dokumen
- `api-spec.md` (bagian 4.3–4.5), `security-privacy.md` (model XSS teks biasa, audit `CONTENT_*`, kontrol unggahan, cadangan PDF), `testing-checklist.md` (bagian 7), `roadmap.md`, dan `changelog.md` diperbarui. Tidak ada migrasi database baru: seluruh tabel Fase 4A sudah ada pada `db/schema.ts` dan migrasi `0000`–`0002`.

---

## [Unreleased]
### Direncanakan
- Fase 4: Panel Admin & Manajemen Organisasi (CRUD konten, statistik, ekspor data).

### Diperbaiki
- **BUG 1 — Autentikasi "Silakan login" palsu:** `functions/lib/clerk-auth.ts` ditulis ulang mengembalikan 10 kode alasan aman sebagai `error.code` (tanpa token/email), dengan `AUTH_ERROR_MESSAGES` per kode, toleransi 10 detik exp/nbf/iat, issuer dari `CLERK_PUBLISHABLE_KEY`, dan azp via `CLERK_AUTHORIZED_PARTIES` (loopback diizinkan pada `pk_test_`). Log server hanya `[auth] code=<KODE> path=<path>`; token, email, dan data pribadi tidak pernah dicatat. `functions/[[path]].ts`: semua 12 endpoint pakai `getAuth` dengan hasil ber-kode (`SERVER_MISCONFIGURED` → 500 saat env belum lengkap); 5 lookup publik dibungkus try/catch → `{ data: [] }` + log `code=LOOKUP_DB_ERROR`, dedupe `DISTINCT ON`, urut abjad. `src/services/api.ts`: `setApiTokenProvider`, token segar per permintaan, retry sekali pada `401` dengan token baru. `src/components/auth/AuthContext.tsx`: pasang provider setelah Clerk siap, `skipCache`, dan gagal ambil profil tidak lagi menandai `incomplete`. Pesan "Silakan login" hanya untuk `TOKEN_MISSING` (benar-benar belum login).
- **BUG 2 — Duplikat master data akibat seed berulang:** migrasi `0001_dedupe_master_data.sql` (satu transaksi: pilih pemenang per entitas, arahkan ulang FK sebelum hapus, 5 indeks UNIQUE) dan `0002_study_program_degree_unique.sql` (constraint 3 kolom `university_id, name, degree_level` karena nama prodi boleh sama antarjenjang, mis. D4/D3 Teknik Elektronika). Semua seed idempotent (`ON CONFLICT ... DO UPDATE` / `WHERE NOT EXISTS`). Disediakan 2× berturut-turut: jumlah tetap `universities 14, study_programs 84, industries 13, districts 12, villages 172`; `org_periods` 1, `org_leaders` 4.
- **BUG 3 — Program studi Politeknik Negeri Malang belum lengkap:** diisi 36 entri kampus utama Malang (17 D4, 11 D3, 1 D2, 5 S2, 1 S3 + opsi "Lainnya") dari sumber resmi polinema.ac.id (footer, halaman akademik, halaman masing-masing jurusan), diverifikasi 29 Oktober 2026. Nama kanonik ditulis tanpa prefiks jenjang karena `degree_level` disimpan terpisah; label dropdown menampilkan jenjang (mis. `D4 Teknik Elektronika`). PDDikti (`api-pddikti.kemdiktisaintek.go.id/api/pt/prodi/005023`) mengembalikan `401`, sehingga pencocokan PDDikti belum dilakukan dan dicatat sebagai keterbatasan di `database-schema.md`.

### Diubah
- Lookup master data sekarang dikembalikan unik, urut abjad, dan `Lainnya` selalu di akhir; klien wajib menampilkan `degree_level` di label prodi.
- Pesan gagal autentikasi disesuaikan dengan `error.code`; "Silakan login" hanya muncul bagi pengguna yang memang belum punya sesi Clerk.
- `database-schema.md` mencatat sumber/URL/tanggal prodi Polinema, catatan PDDikti 401, dan strategi dedupesi + unique constraint.

### Dokumen
- `api-spec.md`, `database-schema.md`, `testing-checklist.md` diperbarui (kode alasan auth, unique constraint, migrasi dedupe, sumber prodi, cara mengulang uji).

---

## [0.4.0] - 2026-10-28
### Ditambahkan
- **Verifikasi Sesi Clerk di Server:** Modul baru `functions/lib/clerk-auth.ts` memverifikasi JWT RS256 lewat JWKS Clerk (cache 5 menit) dan mengambil email terverifikasi dari Clerk Backend API. Header `X-Clerk-User-Id`/`X-User-Email` dan decode JWT tanpa verifikasi dihapus. Bootstrap Super Admin hanya dari email Google terverifikasi yang cocok dengan `BOOTSTRAP_SUPER_ADMIN_EMAIL`, tercatat sebagai `SUPER_ADMIN_BOOTSTRAPPED`.
- **Widget Turnstile Nyata:** `src/components/auth/TurnstileWidget.tsx` merender widget eksplisit dengan `VITE_TURNSTILE_SITE_KEY`; token hardcoded di `OnboardingPage` dihapus dan form menolak submit tanpa token.
- **Endpoint Admin Baru:** `POST /api/admin/members/:id/suspend`, `POST /api/admin/members/:id/restore`, dan `PUT /api/admin/users/:id/role` (khusus Super Admin, guard `409 LAST_SUPER_ADMIN`).
- **Audit Tambahan:** `ADMIN_VIEWED_ADDRESS_DETAIL` dicatat setiap admin membuka alamat detail anggota, tanpa menyimpan isi alamat.
- **Direktori:** filter `studyProgramId` di server dan UI, `meta.total` via `COUNT(*) OVER()`, kontrol pagination 20 per halaman, dan reset ke halaman 1 saat filter berubah.
- **Seed Wilayah Resmi:** `db/seed/pacitan-regions.json` ditulis ulang dari BPS SIG Bridging API + LPPD 2024 Tabel 1.4 + Perda Pacitan No. 6/2022. Total 12 kecamatan, 172 desa/kelurahan (167 desa + 5 kelurahan), sudah dijalankan ke Neon.
- **Uji Integrasi:** `functions/api-authz.test.ts` (22 test) mencakup 401/403 direktori, IDOR alamat detail, peran Admin Konten vs Super Admin, guard Super Admin terakhir, auto-approve 23:59/24:00/24:01, tolak lalu ajukan ulang, tangguhkan setelah auto-aktif, dan Turnstile fail-closed.

### Diubah
- **Detail Anggota:** hanya pemilik, anggota `active`, atau admin yang boleh mengakses (mencegah IDOR oleh anggota `pending`/`rejected`).
- **Audit Penolakan:** metadata tidak lagi menyimpan teks alasan, hanya `{ reasonProvided: true }`.
- **Seed Anggota Dummy:** `db/seed-members.js` menolak berjalan tanpa `SEED_DUMMY_MEMBERS=true`; semua baris dummy ditandai `clerk_user_id` berawalan `user_dummy_`.
- **`.env`/`.dev.vars`:** `.env` hanya tiga variabel publik; `.dev.vars` memuat tujuh nama baku (`DATABASE_URL`, `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `TURNSTILE_SECRET_KEY`, `CLOUDINARY_URL`, `BOOTSTRAP_SUPER_ADMIN_EMAIL`, `EMAIL_ENABLED`). Semua variabel rahasia berawalan `VITE_` dihapus.
- **Dokumentasi:** `api-spec.md`, `database-schema.md`, `security-privacy.md`, `arsitektur.md` (ADR-005, ADR-006), `testing-checklist.md`, `roadmap.md`, dan `README.md` diperbarui.

### Diperbaiki
- **Layar Putih Clerk:** Menghapus fallback kunci contoh `pk_test_sample_kappama_key` di `src/main.tsx`. Bila `VITE_CLERK_PUBLISHABLE_KEY` kosong, `ClerkProvider` tidak dipasang, seluruh halaman publik tetap dirender, dan pengguna melihat pesan "Konfigurasi login belum lengkap" (banner layout + halaman `/daftar`).
- **Error Boundary Root:** Menambahkan `ErrorBoundary` di `src/main.tsx` agar galat render menampilkan halaman pemulihan, bukan layar putih.
- **Audit Env:** Menghapus fallback server `VITE_TURNSTILE_SECRET_KEY` di `functions/[[path]].ts` sehingga tidak ada variabel rahasia berawalan `VITE_`; audit bundle `dist/` bersih dari kunci rahasia. README menyebut daftar variabel baku `.env` dan `.dev.vars`.
- **Ponytail:** Menggabungkan aturan Ponytail resmi ke `agents.md` (Bagian 8) dengan batas wajib: keamanan, privasi UU PDP, validasi server, dan aksesibilitas PRD tidak boleh dikurangi.

### Direncanakan
- Fase 3: Otentikasi Clerk Google Login, formulir Onboarding profil lengkap dengan proteksi Turnstile, logika Lazy Auto-Approve 24 jam di server, dan Direktori Anggota & Alumni.

---

## [0.3.1] - 2026-10-25
### Diperbaiki
- **Migrasi Database Neon:** Memperbarui `drizzle-orm` (v0.45.4) dan `drizzle-kit` (v0.31.11), memperbaiki skrip `pnpm db:migrate` menjadi `drizzle-kit migrate`, dan mengonfirmasi 17 tabel relasional terbentuk utuh di database Neon via query `information_schema`.
- **Wrangler Pages Functions:** Memperbarui `wrangler` ke v4.152.0 untuk mengatasi crash runtime `0xC0000409` pada Windows, serta mematok Node.js v20+ LTS via `package.json` engines dan `.nvmrc`.
- **Standarisasi Variabel Lingkungan:** Menyeragamkan penamaan variabel di seluruh proyek (`CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `TURNSTILE_SECRET_KEY`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, dan alternatif `CLOUDINARY_URL`), menghapus variabel rahasia berawalan `VITE_`, dan menambahkan audit keamanan bundle produksi `dist/` (0 rahasia bocor).
- **Indikator Pemuatan Awal (Layar Putih):** Menambahkan spinner/animasi denyut ringan bertema warna biru dongker `#0F1E36` dan emas soga `#D97706` di `index.html` untuk mencegah layar putih kosong sebelum bundle dimuat.

---

## [0.3.0] - 2026-10-25
### Ditambahkan
- Implementasi penuh Fase 2 (Desain Sistem & Seluruh Halaman Publik):
  - Komponen navigasi Navbar sticky dengan dropdown 4 sub-menu Profil, drawer menu mobile responsif (360px), dan status auth.
  - Komponen Footer multi-kolom dengan informasi organisasi, navigasi cepat, kontak placeholder, dan kepatuhan UU PDP.
  - Halaman Beranda (`/`) memetakan layout referensi: Hero layar penuh, kartu melayang statistik & tautan cepat, 4 pilar keunggulan, kartu program kerja unggulan, seksi kilas galeri, dan banner CTA pendaftaran.
  - Halaman Profil Tentang KAPPAMA (`/profil`) dengan definisi resmi PRD, sejarah placeholder, dan kontak sekretariat.
  - Halaman Visi & Misi (`/profil/visi-misi`) dengan kartu visi dan 4 langkah misi.
  - Halaman Struktur Organisasi (`/profil/struktur`) dengan pemilih periode dinamis dan 4 jabatan inti (Pembina, Penasihat, Ketua Umum, Wakil Ketua Umum).
  - Halaman AD/ART (`/profil/ad-art`) dengan viewer PDF tertanam, tombol unduh langsung, tombol buka di tab baru, dan arsip riwayat versi.
  - Halaman Program Kerja (`/program-kerja` & `/program-kerja/:slug`) dengan filter tahun, filter kampus mitra, pencarian judul, dokumentasi foto, dan sematan video YouTube `youtube-nocookie.com`.
  - Halaman Galeri Kegiatan (`/galeri` & `/galeri/:slug`) dengan filter tahun, album kegiatan, dan modal lightbox foto.
  - Halaman Pendaftaran Publik (`/daftar`) dengan syarat 12 kecamatan Pacitan, alur 3 langkah pendaftaran, dan tombol aksi.
  - Halaman Kebijakan Privasi (`/kebijakan-privasi`) dan Syarat Penggunaan (`/syarat-penggunaan`) bertanda draf menunggu tinjauan resmi pengurus.
  - Halaman 404 ramah pengguna (`/404`).
  - Komponen ornamen halus motif batik pesisir khas Pacitan (Batik Pace) SVG (`BatikOrnament`).
  - Komponen UI state: `EmptyState` dan `LoadingSkeleton`.
  - Berkas dummy PDF AD/ART di `public/docs/ad-art-kappama-sample.pdf`.

---

## [0.2.1] - 2026-10-25
### Diubah
- Mengganti penyimpanan media utama dari Cloudflare R2 ke Cloudinary (free-tier) sesuai PRD v1.2 karena aktivasi R2 ditunda.
- Menambahkan antarmuka `StorageService` beserta implementasi `CloudinaryStorageAdapter` (signed direct uploads, optimasi otomatis `f_auto,q_auto`, dan hapus berkas) serta `MockStorageAdapter` untuk pengembangan lokal.
- Memisahkan konfigurasi environment: `.env` khusus frontend Vite (`VITE_*`) dan `.dev.vars` untuk Cloudflare Pages Functions backend.
- Menghapus konfigurasi binding `R2_STORAGE` dan `R2_BUCKET_NAME` dari `wrangler.toml` dan template env.
- Menambahkan catatan keputusan ADR-004 pada `arsitektur.md`.
- Menyiapkan strategi cadangan berkas PDF AD/ART (statis di `public/` atau Google Drive embed) untuk mengantisipasi pembatasan raw PDF di Cloudinary free tier.

---

## [0.2.0] - 2026-10-25
### Ditambahkan
- Scaffold proyek Vite + React 18 + TypeScript + Tailwind CSS.
- Cloudflare Pages Functions (`/functions/[[path]].ts`) dengan Hono API router dan endpoint `/api/health`.
- Skema database 17 tabel Drizzle ORM (`db/schema.ts`) dan generasi migrasi SQL perdana (`db/migrations/0000_solid_talos.sql`).
- Utilitas `getEffectiveStatus()` beserta unit test Vitest lengkap (100% lulus untuk skenario 23:59, 24:00, 24:01, rejected, resubmit).
- Skema validasi Zod onboarding (`shared/schema/member-schema.ts`) dan interface TypeScript (`shared/types/index.ts`).
- Konfigurasi Cloudflare Pages R2 binding di `wrangler.toml`.
- Setup pipeline CI GitHub Actions (`.github/workflows/ci.yml`).
- Berkas master data wilayah Pacitan (`db/seed/pacitan-districts.json`).

---

## [0.1.0] - 2026-10-25
### Ditambahkan
- Inisialisasi repositori dan perumusan dokumen PRD v1.1.
- Pembuatan dokumen Fase 0 (Fondasi Dokumentasi):
  - `tujuan.md`: Penjabaran latar belakang, 3 pilar, KPI, aktor, dan ruang lingkup non-goals.
  - `arsitektur.md`: Diagram sistem, topologi edge, alur request, ADR teknis, dan logika lazy auto-approve 24 jam.
  - `agents.md` & `AGENTS.md`: Pedoman instruksi kerja untuk AI agent (Antigravity & OpenCode).
  - `changelog.md`: Format pencatatan riwayat perubahan versi.
  - `database-schema.md`: Rancangan ERD, definisi tabel, indexing, soft-delete, dan sumber master data Pacitan.
  - `api-spec.md`: Kontrak spesifikasi endpoint REST API (`/api/*`), skema input Zod, dan respon error.
  - `design-system.md`: Spesifikasi token visual (Navy, Gold Soga), tipografi, komponen shadcn/ui, dan motif batik Pacitan.
  - `security-privacy.md`: Kepatuhan UU PDP No. 27/2022, model ancaman, pencegahan IDOR/XSS, dan prosedur pergantian pengurus.
  - `deployment.md`: Panduan konfigurasi Cloudflare Pages, R2, Neon, Clerk, Turnstile, Resend, dan checklist rilis.
  - `testing-checklist.md`: Matriks uji fungsional, pengujian waktu auto-approve, akses terlarang, dan mobile.
  - `roadmap.md`: Pelacakan progres fase, daftar pertanyaan terbuka, backlog v2, dan mitigasi risiko.
