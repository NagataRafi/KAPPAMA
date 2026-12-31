# Panduan Deployment & Operasional — Website KAPPAMA

Dokumen ini memandu konfigurasi infrastruktur, environment variables, proses CI/CD, migrasi database, dan prosedur peluncuran ke domain kustom.

---

## 1. Daftar Kebutuhan Layanan (Free Tier)
1. **Cloudflare Pages:** Hosting antarmuka Vite/React + runtime Pages Functions.
2. **Cloudinary (Free Tier):** Penyimpanan foto teroptimasi via `StorageService` (Cloudflare R2 ditunda sebagai adapter cadangan).
3. **Cloudflare Turnstile:** Proteksi bot captcha transparan.
4. **Neon Serverless PostgreSQL:** Database cloud relasional.
5. **Clerk:** Otentikasi identitas pengguna (Google OAuth).
6. **Resend:** Pengiriman email transaksional status keanggotaan.

---

## 2. Environment Variables & Rahasia

Proyek memisahkan konfigurasi frontend dan backend sesuai arsitektur Cloudflare Pages:
- **Frontend Klien (Vite):** Disimpan di `.env` (hanya variabel berawalan `VITE_*`).
- **Backend Server (Pages Functions):** Disimpan di `.dev.vars` untuk pengujian lokal Wrangler, dan dikonfigurasi di dashboard Cloudflare Pages Settings -> Environment Variables untuk produksi.

### 2.1 File `.env` (Frontend Klien Lokal)
```bash
# Database connection untuk CLI Drizzle Kit lokal
DATABASE_URL="postgresql://<user>:<password>@<ep-pooler>.neon.tech/kappama?sslmode=require"

# Clerk Publishable Key (Frontend)
VITE_CLERK_PUBLISHABLE_KEY="pk_test_..."

# Turnstile Test Sitekey (Always Passes untuk dev lokal)
VITE_TURNSTILE_SITE_KEY="1x00000000000000000000AA"
```

### 2.2 File `.dev.vars` (Backend Pages Functions Lokal)
```bash
# Database (Neon PostgreSQL)
DATABASE_URL="postgresql://<user>:<password>@<ep-pooler>.neon.tech/kappama?sslmode=require"

# Clerk Auth (Server)
CLERK_PUBLISHABLE_KEY="pk_test_..."
CLERK_SECRET_KEY="sk_test_..."

# Turnstile Test Secret Key (Always Passes untuk dev lokal)
TURNSTILE_SECRET_KEY="1x0000000000000000000000000000000AA"

# Cloudinary StorageService
CLOUDINARY_CLOUD_NAME="your_cloud_name"
CLOUDINARY_API_KEY="your_api_key"
CLOUDINARY_API_SECRET="your_api_secret"
# Alternatif: CLOUDINARY_URL="cloudinary://<key>:<secret>@<cloud_name>"

# Resend Email Service
RESEND_API_KEY="re_..."
RESEND_FROM_EMAIL="KAPPAMA <no-reply@kappama.org>"
EMAIL_ENABLED="false"

# Bootstrap Akses Pengurus Inti Pertama Kali
BOOTSTRAP_SUPER_ADMIN_EMAIL="rafi.nagata@example.com"
```

---

## 3. Langkah Konfigurasi Layanan Awal

### 3.1 Setup Cloudinary
1. Buat akun gratis di [cloudinary.com](https://cloudinary.com).
2. Dari Dashboard Cloudinary, salin **Cloud Name**, **API Key**, dan **API Secret**.
3. Simpan nilai ini ke `.dev.vars` (lokal) dan Cloudflare Pages Environment Variables (produksi).

### 3.2 Setup Neon PostgreSQL & Migrasi
1. Buat proyek baru di Neon Console dengan nama `kappama-db`.
2. Salin *Connection String* pooled mode.
3. Jalankan migrasi skema awal dari komputer pengembang:
   ```bash
   pnpm db:generate
   pnpm db:migrate
   ```

### 3.3 Bootstrap Super Admin Pertama
1. Pengurus inti login pertama kali menggunakan akun Google yang email-nya terdaftar pada `BOOTSTRAP_SUPER_ADMIN_EMAIL`.
2. Middleware backend mendeteksi kecocokan email pada saat onboarding pertama kali, lalu secara otomatis memberikan peran `role = 'super_admin'` dan status `active`.
3. Setelah Super Admin pertama aktif, Super Admin tersebut dapat mengangkat pengurus lain melalui menu `/admin/peran`.

---

## 4. Checklist Migrasi ke Domain Kustom & Clerk Production

Selama Fase 1–5, aplikasi berjalan di subdomain `*.pages.dev` menggunakan Clerk Development Instance dan fitur email dinonaktifkan (`EMAIL_ENABLED="false"`).

Ketika domain resmi KAPPAMA (misal: `kappama.org` atau `kappama.id`) telah dibeli (Fase 6), ikuti checklist migrasi berikut:

- [ ] **1. Cloudflare DNS & Pages Custom Domain:** Hubungkan domain kustom ke proyek Cloudflare Pages.
- [ ] **2. Clerk Production Migration:** Konfigurasikan CNAME di Cloudflare DNS dan perbarui ke live keys (`pk_live_...`, `sk_live_...`).
- [ ] **3. Resend Domain Verification:** Verifikasi SPF/DKIM/DMARC di DNS Cloudflare, lalu aktifkan `EMAIL_ENABLED="true"`.
- [ ] **4. Cloudflare Turnstile:** Ganti kunci uji dengan kunci produksi domain asli.
- [ ] **5. Pengujian Alur Penuh:** Uji alur pendaftaran dari pendaftar nyata.

---

## 5. Deployment Alternatif: Self-Hosted Server WSL2 via Cloudflare Tunnel

Selain Cloudflare Pages, KAPPAMA dapat dijalankan langsung di server WSL2 melalui Cloudflare Tunnel (`https://kappama.byngt.my.id` → `http://127.0.0.1:8788`).

### 5.1 Arsitektur & Keputusan Utama
- **Binding loopback saja:** `wrangler pages dev dist` dijalankan dengan `--ip 127.0.0.1 --port 8788` (bukan `0.0.0.0`), sehingga port `8788` tidak dapat dijangkau dari LAN maupun antarmuka non-loopback lain; trafik publik hanya masuk lewat `cloudflared`.
- **Kompatibilitas Pages Functions & Cloudflare Pages:**
  - `functions/[[path]].ts` meneruskan seluruh request non-`/api/` ke `context.next()` agar halaman SPA dan aset statis tidak terkena `404` dari router Hono (`basePath('/api')`), sekaligus mempertahankan seluruh alur `/api/*` dan impor pengujian `functions/*.test.ts`.
  - `public/_routes.json` membatasi pemanggilan Functions hanya pada `["/api/*"]` sehingga deploy ke Cloudflare Pages langsung melayani aset statis dari edge tanpa beban Functions berlebih.
- **Header keamanan (`public/_headers`):**
  - Menetapkan `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `X-Frame-Options: DENY`, serta `Content-Security-Policy` (`frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`) yang tetap mengizinkan Clerk (`*.clerk.accounts.dev`, `*.clerk.com`, `clerk.kappama.byngt.my.id`, `clerk.byngt.my.id`, `img.clerk.com`, `clerk-telemetry.com`, `worker-src blob:`), Cloudflare Turnstile (`challenges.cloudflare.com`), Cloudinary (`api.cloudinary.com`, `res.cloudinary.com`), YouTube (`www.youtube-nocookie.com`, `i.ytimg.com`), Google Fonts, dan fallback gambar Unsplash.
  - `upgrade-insecure-requests` sengaja tidak dipasang di `_headers` agar pengujian HTTP lokal `http://127.0.0.1:8788` tidak gagal; HTTPS/redirect/HSTS ditangani oleh edge Cloudflare pada `https://kappama.byngt.my.id`.
  - Catatan: pada Cloudflare Pages, `_headers` diterapkan pada respons aset statis/HTML SPA (bukan respons dinamis Pages Functions).
- **Proses latar belakang (PM2):** Dikelola melalui `ecosystem.config.cjs` (`max_restarts: 10`, `min_uptime: '10s'`, `restart_delay: 5000`, `exp_backoff_restart_delay: 1000`, `max_memory_restart: '512M'`, `time: true`) dengan rotasi log `pm2-logrotate` (`max_size: 10M`, `retain: 7`, `compress: true`, harian pukul `00:00`).

### 5.2 Instalasi `cloudflared`, Tunnel & Auto-Start (Setelah Zona `byngt.my.id` Active)
Pastikan zona `byngt.my.id` berstatus **Active** di Cloudflare sebelum memulai login:

```bash
# 1. Login CLI (membuat ~/.cloudflared/cert.pem)
~/.local/bin/cloudflared tunnel login

# 2. Buat tunnel khusus (mis. kappama)
~/.local/bin/cloudflared tunnel create kappama
# Catat Tunnel ID yang tampil (<TUNNEL_ID>)

# 3. Buat rute DNS kappama.byngt.my.id
~/.local/bin/cloudflared tunnel route dns kappama kappama.byngt.my.id
```

Buat `~/.cloudflared/config.yml`:
```yaml
tunnel: <TUNNEL_ID>
credentials-file: /home/tarica/.cloudflared/<TUNNEL_ID>.json

ingress:
  - hostname: kappama.byngt.my.id
    service: http://127.0.0.1:8788
  - service: http_status:404
```

Instal sebagai layanan `systemd` agar aktif otomatis saat boot (memerlukan `sudo`):
```bash
sudo dpkg -i ~/tmp_cf/cloudflared-linux-amd64.deb   # opsional: pasang system-wide ke /usr/bin/cloudflared
sudo cloudflared --config /home/tarica/.cloudflared/config.yml service install
sudo systemctl enable --now cloudflared
```

> Untuk mengaktifkan auto-start PM2 saat boot (memerlukan `sudo`):
> ```bash
> sudo env PATH=$PATH:/home/tarica/.nvm/versions/node/v22.23.5/bin /home/tarica/.nvm/versions/node/v22.23.5/lib/node_modules/pm2/bin/pm2 startup systemd -u tarica --hp /home/tarica
> ```

### 5.3 Mengisi Rahasia & Validasi Tanpa Mencetak Nilai
1. Salin `.env` dan `.dev.vars` ke `/home/tarica/projects/KAPPAMA/` (mis. via `scp`). Keduanya sudah terdaftar di `.gitignore`.
2. Kunci izin file:
   ```bash
   chmod 600 .env .dev.vars
   ```
3. Pastikan variabel wajib produksi terisi (tanpa mencetak nilainya):
   ```bash
   node scripts/check-env.mjs
   ```
   - `.env`: `VITE_CLERK_PUBLISHABLE_KEY`, `VITE_TURNSTILE_SITE_KEY` (opsional `DATABASE_URL` untuk Drizzle CLI).
   - `.dev.vars`: `DATABASE_URL`, `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_AUTHORIZED_PARTIES` (mis. `https://kappama.byngt.my.id`), `TURNSTILE_SECRET_KEY`, `CLOUDINARY_URL` (atau `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`), `BOOTSTRAP_SUPER_ADMIN_EMAIL`, `EMAIL_ENABLED="false"`.
4. Tambahkan origin `https://kappama.byngt.my.id` di dashboard **Clerk** (Allowed origins / Redirect URLs / Authorized parties) dan **Cloudflare Turnstile** (Allowed hostnames: `kappama.byngt.my.id`).
5. Build ulang dan restart PM2 (batas waktu build 3 menit):
   ```bash
   timeout 180 pnpm build && pm2 restart kappama-web
   ```

### 5.4 Pembaruan (Update), Verifikasi, Rollback & Pencadangan
- **Pembaruan rutin:**
  ```bash
  cd ~/projects/KAPPAMA
  git pull --ff-only
  COREPACK_ENABLE_DOWNLOAD_PROMPT=0 pnpm install --frozen-lockfile
  node scripts/check-env.mjs
  timeout 180 pnpm build
  pm2 restart kappama-web
  ```
- **Verifikasi setelah deploy/update (tanpa mencetak rahasia):**
  - `curl -sS https://kappama.byngt.my.id/api/health` → `database.status: "ok"`, `auth.clerkConfigured: true`, `turnstile.configured: true`.
  - `curl -sS -o /dev/null -w "%{http_code}\n" https://kappama.byngt.my.id/api/lookups/districts` → `200`.
  - `curl -sS -o /dev/null -w "%{http_code}\n" https://kappama.byngt.my.id/api/admin/content/summary` → `401` (tanpa sesi login).
  - Pastikan `/admin` di browser menampilkan gerbang login/akses ditolak tanpa sesi, serta uji login Clerk, Turnstile, dan unggahan Cloudinary tidak terblokir CSP (cek DevTools Console).
- **Rollback:**
  - Server WSL2:
    ```bash
    cd ~/projects/KAPPAMA
    git log -n 10 --oneline
    git checkout <commit_stabil>
    timeout 180 pnpm build && pm2 restart kappama-web
    ```
    (Untuk rollback permanen pada `main`, gunakan `git revert <commit_bermasalah>` tanpa `--force`.)
  - Cloudflare Pages: buka tab **Deployments** → pilih commit stabil sebelumnya → **Rollback to this deployment**.
- **Pencadangan (Backup):**
  - **Database Neon:** gunakan point-in-time restore atau branch snapshot sebelum migrasi skema mayor.
  - **Kredensial & konfigurasi lokal:** simpan cadangan terenkripsi offline untuk `.env`, `.dev.vars`, `~/.cloudflared/` (`cert.pem`, `config.yml`, `<TUNNEL_ID>.json`), dan `~/.pm2/dump.pm2` (jangan pernah commit ke Git).
  - **Media Cloudinary:** lakukan backup/ekspor aset berkala dari dashboard Cloudinary.

### 5.5 Catatan Kualitas
- `pnpm lint` saat ini melaporkan 1 error bawaan (`no-control-regex`) di `shared/utils/export-builder.ts:86` (di luar cakupan perubahan deployment v0.7.0).

---

## 6. Ringkasan Backup & Rollback Cepat Cloudflare Pages

- **Pencadangan Database:**
  - Manfaatkan fitur point-in-time restore atau branch snapshot pada Neon Console sebelum melakukan migrasi skema mayor.
- **Rollback Deployment:**
  - Jika terjadi kendala pada rilis terbaru di Cloudflare Pages, buka tab **Deployments** di dashboard Cloudflare Pages, pilih commit stabil sebelumnya, lalu klik **Rollback to this deployment**.
