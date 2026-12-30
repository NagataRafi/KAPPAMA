import { neon } from '@neondatabase/serverless';
import fs from 'fs';

/**
 * Skrip pembersih akun anggota dummy pengujian (clerk_user_id LIKE 'user_dummy_%').
 *
 * Cara pakai:
 *   Dry-run (default, TIDAK menghapus data):
 *     node db/cleanup-dummy.js
 *
 *   Hapus permanen (wajib flag --confirm):
 *     node db/cleanup-dummy.js --confirm
 */

function loadEnv() {
  const envPaths = ['.env', '.dev.vars'];
  for (const envPath of envPaths) {
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf-8');
      for (const line of content.split('\n')) {
        const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
        if (match) {
          const key = match[1];
          let value = (match[2] || '').trim();
          if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
            value = value.slice(1, -1);
          }
          if (!process.env[key]) {
            process.env[key] = value;
          }
        }
      }
    }
  }
}

loadEnv();

const dbUrl = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!dbUrl) {
  console.error('DATABASE_URL tidak ditemukan di lingkungan atau berkas env lokal.');
  process.exit(1);
}

const isConfirmed = process.argv.includes('--confirm');
const sql = neon(dbUrl);

async function main() {
  // Hanya menyentuh akun dengan prefiks 'user_dummy_' — akun nyata tidak pernah disentuh.
  const targets = await sql`
    SELECT u.id, u.clerk_user_id, u.role, m.username, m.status
    FROM users u
    LEFT JOIN member_profiles m ON m.user_id = u.id
    WHERE u.clerk_user_id LIKE 'user_dummy_%'
    ORDER BY u.clerk_user_id ASC
  `;

  if (targets.length === 0) {
    console.log('Tidak ada akun dummy (clerk_user_id LIKE \'user_dummy_%\') yang ditemukan.');
    return;
  }

  console.log(`Ditemukan ${targets.length} akun dummy:`);
  for (const row of targets) {
    console.log(`  - ${row.clerk_user_id} | username=${row.username ?? '-'} | status=${row.status ?? '-'} | role=${row.role}`);
  }

  if (!isConfirmed) {
    console.log('\n[DRY-RUN] Tidak ada data yang dihapus. Jalankan ulang dengan flag --confirm untuk menghapus akun dummy di atas.');
    return;
  }

  const userIds = targets.map((t) => t.id);

  // Lepaskan referensi opsional non-cascade terlebih dahulu agar penghapusan users tidak gagal FK.
  await sql`
    UPDATE member_profiles
    SET approved_by = NULL
    WHERE approved_by = ANY(${userIds}::uuid[])
  `;
  await sql`
    UPDATE audit_logs
    SET actor_id = NULL
    WHERE actor_id = ANY(${userIds}::uuid[])
  `;

  const deleted = await sql`
    DELETE FROM users
    WHERE clerk_user_id LIKE 'user_dummy_%'
    RETURNING id
  `;

  console.log(`\nBerhasil menghapus ${deleted.length} akun dummy beserta profil dan detail alumni terkait.`);
}

main().catch((err) => {
  console.error('Gagal menjalankan cleanup-dummy:', err instanceof Error ? err.message : 'Kesalahan tidak diketahui');
  process.exit(1);
});
