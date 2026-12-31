import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IMPORT_TEMPLATE_HEADERS, MAX_IMPORT_BYTES, parseXlsxBuffer } from '../shared/utils/import-parser';

type QueryHandler = (text: string, values: unknown[]) => unknown[];

const db = vi.hoisted(() => {
  const state: { handler: QueryHandler | null; queries: Array<{ text: string; values: unknown[] }> } = {
    handler: null,
    queries: [],
  };

  const sql = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const hasNested = values.some(
      (v) => typeof v === 'object' && v !== null && Symbol.for('neon.fragment') in v
    );
    if (hasNested) {
      throw new Error('42601: Nested sql fragment is not supported by @neondatabase/serverless');
    }
    const text = strings.join(' ');
    return {
      [Symbol.for('neon.fragment')]: true,
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve()
          .then(() => {
            state.queries.push({ text, values });
            return state.handler ? state.handler(text, values) : [];
          })
          .then(resolve, reject),
    };
  };

  return { state, sql };
});

const auth = vi.hoisted(() => ({
  state: {
    session: null as { userId: string; sessionId: string | null } | null,
    user: null as { id: string; email: string | null; emailVerified: boolean } | null,
  },
}));

vi.mock('@neondatabase/serverless', () => ({ neon: () => db.sql }));
vi.mock('./lib/clerk-auth', () => ({
  AUTH_ERROR_MESSAGES: {
    TOKEN_MISSING: 'Sesi login tidak ditemukan. Silakan login ulang.',
    TOKEN_MALFORMED: 'Sesi login tidak valid.',
    TOKEN_EXPIRED: 'Sesi login sudah kedaluwarsa.',
    TOKEN_NOT_YET_VALID: 'Jam perangkat tidak cocok.',
    ISSUER_MISMATCH: 'Sesi login berasal dari aplikasi lain.',
    AZP_MISMATCH: 'Sesi login tidak cocok dengan aplikasi ini.',
    SIGNATURE_INVALID: 'Tanda tangan sesi tidak valid.',
    JWKS_FETCH_FAILED: 'Server gagal memverifikasi sesi.',
    EMAIL_UNVERIFIED: 'Email belum terverifikasi.',
    CLERK_BACKEND_ERROR: 'Server gagal memeriksa akun.',
  },
  verifyClerkSessionToken: async () =>
    auth.state.session
      ? { ok: true, session: auth.state.session }
      : { ok: false, code: 'TOKEN_MISSING' },
  fetchClerkUser: async () => {
    if (!auth.state.user) return { ok: false, code: 'CLERK_BACKEND_ERROR' };
    if (!auth.state.user.emailVerified || !auth.state.user.email) {
      return { ok: false, code: 'EMAIL_UNVERIFIED' };
    }
    return { ok: true, user: auth.state.user };
  },
}));

const { app } = await import('./[[path]]');

const ENV = {
  DATABASE_URL: 'postgres://test.invalid/db',
  CLERK_PUBLISHABLE_KEY: 'pk_test_Y2xlcmsudGVzdC5leGFtcGxlJA==',
  CLERK_SECRET_KEY: 'sk_test_mock',
};
const AUTH_HEADER = { Authorization: 'Bearer token' };
const UNI_ID = '11111111-1111-4111-8111-111111111111';
const PRODI_ID = '22222222-2222-4222-8222-222222222222';
const IND_ID = '33333333-3333-4333-8333-333333333333';

function loginAs(role: 'member' | 'content_admin' | 'super_admin', id = 'u-admin') {
  auth.state.session = { userId: `clerk_${id}`, sessionId: 'sess' };
  auth.state.user = { id: `clerk_${id}`, email: `${id}@example.test`, emailVerified: true };
  return { id, clerk_user_id: `clerk_${id}`, email: `${id}@example.test`, role };
}

function setupMasterDb(adminUser: ReturnType<typeof loginAs>, existingEmails: string[] = [], existingUsernames: string[] = []) {
  db.state.handler = (text) => {
    if (text.includes('FROM users') && text.includes('clerk_user_id')) return [adminUser];
    if (text.includes('FROM universities WHERE is_active = true')) {
      return [{ id: UNI_ID, name: 'Politeknik Negeri Malang', abbreviation: 'Polinema' }];
    }
    if (text.includes('FROM study_programs sp') || text.includes('FROM study_programs WHERE is_active = true')) {
      return [{ id: PRODI_ID, university_id: UNI_ID, university_name: 'Politeknik Negeri Malang', name: 'Teknik Informatika', degree_level: 'D4' }];
    }
    if (text.includes('FROM districts')) return [{ id: '35.01.04', name: 'Pacitan' }];
    if (text.includes('FROM villages')) {
      return [{ id: '35.01.04.1001', district_id: '35.01.04', district_name: 'Pacitan', name: 'Pacitan' }];
    }
    if (text.includes('FROM industries WHERE is_active = true')) {
      return [{ id: IND_ID, name: 'Teknologi Informasi' }];
    }
    if (text.includes('SELECT LOWER(email) AS email FROM users')) {
      return existingEmails.map((email) => ({ email: email.toLowerCase() }));
    }
    if (text.includes('SELECT LOWER(username) AS username FROM member_profiles')) {
      return existingUsernames.map((username) => ({ username: username.toLowerCase() }));
    }
    if (text.includes('INSERT INTO users')) return [{ id: 'new-user-id' }];
    if (text.includes('INSERT INTO member_profiles')) return [{ id: 'new-member-id' }];
    return [];
  };
}

function request(path: string, init: RequestInit = {}) {
  return app.request(`/api${path}`, init, ENV);
}

function makeCsvFile(csv: string, name = 'impor.csv') {
  return new File([csv], name, { type: 'text/csv' });
}

beforeEach(() => {
  db.state.handler = null;
  db.state.queries = [];
  auth.state.session = null;
  auth.state.user = null;
});

describe('Impor anggota: otorisasi, template, dan batas keamanan', () => {
  it('menolak pengunjung anonim (401) dan member biasa (403)', async () => {
    expect((await request('/admin/imports/template')).status).toBe(401);
    expect((await request('/admin/imports/members', { method: 'POST' })).status).toBe(401);

    const member = loginAs('member', 'u-member');
    db.state.handler = (text) => (text.includes('FROM users') ? [member] : []);
    expect((await request('/admin/imports/template', { headers: AUTH_HEADER })).status).toBe(403);
    expect((await request('/admin/imports/members', { method: 'POST', headers: AUTH_HEADER })).status).toBe(403);
  });

  it('mengunduh template .xlsx 3 lembar dengan 22 kolom resmi, 2 contoh, dan referensi alumni/industri', async () => {
    const admin = loginAs('content_admin');
    setupMasterDb(admin);

    const res = await request('/admin/imports/template', { headers: AUTH_HEADER });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('spreadsheetml.sheet');

    const bytes = new Uint8Array(await res.arrayBuffer());
    const xmlDump = new TextDecoder().decode(bytes);
    expect(xmlDump).toContain('Data Anggota');
    expect(xmlDump).toContain('Contoh Pengisian');
    expect(xmlDump).toContain('Referensi Master Data');
    expect(xmlDump).toContain('contoh.aktif@email.id');
    expect(xmlDump).toContain('contoh.alumni@email.id');
    expect(xmlDump).toContain('Teknologi Informasi');
    expect(xmlDump).toContain('Studi Lanjut');

    const sheet1 = await parseXlsxBuffer(bytes);
    expect(sheet1).toHaveLength(1);
    expect(sheet1[0]).toEqual([...IMPORT_TEMPLATE_HEADERS]);
    expect(sheet1[0]).toHaveLength(22);
  });

  it('menolak berkas > 2 MB (413) dan > 500 baris (422)', async () => {
    const admin = loginAs('super_admin');
    setupMasterDb(admin);

    const bigFile = new File([new Uint8Array(MAX_IMPORT_BYTES + 1)], 'besar.csv', { type: 'text/csv' });
    const bigForm = new FormData();
    bigForm.append('file', bigFile);
    expect((await request('/admin/imports/members', { method: 'POST', headers: AUTH_HEADER, body: bigForm })).status).toBe(413);

    const header = IMPORT_TEMPLATE_HEADERS.join(',');
    const lines = [header, ...Array.from({ length: 501 }, (_, i) => `u${i}@example.test,Nama ${i},user_${i},081234567890,,,Anggota Aktif,2024,Polinema,D4,Teknik Informatika,Pacitan,Pacitan,Jl. Uji No 1,,,,,,,Tidak,Ya`)];
    const manyForm = new FormData();
    manyForm.append('file', makeCsvFile(lines.join('\n')));
    expect((await request('/admin/imports/members', { method: 'POST', headers: AUTH_HEADER, body: manyForm })).status).toBe(422);
  });
});

describe('Impor anggota: validasi baris, pratinjau, simpan, dan audit log', () => {
  const HEADER = `Timestamp,${IMPORT_TEMPLATE_HEADERS.join(',')}`;

  it('memvalidasi Anggota Aktif, Alumni (wajib Tahun Lulus & Status Saat Ini), LinkedIn, consent, duplikat, dan formula injection', async () => {
    const admin = loginAs('content_admin');
    setupMasterDb(admin, ['lama@example.test'], ['user_lama']);

    const csv = [
      HEADER,
      // 1. Valid Anggota Aktif (semua kolom alumni kosong, Google Form Timestamp diabaikan, WA teks 08... terjaga)
      '2026/12/31,baru@example.test,Anggota Baru,user_baru,081234567890,@ig_baru,,Anggota Aktif,2024,Polinema,D4,Teknik Informatika,Pacitan,Pacitan,Jl. Mawar No 10,,,,,,,Tidak,Ya',
      // 2. Valid Alumni lengkap (disimpan ke alumni_details + LinkedIn)
      '2026/12/31,alumni.ok@example.test,Alumni Sukses,user_alumni,081234567899,ig_al,https://www.linkedin.com/in/alumni-ok,Alumni,2019,Polinema,D4,Teknik Informatika,Pacitan,Pacitan,Jl. Diponegoro No 8,2023,Bekerja,Engineer,PT Nusantara,Teknologi Informasi,Kota Malang,Tidak,Ya',
      // 3. Alumni tanpa Tahun Lulus & Status Saat Ini -> error/ditolak
      '2026/12/31,alumni.kurang@example.test,Alumni Kurang,user_al_kurang,081234567898,,,Alumni,2019,Polinema,D4,Teknik Informatika,Pacitan,Pacitan,Jl. Diponegoro No 9,,,,,,,Tidak,Ya',
      // 4. LinkedIn scheme berbahaya (javascript:) -> error/ditolak
      '2026/12/31,badlink@example.test,Bad Link,user_badlink,081234567897,,javascript:alert(1),Anggota Aktif,2024,Polinema,D4,Teknik Informatika,Pacitan,Pacitan,Jl. Melati No 1,,,,,,,Tidak,Ya',
      // 5. Tanpa persetujuan data -> error/ditolak
      '2026/12/31,tolak@example.test,Tanpa Izin,user_tolak,081234567891,,,Anggota Aktif,2024,Polinema,D4,Teknik Informatika,Pacitan,Pacitan,Jl. Melati No 2,,,,,,,Tidak,Tidak',
      // 6. Email sudah ada (beda huruf besar) -> skip
      '2026/12/31,LAMA@example.test,Duplikat Email,user_dup1,081234567892,,,Anggota Aktif,2024,Polinema,D4,Teknik Informatika,Pacitan,Pacitan,Jl. Kenanga No 3,,,,,,,Tidak,Ya',
      // 7. Username sudah ada -> skip
      '2026/12/31,baru2@example.test,Duplikat Username,USER_LAMA,081234567893,,,Anggota Aktif,2024,Polinema,D4,Teknik Informatika,Pacitan,Pacitan,Jl. Kenanga No 4,,,,,,,Tidak,Ya',
      // 8. Formula injection -> error/ditolak
      '2026/12/31,evil@example.test,"=HYPERLINK(""http://evil"")",user_evil,081234567894,,,Anggota Aktif,2024,Polinema,D4,Teknik Informatika,Pacitan,Pacitan,Jl. Kenanga No 5,,,,,,,Tidak,Ya',
    ].join('\n');

    const previewForm = new FormData();
    previewForm.append('mode', 'preview');
    previewForm.append('file', makeCsvFile(csv));

    const previewRes = await request('/admin/imports/members', {
      method: 'POST',
      headers: AUTH_HEADER,
      body: previewForm,
    });
    expect(previewRes.status).toBe(200);
    const previewBody = (await previewRes.json()) as {
      data: {
        ignoredColumns: string[];
        summary: { valid: number; skipped: number; failed: number };
        rows: Array<{ status: string; errors: string[]; preview: { whatsappDisplay: string; alumniSummary: string; linkedin: string } }>;
      };
    };
    expect(previewBody.data.ignoredColumns).toEqual(['Timestamp']);
    expect(previewBody.data.summary).toEqual({ valid: 2, imported: 0, skipped: 2, failed: 4 });
    expect(previewBody.data.rows[0].preview.whatsappDisplay).toBe('081234567890');
    expect(previewBody.data.rows[1].preview.alumniSummary).toContain('Lulus 2023');
    expect(previewBody.data.rows[1].preview.linkedin).toBe('https://www.linkedin.com/in/alumni-ok');
    expect(previewBody.data.rows[2].errors.join(' ')).toContain('Tahun Lulus wajib diisi untuk Alumni.');
    expect(previewBody.data.rows[2].errors.join(' ')).toContain('Status Saat Ini wajib diisi untuk Alumni.');
    expect(db.state.queries.some((q) => q.text.includes('INSERT INTO users'))).toBe(false);

    // Commit
    db.state.queries = [];
    const commitForm = new FormData();
    commitForm.append('mode', 'commit');
    commitForm.append('file', makeCsvFile(csv));

    const commitRes = await request('/admin/imports/members', {
      method: 'POST',
      headers: AUTH_HEADER,
      body: commitForm,
    });
    expect(commitRes.status).toBe(200);
    const commitBody = (await commitRes.json()) as { data: { summary: { imported: number; skipped: number; failed: number } } };
    expect(commitBody.data.summary).toEqual({ valid: 0, imported: 2, skipped: 2, failed: 4 });

    const insertUsers = db.state.queries.filter((q) => q.text.includes('INSERT INTO users'));
    expect(insertUsers).toHaveLength(2);
    for (const q of insertUsers) {
      expect(String(q.values[0])).toMatch(/^import:[0-9a-f-]+$/);
      expect(q.text).toContain("'member'");
    }

    const insertProfiles = db.state.queries.filter((q) => q.text.includes('INSERT INTO member_profiles'));
    expect(insertProfiles).toHaveLength(2);
    expect(insertProfiles[0].text).toContain("'pending'");
    expect(insertProfiles[0].values).toContain('+6281234567890');
    expect(insertProfiles[1].values).toContain('https://www.linkedin.com/in/alumni-ok');

    const insertAlumni = db.state.queries.filter((q) => q.text.includes('INSERT INTO alumni_details'));
    expect(insertAlumni).toHaveLength(1);
    expect(insertAlumni[0].values).toEqual([
      'new-member-id',
      2023,
      'working',
      'Engineer',
      'PT Nusantara',
      IND_ID,
      'Kota Malang',
    ]);

    const audit = db.state.queries.find((q) => JSON.stringify(q.values).includes('MEMBERS_IMPORTED'));
    expect(audit).toBeDefined();
    // Tidak boleh ada PII di metadata audit log
    expect(JSON.stringify(audit!.values)).not.toContain('baru@example.test');
    expect(JSON.stringify(audit!.values)).not.toContain('alumni.ok@example.test');
    expect(JSON.stringify(audit!.values)).not.toContain('Anggota Baru');
    expect(JSON.stringify(audit!.values)).not.toContain('081234567890');
  });
});

describe('Penghubungan akun impor saat login Clerk', () => {
  it('MENOLAK penghubungan akun bila email belum terverifikasi', async () => {
    auth.state.session = { userId: 'clerk_unverified', sessionId: 'sess' };
    auth.state.user = { id: 'clerk_unverified', email: 'baru@example.test', emailVerified: false };

    const res = await request('/me', { headers: AUTH_HEADER });
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe('EMAIL_UNVERIFIED');
    expect(db.state.queries.some((q) => q.text.includes('UPDATE users'))).toBe(false);
  });

  it('menghubungkan akun impor (case-insensitive) hanya untuk baris import: dan role member saat email terverifikasi', async () => {
    auth.state.session = { userId: 'clerk_owner', sessionId: 'sess' };
    auth.state.user = { id: 'clerk_owner', email: 'Baru@Example.TEST', emailVerified: true };

    db.state.handler = (text) => {
      if (text.includes('WHERE clerk_user_id =')) return [];
      if (text.includes("clerk_user_id LIKE 'import:%'")) {
        return [{ id: 'imp-user-1', clerk_user_id: 'clerk_owner', email: 'Baru@Example.TEST', role: 'member' }];
      }
      return [];
    };

    const res = await request('/me', { headers: AUTH_HEADER });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { user: { id: string; role: string } } };
    expect(body.data.user.id).toBe('imp-user-1');
    expect(body.data.user.role).toBe('member');

    const linkQuery = db.state.queries.find((q) => q.text.includes("clerk_user_id LIKE 'import:%'"));
    expect(linkQuery).toBeDefined();
    expect(linkQuery!.text).toContain('LOWER(email) = LOWER(');
    expect(linkQuery!.text).toContain("AND role = 'member'");

    const audit = db.state.queries.find(
      (q) => q.text.includes('INSERT INTO audit_logs') && q.text.includes('IMPORTED_ACCOUNT_LINKED')
    );
    expect(audit).toBeDefined();
    expect(JSON.stringify(audit!.values)).not.toContain('Baru@Example.TEST');
  });
});
