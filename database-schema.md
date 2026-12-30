# Dokumen Skema Database — Website KAPPAMA

Dokumen ini mendefinisikan Entity Relationship Diagram (ERD), spesifikasi tabel, kolom, indeks, aturan relasi, dan strategi data wilayah Pacitan untuk PostgreSQL (Neon).

---

## 1. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    users ||--o| member_profiles : "has profile"
    member_profiles ||--o| alumni_details : "has alumni data"
    users ||--o{ audit_logs : "creates"
    
    universities ||--o{ study_programs : "offers"
    universities ||--o{ member_profiles : "belongs to"
    study_programs ||--o{ member_profiles : "enrolled in"
    
    districts ||--o{ villages : "contains"
    districts ||--o{ member_profiles : "origin district"
    villages ||--o{ member_profiles : "origin village"
    
    industries ||--o{ alumni_details : "works in"
    
    org_periods ||--o{ org_leaders : "has leaders"
    
    programs ||--o{ program_media : "contains"
    universities ||--o{ programs : "associated with"
    programs ||--o{ albums : "linked to"
    albums ||--o{ album_media : "contains"

    users {
        uuid id PK
        string clerk_user_id UK
        string email
        string role "member | content_admin | super_admin"
        timestamp created_at
        timestamp updated_at
    }

    member_profiles {
        uuid id PK
        uuid user_id FK
        string full_name
        string username UK
        string whatsapp
        string instagram
        string linkedin
        string member_type "active | alumni"
        int cohort_year
        uuid university_id FK
        string university_other
        uuid study_program_id FK
        string study_program_other
        string district_id FK
        string village_id FK
        string address_detail
        string photo_key
        boolean hide_contact
        string status "incomplete | pending | active | rejected | suspended"
        timestamp submitted_at
        timestamp approved_at
        uuid approved_by FK
        string approval_type "manual | auto"
        string rejection_reason
        timestamp consent_at
        string consent_version
        timestamp deleted_at
    }

    alumni_details {
        uuid id PK
        uuid member_id FK,UK
        int graduation_year
        string current_status "working | entrepreneur | studying | job_seeking | other"
        string job_title
        string organization
        uuid industry_id FK
        string work_city
    }

    universities {
        uuid id PK
        string name
        string abbreviation
        string city
        boolean is_active
    }

    study_programs {
        uuid id PK
        uuid university_id FK
        string name
        string degree_level
        boolean is_active
    }

    districts {
        string id PK "Kode Wilayah BPS/Kemendagri"
        string name
    }

    villages {
        string id PK "Kode Wilayah BPS/Kemendagri"
        string district_id FK
        string name
    }

    industries {
        uuid id PK
        string name
        boolean is_active
    }

    org_periods {
        uuid id PK
        string period_label
        int start_year
        int end_year
        boolean is_current
    }

    org_leaders {
        uuid id PK
        uuid period_id FK
        string position "pembina | penasihat | ketua | wakil_ketua_umum"
        string name
        string photo_key
        string campus_study
        int sort_order
    }

    org_profile {
        uuid id PK
        string about_text
        string vision_text
        jsonb missions
        string contact_email
        string contact_instagram
        string contact_address
        string logo_key
        timestamp updated_at
    }

    bylaws_documents {
        uuid id PK
        string title
        string file_key
        date effective_date
        boolean is_active
        timestamp created_at
    }

    programs {
        uuid id PK
        string title
        string slug UK
        int year
        date event_date
        string location
        string summary
        text description
        string objectives
        string targets
        string pic_name
        string cover_key
        uuid university_id FK
        string status "draft | published"
        timestamp deleted_at
    }

    program_media {
        uuid id PK
        uuid program_id FK
        string media_type "image | youtube"
        string file_key
        string youtube_id
        string caption
        int sort_order
    }

    albums {
        uuid id PK
        string title
        string slug UK
        int year
        date event_date
        string description
        string cover_key
        uuid program_id FK
        string status "draft | published"
        timestamp deleted_at
    }

    album_media {
        uuid id PK
        uuid album_id FK
        string media_type "image | youtube"
        string file_key
        string youtube_id
        string caption
        int sort_order
    }

    audit_logs {
        uuid id PK
        uuid actor_id FK
        string action
        string entity
        uuid entity_id
        jsonb metadata
        string ip_hash
        timestamp created_at
    }
```

---

## 2. Definisi Indeks Kinerja & Keamanan

Untuk menjamin kueri cepat pada skala pertumbuhan data dan pencegahan scanning lambat:
1. `member_profiles`:
   - `idx_member_profiles_status_type`: `(status, member_type)`
   - `idx_member_profiles_university`: `(university_id)`
   - `idx_member_profiles_cohort`: `(cohort_year)`
   - `idx_member_profiles_district`: `(district_id)`
   - `idx_member_profiles_username`: `(username)` UNIQUE
   - `idx_member_profiles_full_name_trgm`: Indeks trigram (`gin (full_name gin_trgm_ops)`) atau B-tree untuk kueri pencarian nama.
2. `programs`:
   - `idx_programs_status_year`: `(status, year)`
   - `idx_programs_slug`: `(slug)` UNIQUE
3. `albums`:
   - `idx_albums_status_year`: `(status, year)`
   - `idx_albums_slug`: `(slug)` UNIQUE
4. `audit_logs`:
   - `idx_audit_logs_actor_created`: `(actor_id, created_at DESC)`
   - `idx_audit_logs_entity`: `(entity, entity_id)`
5. Master data (pencegahan duplikat, lihat Bagian 6):
   - `idx_universities_name`: `(name)` UNIQUE
   - `idx_study_programs_univ_name`: `(university_id, name, degree_level)` UNIQUE
   - `idx_industries_name`: `(name)` UNIQUE
   - `idx_districts_name`: `(name)` UNIQUE
   - `idx_villages_district_name`: `(district_id, name)` UNIQUE

---

## 3. Aturan Penyimpanan Media & Penghapusan Lunak (Soft Delete)

### 3.1 Aturan Kolom Kunci Media (*_key)
Seluruh kolom penyimpan referensi media (`photo_key`, `logo_key`, `file_key`, `cover_key`) **hanya menyimpan `public_id` Cloudinary** (misal: `kappama/programs/proker-1-cover`) atau path berkas statis lokal (misal: `/docs/ad-art-kappama.pdf` pada opsi cadangan PDF), **bukan URL absolut penuh**. URL CDN teroptimasi dibangun secara dinamis di klien dan server melalui antarmuka `StorageService`.

### 3.2 Aturan Penghapusan Lunak (Soft Delete)
Tabel berikut menerapkan soft delete dengan kolom `deleted_at timestamp with time zone`:
- `member_profiles`
- `programs`
- `albums`

Semua kueri aplikasi secara default menerapkan filter `WHERE deleted_at IS NULL`. Tindakan penghapusan permanen (*hard delete*) hanya diizinkan untuk peran **Super Admin** melalui konfirmasi khusus dengan pencatatan eksplisit di `audit_logs`.

---

## 4. Master Data Wilayah Pacitan (Sumber Resmi & Validasi)

Sesuai aturan PRD Bagian 9 & 14, daftar kecamatan dan desa/kelurahan diambil dari rujukan resmi Pemerintah Kabupaten Pacitan, BPS, dan Kemendagri (Kabupaten Pacitan: kode `35.01`).

- **Sumber Data:**
  1. Ringkasan LPPD Kabupaten Pacitan Tahun 2024, Tabel 1.4 "Jumlah Kecamatan dan Desa/Kelurahan" (sumber Dukcapil Pemkab Pacitan), <https://ppid.pacitankab.go.id/wp-content/uploads/2025/08/LPPD-2024.pdf>
  2. BPS SIG Bridging API (kode BPS dan kode Dagri per kecamatan/desa), <https://sig.bps.go.id/rest-bridging/getwilayah?level=kecamatan&parent=3501> dan `?level=desa&parent=<kode_bps>`
  3. Peraturan Daerah Kabupaten Pacitan Nomor 6 Tahun 2022 tentang Pembentukan Desa Ketro Harjo, Kecamatan Tulakan (kode Desa `35.01.10.2017`).
- **Tanggal Verifikasi:** 28 Oktober 2026.
- **Jumlah Wilayah:** 12 Kecamatan, 172 Desa/Kelurahan (167 Desa + 5 Kelurahan).
- **Catatan Rekonsiliasi:** BPS SIG Bridging hanya memuat 171 entri (166 desa + 5 kelurahan) karena Desa Ketro Harjo (`35.01.10.2017`) belum terdaftar di API tersebut. Entri itu ditambahkan berdasarkan Perda No. 6 Tahun 2022 dan Tabel 1.4 LPPD 2024, sehingga total menjadi 172 entri sesuai angka resmi Pemkab Pacitan.
- **Pemetaan Ulang:** Data seed lama memakai kode Dagri yang tidak cocok dengan nama desa (mis. `35.01.04.2001` tertulis "Belah"). Berkas `db/seed/pacitan-regions.json` ditulis ulang dari API BPS; 6 baris `villages` lama yang tidak ada di daftar resmi dihapus dari database saat rekonsiliasi.

### 12 Kecamatan Resmi Kabupaten Pacitan:
1. `35.01.01` - Donorojo
2. `35.01.02` - Pringkuku
3. `35.01.03` - Punung
4. `35.01.04` - Pacitan (5 kelurahan: Pacitan, Pucangsewu, Sidoharjo, Ploso, Baleharjo)
5. `35.01.05` - Kebonagung
6. `35.01.06` - Arjosari
7. `35.01.07` - Nawangan
8. `35.01.08` - Bandar
9. `35.01.09` - Tegalombo
10. `35.01.10` - Tulakan (termasuk Desa Ketro Harjo)
11. `35.01.11` - Ngadirojo
12. `35.01.12` - Sudimoro

Data lengkap 172 desa/kelurahan di-seed dari berkas `db/seed/pacitan-regions.json`. Verifikasi pasca-seed: `SELECT COUNT(*) FROM villages` = 172 dan 5 baris berkode kelurahan (`35.01.04.1xxx`).

---

## 5. Strategi Migrasi & Seed Drizzle ORM

1. Skema didefinisikan secara deklaratif di `db/schema.ts`.
2. Generator migrasi dijalankan melalui:
   ```bash
   pnpm db:generate
   ```
   menghasilkan berkas SQL di folder `db/migrations/`.
3. Migrasi diterapkan ke Neon via:
   ```bash
   pnpm db:migrate
   ```
4. Seed master data (`pnpm db:seed`) mengeksekusi urutan:
   - Master 12 Kecamatan dan 172 Desa/Kelurahan Pacitan (idempotent, `ON CONFLICT DO UPDATE`).
   - Master 24 Perguruan Tinggi di Kota dan Kabupaten Malang + opsi "Lainnya" (idempotent, `ON CONFLICT (name) DO UPDATE`).
   - Master 96 Program Studi terverifikasi + opsi "Lainnya" per universitas (36 di antaranya Politeknik Negeri Malang, 8 di antaranya Universitas Negeri Malang; idempotent, `ON CONFLICT (university_id, name, degree_level) DO NOTHING`).
   - Master 13 Bidang Industri umum (`ON CONFLICT (name) DO NOTHING`).
   - Periode kepengurusan saat ini (`org_periods`).
   - Placeholder profil organisasi (`org_profile`).
   Semua langkah seed idempotent: dijalankan dua kali berturut-turut tidak menambah baris (jumlah tetap 24/96/13/12/172, `org_periods` 1, `org_leaders` 4).
5. Seed anggota dummy (`node db/seed-members.js`) **tidak** dijalankan otomatis. Skrip menolak berjalan kecuali `SEED_DUMMY_MEMBERS=true`, dan semua baris dummy ditandai `users.clerk_user_id` berawalan `user_dummy_`. Hapus dengan:
   ```sql
   DELETE FROM users WHERE clerk_user_id LIKE 'user_dummy_%';
   ```

---

## 6. Deduplikasi Master Data & Sumber Program Studi

### 6.1 Migrasi Deduplikasi (`0001_dedupe_master_data.sql`)

Seed lama memakai `ON CONFLICT DO NOTHING` tanpa constraint UNIQUE, sehingga setiap seed ulang menambah baris. Migrasi `0001_dedupe_master_data.sql` berjalan dalam satu transaksi dan melakukan:

1. Memilih satu baris "pemenang" per entitas (`created_at` paling awal, lalu `id`).
2. Mengarahkan ulang foreign key sebelum baris duplikat dihapus:
   - `study_programs.university_id`, `member_profiles.university_id`, `programs.university_id` → universitas pemenang (wajib lebih dulu karena FK memakai `ON DELETE CASCADE`).
   - `member_profiles.study_program_id` → prodi pemenang.
   - `alumni_details.industry_id` → industri pemenang.
3. Menghapus baris duplikat.
4. Memasang lima indeks UNIQUE (lihat Bagian 2 poin 5).

Jumlah baris sebelum → sesudah migrasi:

| Tabel | Sebelum | Sesudah |
|---|---|---|
| `universities` | 28 | 14 |
| `study_programs` | 106 | 53 |
| `industries` | 26 | 13 |
| `districts` | 12 | 12 |
| `villages` | 172 | 172 |

Pemeriksaan pasca-migrasi: 0 grup duplikat pada kelima tabel. Duplikat lama pada `org_periods` (2 → 1) dan `org_leaders` (8 → 4) juga dibersihkan; seed kini memakai `WHERE NOT EXISTS` sehingga tidak menambah baris lagi.

### 6.2 Batas UNIQUE Program Studi

`0002_study_program_degree_unique.sql` mengganti indeks `idx_study_programs_univ_name` menjadi `(university_id, name, degree_level)`. Alasannya: satu nama prodi sah muncul di jenjang berbeda, mis. **D4 Teknik Elektronika** dan **D3 Teknik Elektronika** di Polinema. Tanpa `degree_level` di constraint, salah satu jenjang akan ditolak.

Seed memakai `ON CONFLICT (university_id, name, degree_level) DO UPDATE`, sehingga rerun hanya memperbarui `degree_level`/`is_active`.

### 6.3 Sumber Data Program Studi Politeknik Negeri Malang

Diambil dan diverifikasi pada **29 Oktober 2026** dari sumber resmi Polinema:

- Footer situs utama (daftar Program Sarjana, Diploma III, Diploma II, Magister, Doktor): <https://www.polinema.ac.id/>
- Program Sarjana Terapan: <https://www.polinema.ac.id/akademik/mahasiswa/program-sarjana/>
- Halaman jurusan:
  - Teknik Elektro: <https://www.polinema.ac.id/jurusan/jurusan-teknik-elektro/>
  - Teknik Mesin: <https://www.polinema.ac.id/jurusan/jurusan-teknik-mesin/>
  - Teknik Sipil: <https://www.polinema.ac.id/jurusan/teknik-sipil/>
  - Teknik Kimia: <https://www.polinema.ac.id/jurusan/jurusan-teknik-kimia/>
  - Akuntansi: <https://www.polinema.ac.id/jurusan/akuntansi/>
  - Administrasi Niaga: <https://www.polinema.ac.id/jurusan/administrasi-niaga/>
  - Teknologi Informasi: <https://www.polinema.ac.id/jurusan/teknologi-informasi/>
- SPMB 2026 (mengonfirmasi prodi S2/S3 terapan dan prodi baru): <https://spmb.polinema.ac.id/portal/informasi_2026/s2s3_terapan_gel2>, <https://spmb.polinema.ac.id/portal/informasi_2026/mandiri_utbk_tes>

Hasil: **36 baris** `study_programs` untuk kampus utama Malang — 17 D4, 11 D3, 1 D2, 5 S2, 1 S3, plus opsi "Lainnya". Nama prodi ditulis tanpa prefiks jenjang karena jenjang disimpan terpisah di `degree_level`.

Cakupan dan batasan:
- Hanya kampus utama Malang. Program PSDKU (Kediri, Lumajang, Pamekasan) tidak dimasukkan karena lokasinya berbeda dan belum ada entri kampus terpisah.
- Varian kelas internasional, double degree, dan kelas kerja sama tidak dimasukkan.
- **PDDikti belum bisa dicocokkan**: `https://api-pddikti.kemdiktisaintek.go.id/api/pt/prodi/005023` membalas `401`, dan situs `pddikti.kemdiktisaintek.go.id` berbasis JavaScript sehingga daftarnya tidak terbaca. Kode PT Polinema: `005023`. Pencocokan PDDikti perlu diulang saat akses tersedia.
- Kampus lain masih memakai daftar prodi populer + "Lainnya" (belum katalog lengkap).

### 6.4 Inventarisasi Perguruan Tinggi Kota & Kabupaten Malang (`docs/sumber-data/Daftar_Kampus_dan_Prodi_Kota_Kabupaten_Malang.md`)

Berkas referensi `docs/sumber-data/Daftar_Kampus_dan_Prodi_Kota_Kabupaten_Malang.md` (disusun 29 Oktober 2026) diproses pada **30 Desember 2026** dan dibandingkan terhadap master data `db/seed/universities-industries.json` (sebelumnya 14 kampus, 84 prodi).

- **Aturan penerimaan:** Hanya kampus dengan situs resmi terverifikasi dan tanpa catatan keraguan status aktif di berkas sumber yang ditambahkan. Untuk prodi, hanya prodi yang jenjangnya disebut eksplisit pada berkas yang ditambahkan; 10 kampus baru dilengkapi opsi fallback `"Lainnya"` agar formulir onboarding (`study_program_id NOT NULL`) tetap dapat diselesaikan tanpa mengarang nama prodi.
- **Penambahan kampus (+10 → total 24):**
  - *Kota Malang (6):* Universitas Gajayana (`UNIGA`), Universitas Katolik Widya Karya Malang (`UKWK`), Universitas Wisnuwardhana Malang (`UNIDHA`), Universitas Ma Chung (`Ma Chung`), Institut Teknologi dan Bisnis Asia Malang (`Institut ASIA`), Institut Teknologi, Sains, dan Kesehatan RS dr. Soepraoen (`ITSK RS dr. Soepraoen`).
  - *Kabupaten Malang (4):* Universitas Al-Qolam Malang (`Al-Qolam`), Universitas Islam Raden Rahmat Malang (`UNIRA Malang`), Politeknik Pembangunan Pertanian Malang (`Polbangtan Malang`), Sekolah Tinggi Teologi SAAT (`STT SAAT`).
  - Kolom `city` pada 13 kampus Kota Malang lama dinormalisasi dari `"Malang"` menjadi `"Kota Malang"` untuk membedakannya dari kampus Kabupaten Malang.
- **Penambahan prodi (+12 → total 96):**
  - *Universitas Negeri Malang (UM):* `D4 Akuntansi` dan `S1 Akuntansi` (dari profil PDDikti pada berkas §1.1 #2; total prodi UM 6 → 8).
  - *10 kampus baru:* masing-masing 1 entri fallback `"Lainnya"` (`D4` untuk Polbangtan Malang, `S1` untuk 9 kampus lainnya).
- **Entri yang dilewati (tidak ditambahkan):**
  - 13 kampus yang sudah ada di master data (UB, UM, UIN Malang, POLINEMA, Poltekkes Kemenkes Malang, UMM, UNISMA, UNMER, UNIKAMA, UNITRI, UWG, ITN Malang, STIKI Malang) agar tidak duplikat.
  - Universitas Terbuka (UT) Malang: sistem PJJ; berkas memperingatkan agar tidak otomatis digabung sebagai kampus konvensional Malang.
  - Universitas Kristen Cipta Wacana (UKCW): berkas meminta verifikasi nama institusi dan status aktif di PDDikti terlebih dahulu.
  - 7 institut/politeknik Kota Malang tanpa situs resmi tersendiri di berkas (IPM, IST Palapa, ITK Malang Widya Cipta Husada, POLTEKOM, Politeknik Unisma Malang, Poltekkes Putra Indonesia Malang, Politeknik PPKP).
  - 33 entri Sekolah Tinggi & Akademi Kota Malang (§1.5 #28–#61 selain #41 STIKI, termasuk #48 STIE Asia Malang yang berpotensi nama lama Institut ASIA): berasal dari direktori lama Pemkot Malang tanpa tautan situs resmi masing-masing dan rawan perubahan bentuk/status.
  - 7 entri Kabupaten Malang tanpa situs resmi di berkas (IAI Sunan Kalijogo, ITK Malang Widya Cipta Husada, Universitas Kepanjen, STT Elohim Indonesia, STT Satyabhakti, STT Tabernakel Lawang, Universitas Modern Al Rifa'ie Indonesia).
  - 4 contoh prodi UIN Malang (`Akuntansi`, `Al-Akhwal Al-Syakshiyah`, `Bahasa dan Sastra Arab`, `Biologi`): berkas hanya menyebut "pada beberapa jenjang" tanpa merinci jenjang per prodi.
- **Seed idempoten:** `db/seed.js` memakai `ON CONFLICT (name) DO UPDATE` pada `universities` (tanpa menimpa `is_active`) serta `ON CONFLICT ... DO NOTHING` pada `study_programs` dan `industries`, sehingga aman dijalankan berulang.


---

## Catatan Fase 4A — Tanpa Migrasi Baru

Panel konten Fase 4A **tidak menambah migrasi**. Seluruh tabel dan kolom yang dipakai sudah ada pada `db/schema.ts` dan telah diterapkan oleh migrasi `0000_slow_karen_page.sql`, `0001_dedupe_master_data.sql`, dan `0002_study_program_degree_unique.sql`:

- `org_profile` (tentang, visi, misi, kontak, logo)
- `org_periods`, `org_leaders`
- `bylaws_documents`
- `programs`, `program_media`
- `albums`, `album_media`
- `audit_logs` (aksi `CONTENT_*`)

Aturan yang berlaku pada tabel tersebut tanpa perubahan skema:
1. **Soft delete** memakai `deleted_at` untuk `programs`, `program_media`, `albums`, `album_media`, `org_leaders`. Kueri publik dan admin selalu menyaring `deleted_at IS NULL`.
2. **Status konten** memakai `status` bertipe teks dengan nilai `draft` atau `published`; hanya `published` yang dikembalikan endpoint publik.
3. **Slug unik** dijaga indeks unik yang sudah ada; server memeriksa lebih dulu dan membalas `409 SLUG_TAKEN`.
4. **Kunci media** (`cover_key`, `photo_key`, `file_key`, `logo_key`) menyimpan `public_id` Cloudinary, URL absolut (mis. Google Drive), atau path statis `/docs/...`. Tidak ada kolom baru.

---

## Catatan Fase 4B — Tanpa Migrasi Baru & Skrip Cleanup Dummy

Panel admin Fase 4B **tidak menambah migrasi database**; seluruh agregasi statistik, manajemen anggota, peran, ekspor, master data, dan audit log memanfaatkan 17 tabel dan indeks unik yang sudah terpasang (`0000`–`0002`).

- **Nonaktifkan data master terpakai:** Operasi hapus pada `universities`, `study_programs`, dan `industries` memeriksa relasi pada `member_profiles`, `study_programs`, `programs`, dan `alumni_details`. Bila sedang digunakan, kolom `is_active` diubah menjadi `false` alih-alih menghapus baris.
- **Pembersihan data anggota dummy (`db/cleanup-dummy.js`):**
  - Target ketat: hanya baris `users` dengan `clerk_user_id LIKE 'user_dummy_%'`.
  - Default **dry-run** (`node db/cleanup-dummy.js`): hanya menampilkan daftar akun dummy yang akan terdampak tanpa menyentuh database.
  - Eksekusi hapus hanya berjalan dengan flag eksplisit `node db/cleanup-dummy.js --confirm` (melepas referensi `approved_by` dan `audit_logs.actor_id` sebelum menghapus baris `users` agar tidak gagal FK).
