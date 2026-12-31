#!/usr/bin/env node
/**
 * Pemeriksa kelengkapan nama variabel .env dan .dev.vars tanpa mencetak nilai rahasia.
 * Hanya menampilkan NAMA variabel dan status (MISSING / EMPTY / PLACEHOLDER / INVALID_FLAG).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const rootDir = process.cwd();

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const content = fs.readFileSync(filePath, 'utf8');
  const map = new Map();
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1).trim();
    }
    map.set(key, value);
  }
  return map;
}

function checkMode600(filePath, label) {
  const mode = fs.statSync(filePath).mode & 0o777;
  if ((mode & 0o077) !== 0) {
    console.log(`  [PERINGATAN IZIN] ${label}: izin terlalu terbuka (${mode.toString(8)}), jalankan: chmod 600 ${label}`);
    return false;
  }
  return true;
}

function checkVars(label, targetPath, examplePath, requiredKeys, options = {}) {
  const { cloudinaryGroup = false, requireEmailDisabled = false, optionalKeys = [] } = options;
  const exampleMap = parseEnvFile(examplePath) ?? new Map();
  const actualMap = parseEnvFile(targetPath);

  console.log(`\n=== ${label} ===`);
  if (actualMap === null) {
    console.log(`  [FILE BELUM ADA] ${label}`);
    for (const key of requiredKeys) {
      console.log(`  - ${key}: FILE_MISSING`);
    }
    if (cloudinaryGroup) {
      console.log('  - CLOUDINARY_URL atau (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET): FILE_MISSING');
    }
    return false;
  }

  let ok = checkMode600(targetPath, label);

  for (const key of requiredKeys) {
    if (!actualMap.has(key)) {
      console.log(`  - ${key}: MISSING`);
      ok = false;
      continue;
    }
    const val = actualMap.get(key);
    if (!val) {
      console.log(`  - ${key}: EMPTY`);
      ok = false;
      continue;
    }
    if (exampleMap.has(key) && exampleMap.get(key) && val === exampleMap.get(key) && key !== 'EMAIL_ENABLED') {
      console.log(`  - ${key}: PLACEHOLDER`);
      ok = false;
      continue;
    }
    if (requireEmailDisabled && key === 'EMAIL_ENABLED' && val.toLowerCase() !== 'false') {
      console.log(`  - ${key}: MUST_BE_FALSE`);
      ok = false;
      continue;
    }
    if (key.startsWith('VITE_') && /^sk_(?:live|test)_/i.test(val)) {
      console.log(`  - ${key}: FORBIDDEN_SECRET_KEY_IN_VITE_ENV`);
      ok = false;
      continue;
    }
    if (key === 'VITE_TURNSTILE_SITE_KEY' && !/^0x[0-9A-Za-z_-]{15,35}$/.test(val)) {
      console.log(`  - ${key}: INVALID_TURNSTILE_SITEKEY_FORMAT`);
      ok = false;
    }
  }

  if (cloudinaryGroup) {
    const hasUrl = Boolean(actualMap.get('CLOUDINARY_URL')) && actualMap.get('CLOUDINARY_URL') !== exampleMap.get('CLOUDINARY_URL');
    const splitKeys = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];
    const missingOrPlaceholderSplit = splitKeys.filter((k) => {
      const v = actualMap.get(k);
      return !v || (exampleMap.has(k) && v === exampleMap.get(k));
    });
    if (!hasUrl && missingOrPlaceholderSplit.length > 0) {
      console.log(`  - CLOUDINARY_*: MISSING_OR_EMPTY (isi CLOUDINARY_URL atau lengkapi: ${missingOrPlaceholderSplit.join(', ')})`);
      ok = false;
    }
  }

  for (const key of exampleMap.keys()) {
    if (requiredKeys.includes(key)) continue;
    if (cloudinaryGroup && key.startsWith('CLOUDINARY_')) continue;
    if (optionalKeys.includes(key)) continue;
    if (!actualMap.has(key)) {
      console.log(`  - ${key}: MISSING (dari template)`);
    } else if (!actualMap.get(key)) {
      console.log(`  - ${key}: EMPTY (dari template)`);
    }
  }

  if (ok) {
    console.log(`  [OK] Semua variabel wajib pada ${label} terisi (nilai tidak ditampilkan).`);
  }
  return ok;
}

const envOk = checkVars(
  '.env',
  path.join(rootDir, '.env'),
  path.join(rootDir, '.env.example'),
  ['VITE_CLERK_PUBLISHABLE_KEY', 'VITE_TURNSTILE_SITE_KEY'],
  { optionalKeys: ['DATABASE_URL'] }
);

const devVarsOk = checkVars(
  '.dev.vars',
  path.join(rootDir, '.dev.vars'),
  path.join(rootDir, '.dev.vars.example'),
  [
    'DATABASE_URL',
    'CLERK_PUBLISHABLE_KEY',
    'CLERK_SECRET_KEY',
    'CLERK_AUTHORIZED_PARTIES',
    'TURNSTILE_SECRET_KEY',
    'BOOTSTRAP_SUPER_ADMIN_EMAIL',
    'EMAIL_ENABLED',
  ],
  {
    cloudinaryGroup: true,
    requireEmailDisabled: true,
    optionalKeys: ['RESEND_API_KEY', 'RESEND_FROM_EMAIL'],
  }
);

if (!envOk || !devVarsOk) {
  console.log(`\nStatus: BELUM LENGKAP (host: ${os.hostname()}). Tidak ada nilai rahasia yang dicetak.`);
  process.exit(1);
}

console.log('\nStatus: LENGKAP. Tidak ada nilai rahasia yang dicetak.');
