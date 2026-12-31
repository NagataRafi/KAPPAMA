import { beforeEach, describe, expect, it, vi } from 'vitest';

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
    SIGNATURE_INVALID: 'Tanda tangan sesi login tidak valid.',
    JWKS_FETCH_FAILED: 'Server tidak dapat memverifikasi sesi saat ini.',
    EMAIL_UNVERIFIED: 'Email akun belum terverifikasi.',
    CLERK_BACKEND_ERROR: 'Server gagal memeriksa akun Anda.',
  },
  verifyClerkSessionToken: async () =>
    auth.state.session ? { ok: true, session: auth.state.session } : { ok: false, code: 'TOKEN_MISSING' },
  fetchClerkUser: async () =>
    !auth.state.user
      ? { ok: false, code: 'CLERK_BACKEND_ERROR' }
      : auth.state.user.emailVerified
        ? { ok: true, user: auth.state.user }
        : { ok: false, code: 'EMAIL_UNVERIFIED' },
}));

const { app } = await import('./[[path]]');

const ENV = {
  DATABASE_URL: 'postgresql://test',
  CLERK_SECRET_KEY: 'sk_test_dummy',
  CLERK_PUBLISHABLE_KEY: 'pk_test_dummy',
};

const AUTH_HEADER = { Authorization: 'Bearer session-token' };

function loginAs(role: 'member' | 'content_admin' | 'super_admin', id = '11111111-1111-4111-8111-111111111111') {
  auth.state.session = { userId: `clerk_${id}`, sessionId: 'sess_1' };
  auth.state.user = { id: `clerk_${id}`, email: `${role}@example.com`, emailVerified: true };
  return { id, clerk_user_id: `clerk_${id}`, email: `${role}@example.com`, role };
}

function request(path: string, init: RequestInit = {}) {
  return app.request(`/api${path}`, init, ENV);
}

function jsonInit(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { ...AUTH_HEADER, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

const VALID_MEMBER_EDIT = {
  fullName: 'Bagas Pratama',
  username: 'bagas_pacitan',
  whatsapp: '081234567890',
  instagram: 'bagas',
  linkedin: '',
  memberType: 'active',
  cohortYear: 2024,
  universityId: '22222222-2222-4222-8222-222222222222',
  studyProgramId: '33333333-3333-4333-8333-333333333333',
  districtId: '35.01.04',
  villageId: '35.01.04.2006',
  addressDetail: 'Dusun Krajan RT 02 RW 01',
  hideContact: false,
};

beforeEach(() => {
  db.state.handler = null;
  db.state.queries = [];
  auth.state.session = null;
  auth.state.user = null;
});

describe('Fase 4B: matriks otorisasi per peran', () => {
  const sharedAdminEndpoints: Array<[string, RequestInit]> = [
    ['/admin/members', { headers: AUTH_HEADER }],
    ['/admin/approvals', { headers: AUTH_HEADER }],
    [
      '/admin/approvals/bulk',
      jsonInit('POST', { ids: ['44444444-4444-4444-8444-444444444444'], action: 'approve' }),
    ],
  ];

  const superAdminOnlyEndpoints: Array<[string, RequestInit]> = [
    ['/admin/users', { headers: AUTH_HEADER }],
    ['/admin/users/22222222-2222-4222-8222-222222222222/role', jsonInit('PUT', { role: 'content_admin' })],
    ['/admin/stats', { headers: AUTH_HEADER }],
    ['/admin/exports/members?format=csv', { headers: AUTH_HEADER }],
    ['/admin/master-data/universities', { headers: AUTH_HEADER }],
    ['/admin/master-data/study-programs', { headers: AUTH_HEADER }],
    ['/admin/master-data/industries', { headers: AUTH_HEADER }],
    ['/admin/master-data/regions', { headers: AUTH_HEADER }],
    ['/admin/audit-logs', { headers: AUTH_HEADER }],
  ];

  it('menolak member biasa dengan 403 di seluruh endpoint Fase 4B', async () => {
    const member = loginAs('member');
    db.state.handler = (text) => (text.includes('FROM users') ? [member] : []);

    for (const [path, init] of [...sharedAdminEndpoints, ...superAdminOnlyEndpoints]) {
      const res = await request(path, init);
      expect(res.status, path).toBe(403);
    }
  });

  it('Admin Konten boleh antrean/anggota tetapi ditolak 403 untuk peran, statistik, ekspor, master data, dan audit log', async () => {
    const admin = loginAs('content_admin');
    db.state.handler = (text) => (text.includes('FROM users') ? [admin] : []);

    const membersRes = await request('/admin/members', { headers: AUTH_HEADER });
    expect(membersRes.status).toBe(200);

    const approvalsRes = await request('/admin/approvals', { headers: AUTH_HEADER });
    expect(approvalsRes.status).toBe(200);

    for (const [path, init] of superAdminOnlyEndpoints) {
      const res = await request(path, init);
      expect(res.status, `content_admin pada ${path}`).toBe(403);
    }
  });

  it('Admin Konten ditolak 403 saat mencoba mengedit atau menangguhkan Super Admin', async () => {
    const admin = loginAs('content_admin');
    db.state.handler = (text) => {
      if (text.includes('FROM users') && !text.includes('JOIN users')) return [admin];
      if (text.includes('JOIN users u')) {
        return [{ id: 'm-boss', user_role: 'super_admin', target_role: 'super_admin' }];
      }
      return [];
    };

    const editRes = await request('/admin/members/m-boss', jsonInit('PUT', VALID_MEMBER_EDIT));
    expect(editRes.status).toBe(403);

    const suspendRes = await request(
      '/admin/members/m-boss/suspend',
      jsonInit('POST', { reason: 'Percobaan ilegal' })
    );
    expect(suspendRes.status).toBe(403);
  });

  it('Super Admin dapat mengakses statistik, daftar peran, master data, dan audit log', async () => {
    const boss = loginAs('super_admin');
    db.state.handler = (text) => {
      if (text.includes('FROM users') && text.includes('clerk_user_id')) return [boss];
      if (text.includes('active_students')) {
        return [{ active_students: 10, alumni: 4, pending: 2, rejected: 1, suspended: 0, total_profiles: 17, total_users: 18 }];
      }
      return [];
    };

    for (const path of ['/admin/stats', '/admin/users', '/admin/master-data/universities', '/admin/master-data/regions', '/admin/audit-logs']) {
      const res = await request(path, { headers: AUTH_HEADER });
      expect(res.status, path).toBe(200);
    }
  });
});

describe('Fase 4B: validasi edit anggota & perlindungan LAST_SUPER_ADMIN', () => {
  it('menolak edit anggota bila username atau WhatsApp sudah dipakai anggota lain (409)', async () => {
    const boss = loginAs('super_admin');
    db.state.handler = (text) => {
      if (text.includes('FROM users') && text.includes('clerk_user_id')) return [boss];
      if (text.includes('SELECT m.*, u.role AS user_role')) {
        return [{ id: 'm1', user_role: 'member', full_name: 'Lama', username: 'lama', whatsapp: '+628111111111', member_type: 'active', cohort_year: 2023 }];
      }
      if (text.includes('LOWER(username)')) return [{ id: 'm-other' }];
      return [];
    };

    const dupUser = await request('/admin/members/m1', jsonInit('PUT', VALID_MEMBER_EDIT));
    expect(dupUser.status).toBe(409);
    expect(((await dupUser.json()) as { error: { code: string } }).error.code).toBe('USERNAME_TAKEN');

    db.state.handler = (text) => {
      if (text.includes('FROM users') && text.includes('clerk_user_id')) return [boss];
      if (text.includes('SELECT m.*, u.role AS user_role')) {
        return [{ id: 'm1', user_role: 'member', full_name: 'Lama', username: 'lama', whatsapp: '+628111111111', member_type: 'active', cohort_year: 2023 }];
      }
      if (text.includes('LOWER(username)')) return [];
      if (text.includes('WHERE whatsapp =')) return [{ id: 'm-other' }];
      return [];
    };

    const dupWa = await request('/admin/members/m1', jsonInit('PUT', VALID_MEMBER_EDIT));
    expect(dupWa.status).toBe(409);
    expect(((await dupWa.json()) as { error: { code: string } }).error.code).toBe('WHATSAPP_TAKEN');
  });

  it('mencatat MEMBER_UPDATED hanya dengan daftar kolom berubah (tanpa PII di log)', async () => {
    const boss = loginAs('super_admin');
    db.state.handler = (text) => {
      if (text.includes('FROM users') && text.includes('clerk_user_id')) return [boss];
      if (text.includes('SELECT m.*, u.role AS user_role')) {
        return [{
          id: 'm1',
          user_role: 'member',
          full_name: 'Nama Lama',
          username: 'bagas_pacitan',
          whatsapp: '+6281234567890',
          member_type: 'active',
          cohort_year: 2024,
          university_id: VALID_MEMBER_EDIT.universityId,
          study_program_id: VALID_MEMBER_EDIT.studyProgramId,
          district_id: '35.01.04',
          village_id: '35.01.04.2006',
          address_detail: 'Dusun Krajan RT 02 RW 01',
          hide_contact: false,
        }];
      }
      return [];
    };

    const res = await request('/admin/members/m1', jsonInit('PUT', VALID_MEMBER_EDIT));
    expect(res.status).toBe(200);
    const audit = db.state.queries.find((q) => q.text.includes('INSERT INTO audit_logs') && JSON.stringify(q.values).includes('MEMBER_UPDATED'));
    expect(audit).toBeDefined();
    expect(JSON.stringify(audit?.values)).toContain('full_name');
    expect(JSON.stringify(audit?.values)).not.toContain('Bagas Pratama');
    expect(JSON.stringify(audit?.values)).not.toContain('Dusun Krajan');
  });

  it('menjaga LAST_SUPER_ADMIN saat pencabutan Super Admin terakhir (409)', async () => {
    const boss = loginAs('super_admin');
    db.state.handler = (text) => {
      if (text.includes('FROM users WHERE id')) return [{ id: boss.id, role: 'super_admin' }];
      if (text.includes('COUNT(*)::int AS count')) return [{ count: 1 }];
      if (text.includes('FROM users')) return [boss];
      return [];
    };

    const res = await request(`/admin/users/${boss.id}/role`, jsonInit('PUT', { role: 'member' }));
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('LAST_SUPER_ADMIN');
  });
});

describe('Fase 4B: antrean massal, auto-approve 24 jam, ekspor aman, & master data', () => {
  it('menolak aksi tolak massal tanpa alasan (422) dan tidak menimpa pendaftar yang sudah auto-approve >24 jam', async () => {
    const admin = loginAs('content_admin');
    const idPending = '55555555-5555-4555-8555-555555555555';
    const idExpired = '66666666-6666-4666-8666-666666666666';

    db.state.handler = (text) => (text.includes('FROM users') ? [admin] : []);
    const badReject = await request(
      '/admin/approvals/bulk',
      jsonInit('POST', { ids: [idPending], action: 'reject', reason: '' })
    );
    expect(badReject.status).toBe(422);

    db.state.handler = (text, values) => {
      if (text.includes('FROM users')) return [admin];
      if (text.includes('SELECT id, status, submitted_at')) {
        if (values[0] === idExpired) {
          return [{ id: idExpired, status: 'pending', submitted_at: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString() }];
        }
        return [{ id: idPending, status: 'pending', submitted_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString() }];
      }
      if (text.includes("SET status = 'rejected'")) return [{ id: idPending }];
      return [];
    };

    const res = await request(
      '/admin/approvals/bulk',
      jsonInit('POST', { ids: [idPending, idExpired], action: 'reject', reason: 'Kecamatan tidak lengkap' })
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { processed: number; autoPromoted: number } };
    expect(body.data.processed).toBe(1);
    expect(body.data.autoPromoted).toBe(1);

    const rejectAudit = db.state.queries.find((q) => JSON.stringify(q.values).includes('MEMBER_REJECTED'));
    expect(rejectAudit).toBeDefined();
    expect(JSON.stringify(rejectAudit?.values)).not.toContain('Kecamatan tidak lengkap');
  });

  it('ekspor CSV & XLSX menetralkan payload formula injection dan mencatat audit MEMBERS_EXPORTED', async () => {
    const boss = loginAs('super_admin');
    const sampleRow = {
      full_name: '=HYPERLINK("http://evil.example")',
      username: 'calon_uji',
      email: 'calon@example.com',
      whatsapp: '+6281234567890',
      member_type: 'active',
      status: 'active',
      cohort_year: 2024,
      university_name: 'Universitas Brawijaya',
      study_program_name: 'S1 Teknik Informatika',
      district_name: 'Pacitan',
      village_name: 'Pacitan',
    };

    db.state.handler = (text) => {
      if (text.includes('FROM users') && text.includes('clerk_user_id')) return [boss];
      if (text.includes('SELECT id, status, submitted_at')) return [];
      if (text.includes('FROM member_profiles m')) return [sampleRow];
      return [];
    };

    const csvRes = await request('/admin/exports/members?format=csv&columns=fullName,whatsapp', {
      headers: AUTH_HEADER,
    });
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get('Content-Type')).toContain('text/csv');
    const csvText = await csvRes.text();
    expect(csvText).toContain('\'=HYPERLINK(""http://evil.example"")');
    expect(csvText).toContain("'+6281234567890");

    const xlsxRes = await request('/admin/exports/members?format=xlsx&columns=fullName,whatsapp', {
      headers: AUTH_HEADER,
    });
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers.get('Content-Type')).toContain('spreadsheetml.sheet');
    const xlsxBytes = new Uint8Array(await xlsxRes.arrayBuffer());
    expect(xlsxBytes[0]).toBe(0x50);
    expect(xlsxBytes[1]).toBe(0x4b);
    const xlsxXml = new TextDecoder().decode(xlsxBytes);
    expect(xlsxXml).toContain('&apos;=HYPERLINK');

    const audit = db.state.queries.find((q) => JSON.stringify(q.values).includes('MEMBERS_EXPORTED'));
    expect(audit).toBeDefined();
    expect(JSON.stringify(audit?.values)).not.toContain('calon@example.com');
  });

  it('menonaktifkan kampus terpakai alih-alih menghapus permanen, dan menolak prodi duplikat (409)', async () => {
    const boss = loginAs('super_admin');
    db.state.handler = (text) => {
      if (text.includes('FROM users') && text.includes('clerk_user_id')) return [boss];
      if (text.includes('AS members') && text.includes('AS prodis')) return [{ members: 3, prodis: 5, programs: 0 }];
      if (text.includes('SET is_active = false')) return [{ id: 'u1' }];
      if (text.includes('FROM study_programs') && text.includes('degree_level =')) return [{ id: 'sp-dup' }];
      return [];
    };

    const delRes = await request('/admin/master-data/universities/u1', {
      method: 'DELETE',
      headers: AUTH_HEADER,
    });
    expect(delRes.status).toBe(200);
    const delBody = (await delRes.json()) as { data: { deactivated: boolean } };
    expect(delBody.data.deactivated).toBe(true);

    const dupProdi = await request(
      '/admin/master-data/study-programs',
      jsonInit('POST', {
        universityId: '22222222-2222-4222-8222-222222222222',
        name: 'Teknik Elektronika',
        degreeLevel: 'D4',
      })
    );
    expect(dupProdi.status).toBe(409);
  });

  it('menjalankan seluruh menu list, filter, CRUD master data, stats, ekspor, dan audit log tanpa fragmen sql bersarang', async () => {
    const boss = loginAs('super_admin');
    const uId = '22222222-2222-4222-8222-222222222222';
    db.state.handler = (text) => {
      if (text.includes('FROM users') && text.includes('clerk_user_id')) return [boss];
      if (text.includes('SELECT id, status, submitted_at')) return [];
      if (text.includes('COUNT(*)::int AS count FROM users')) return [{ count: 1 }];
      if (text.includes('INSERT INTO universities')) return [{ id: uId }];
      if (text.includes('UPDATE universities')) return [{ id: uId }];
      if (text.includes('DELETE FROM universities')) return [{ id: uId }];
      if (text.includes('INSERT INTO study_programs')) return [{ id: 'sp-1' }];
      if (text.includes('UPDATE study_programs')) return [{ id: 'sp-1' }];
      if (text.includes('DELETE FROM study_programs')) return [{ id: 'sp-1' }];
      if (text.includes('INSERT INTO industries')) return [{ id: 'ind-1' }];
      if (text.includes('UPDATE industries')) return [{ id: 'ind-1' }];
      if (text.includes('DELETE FROM industries')) return [{ id: 'ind-1' }];
      if (text.includes('AS members') && text.includes('AS prodis')) return [{ members: 0, prodis: 0, programs: 0 }];
      if (text.includes('AS members') && text.includes('FROM member_profiles')) return [{ members: 0 }];
      if (text.includes('AS members') && text.includes('FROM alumni_details')) return [{ members: 0 }];
      return [];
    };

    const getChecks = [
      `/admin/members?status=active&memberType=active&universityId=${uId}&districtId=35.01.01&cohort=2024&search=uji`,
      '/admin/members',
      '/admin/users?role=super_admin&search=uji',
      '/admin/users',
      '/admin/stats',
      `/admin/exports/members?format=csv&status=active&universityId=${uId}&cohort=2024&search=uji`,
      '/admin/master-data/universities',
      `/admin/master-data/study-programs?universityId=${uId}`,
      '/admin/master-data/study-programs',
      '/admin/master-data/industries',
      '/admin/master-data/regions',
      `/admin/audit-logs?actorId=${uId}&action=MEMBER_UPDATED&entity=member_profiles&dateFrom=2026-01-01&dateTo=2026-12-31`,
      '/admin/audit-logs',
    ];
    for (const path of getChecks) {
      const res = await request(path, { headers: AUTH_HEADER });
      expect(res.status, path).toBe(200);
    }

    // CRUD master data (tambah, ubah, hapus)
    expect((await request('/admin/master-data/universities', jsonInit('POST', { name: 'Kampus Uji', abbreviation: 'KU', city: 'Malang' }))).status).toBe(201);
    expect((await request(`/admin/master-data/universities/${uId}`, jsonInit('PUT', { name: 'Kampus Uji 2', abbreviation: 'KU2', city: 'Malang', isActive: true }))).status).toBe(200);
    expect((await request(`/admin/master-data/universities/${uId}`, { method: 'DELETE', headers: AUTH_HEADER })).status).toBe(200);

    expect((await request('/admin/master-data/study-programs', jsonInit('POST', { universityId: uId, name: 'Informatika', degreeLevel: 'S1' }))).status).toBe(201);
    expect((await request('/admin/master-data/study-programs/sp-1', jsonInit('PUT', { universityId: uId, name: 'Informatika 2', degreeLevel: 'S1', isActive: true }))).status).toBe(200);
    expect((await request('/admin/master-data/study-programs/sp-1', { method: 'DELETE', headers: AUTH_HEADER })).status).toBe(200);

    expect((await request('/admin/master-data/industries', jsonInit('POST', { name: 'Teknologi Uji' }))).status).toBe(201);
    expect((await request('/admin/master-data/industries/ind-1', jsonInit('PUT', { name: 'Teknologi Uji 2', isActive: true }))).status).toBe(200);
    expect((await request('/admin/master-data/industries/ind-1', { method: 'DELETE', headers: AUTH_HEADER })).status).toBe(200);
  });
});
