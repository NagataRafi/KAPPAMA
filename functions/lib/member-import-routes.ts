import { Hono, Context } from 'hono';
import { neon } from '@neondatabase/serverless';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { buildXlsxMultiSheet } from '../../shared/utils/export-builder';
import {
  ALUMNI_STATUS_LABELS,
  IMPORT_TEMPLATE_HEADERS,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  REQUIRED_IMPORT_FIELDS,
  hasFormulaInjection,
  normalizeImportedWhatsapp,
  parseAlumniStatus,
  parseCsvText,
  parseMemberType,
  parseTruthyFlag,
  parseXlsxBuffer,
  resolveImportHeader,
  type AlumniStatusCode,
  type ImportFieldKey,
} from '../../shared/utils/import-parser';
import { usernameRegex, whatsappRegex } from '../../shared/schema/member-schema';

type AppEnv = { Bindings: { DATABASE_URL?: string; DATABASE_URL_UNPOOLED?: string } };
type AuthUser = { id: string; clerkUserId: string; email: string; role: 'member' | 'content_admin' | 'super_admin' };
type AdminGate = { user: AuthUser } | { response: Response };

export interface MemberImportDeps {
  contentAdminGate: (c: Context<any>) => Promise<AdminGate>;
  getDatabaseUrl: (env: any) => string | undefined;
  writeAudit: (
    sql: NeonQueryFunction<false, false>,
    actorId: string | null,
    action: string,
    entity: string,
    entityId: string | null,
    metadata?: Record<string, unknown>
  ) => Promise<void>;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const FIELD_LABELS: Record<ImportFieldKey, string> = {
  email: 'Email',
  fullName: 'Nama Lengkap',
  username: 'Username',
  whatsapp: 'Nomor WhatsApp',
  instagram: 'Instagram',
  linkedin: 'LinkedIn',
  memberType: 'Status Keanggotaan',
  cohortYear: 'Tahun Angkatan',
  university: 'Perguruan Tinggi',
  degreeLevel: 'Jenjang',
  studyProgram: 'Program Studi',
  district: 'Kecamatan Asal',
  village: 'Desa/Kelurahan',
  addressDetail: 'Alamat Detail',
  graduationYear: 'Tahun Lulus',
  currentStatus: 'Status Saat Ini',
  jobTitle: 'Pekerjaan',
  organization: 'Instansi',
  industry: 'Bidang Industri',
  workCity: 'Kota Kerja',
  hideContact: 'Sembunyikan Kontak',
  consent: 'Persetujuan Data',
};

interface NormalizedImportRow {
  rowNumber: number;
  status: 'valid' | 'skip' | 'error' | 'imported' | 'failed';
  errors: string[];
  warnings: string[];
  preview: {
    email: string;
    fullName: string;
    username: string;
    whatsappDisplay: string;
    linkedin: string;
    memberTypeLabel: string;
    cohortYear: string;
    university: string;
    studyProgram: string;
    region: string;
    alumniSummary: string;
    hideContact: boolean;
    consent: boolean;
  };
  resolved?: {
    email: string;
    fullName: string;
    username: string;
    whatsappNormalized: string;
    instagram: string | null;
    linkedin: string | null;
    memberType: 'active' | 'alumni';
    cohortYear: number;
    universityId: string;
    studyProgramId: string;
    districtId: string;
    villageId: string;
    addressDetail: string;
    hideContact: boolean;
    alumni?: {
      graduationYear: number;
      currentStatus: AlumniStatusCode;
      jobTitle: string | null;
      organization: string | null;
      industryId: string | null;
      workCity: string | null;
    };
  };
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function normKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function cleanFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'impor-anggota';
}

export function registerMemberImportRoutes(app: Hono<any>, deps: MemberImportDeps): void {
  // 1) Unduh template .xlsx multi-lembar dari master data aktif
  app.get('/admin/imports/template', async (c: Context<AppEnv>) => {
    const gate = await deps.contentAdminGate(c);
    if ('response' in gate) return gate.response;

    const sql = neon(deps.getDatabaseUrl(c.env)!);
    const [universities, studyPrograms, districts, villages, industries] = await Promise.all([
      sql`SELECT id, name, abbreviation FROM universities WHERE is_active = true ORDER BY name ASC`,
      sql`
        SELECT sp.id, sp.university_id, u.name AS university_name, sp.degree_level, sp.name
        FROM study_programs sp
        JOIN universities u ON sp.university_id = u.id
        WHERE sp.is_active = true AND u.is_active = true
        ORDER BY u.name ASC, sp.name ASC, sp.degree_level ASC
      `,
      sql`SELECT id, name FROM districts ORDER BY name ASC`,
      sql`
        SELECT v.id, v.district_id, d.name AS district_name, v.name
        FROM villages v
        JOIN districts d ON v.district_id = d.id
        ORDER BY d.name ASC, v.name ASC
      `,
      sql`SELECT id, name FROM industries WHERE is_active = true ORDER BY CASE WHEN name = 'Lainnya' THEN 2 ELSE 1 END, name ASC`,
    ]);

    const firstUni = (universities[0] as { id?: string; name?: string } | undefined) ?? null;
    const firstProdi = (studyPrograms.find(
      (sp: Record<string, unknown>) => firstUni && sp.university_id === firstUni.id
    ) ?? studyPrograms[0] ?? null) as { degree_level?: string; name?: string } | null;
    const firstDistrict = (districts.find(
      (d: Record<string, unknown>) => String(d.name ?? '').toLowerCase() === 'pacitan'
    ) ?? districts[0] ?? null) as { id?: string; name?: string } | null;
    const firstVillage = (villages.find(
      (v: Record<string, unknown>) => firstDistrict && v.district_id === firstDistrict.id
    ) ?? villages[0] ?? null) as { name?: string } | null;
    const firstIndustry = (industries[0] as { name?: string } | undefined) ?? null;

    const exampleActiveRow = [
      'contoh.aktif@email.id',
      'Contoh Mahasiswa Aktif',
      'contoh_aktif',
      '081234567890',
      'contoh_ig',
      '',
      'Anggota Aktif',
      '2024',
      firstUni?.name ?? 'Politeknik Negeri Malang',
      firstProdi?.degree_level ?? 'D4',
      firstProdi?.name ?? 'Teknik Informatika',
      firstDistrict?.name ?? 'Pacitan',
      firstVillage?.name ?? 'Pacitan',
      'Dusun Contoh RT 01 RW 02',
      '',
      '',
      '',
      '',
      '',
      '',
      'Tidak',
      'Ya',
    ];

    const exampleAlumniRow = [
      'contoh.alumni@email.id',
      'Contoh Alumni KAPPAMA',
      'contoh_alumni',
      '081234567891',
      'contoh_alumni_ig',
      'https://www.linkedin.com/in/contoh-alumni',
      'Alumni',
      '2019',
      firstUni?.name ?? 'Politeknik Negeri Malang',
      firstProdi?.degree_level ?? 'D4',
      firstProdi?.name ?? 'Teknik Informatika',
      firstDistrict?.name ?? 'Pacitan',
      firstVillage?.name ?? 'Pacitan',
      'Dusun Contoh RT 03 RW 04',
      '2023',
      'Bekerja',
      'Software Engineer',
      'PT Contoh Nusantara',
      firstIndustry?.name ?? 'Teknologi Informasi',
      'Kota Malang',
      'Tidak',
      'Ya',
    ];

    const referenceRows: unknown[][] = [
      ['Opsi Status Keanggotaan', 'Anggota Aktif / Alumni', 'Wajib'],
      ['Opsi Status Saat Ini (Alumni)', Object.values(ALUMNI_STATUS_LABELS).join(' / '), 'Wajib khusus Alumni; boleh kosong untuk Anggota Aktif.'],
      ['Tahun Lulus', 'Angka 4 digit (1990–2035)', 'Wajib khusus Alumni; tidak boleh kurang dari Tahun Angkatan.'],
      ['Opsi Sembunyikan Kontak', 'Ya / Tidak', 'Opsional (default: Tidak)'],
      ['Opsi Persetujuan Data', 'Ya', 'Wajib "Ya" sesuai UU PDP No. 27/2022; baris selain Ya akan ditolak.'],
      ['LinkedIn', 'URL lengkap https://...', 'Opsional untuk Anggota Aktif dan Alumni.'],
      ['Catatan Nomor WhatsApp', 'Format teks (contoh: 081234567890)', 'Gunakan tanda petik tunggal di Excel jika angka 0 di depan hilang.'],
      ['---', '---', '---'],
      ['Bidang Industri (Alumni)', 'Opsional', 'Cocokkan persis (tidak peka huruf besar/kecil)'],
    ];

    for (const ind of industries as Array<{ name: string }>) {
      referenceRows.push(['Bidang Industri', ind.name, '']);
    }

    referenceRows.push(['---', '---', '---']);
    referenceRows.push(['Perguruan Tinggi', 'Singkatan', 'Jenjang | Program Studi']);

    for (const uni of universities as Array<{ id: string; name: string; abbreviation: string | null }>) {
      const prodis = (studyPrograms as Array<{ university_id: string; degree_level: string | null; name: string }>)
        .filter((sp) => sp.university_id === uni.id);
      if (prodis.length === 0) {
        referenceRows.push([uni.name, uni.abbreviation ?? '', '']);
      } else {
        for (const sp of prodis) {
          referenceRows.push([uni.name, uni.abbreviation ?? '', `${sp.degree_level ?? ''} | ${sp.name}`.trim()]);
        }
      }
    }

    referenceRows.push(['---', '---', '---']);
    referenceRows.push(['Kecamatan Asal', 'Desa/Kelurahan', '']);
    for (const v of villages as Array<{ district_name: string; name: string }>) {
      referenceRows.push([v.district_name, v.name, '']);
    }

    const bytes = buildXlsxMultiSheet([
      { name: 'Data Anggota', headers: [...IMPORT_TEMPLATE_HEADERS], rows: [] },
      { name: 'Contoh Pengisian', headers: [...IMPORT_TEMPLATE_HEADERS], rows: [exampleActiveRow, exampleAlumniRow] },
      { name: 'Referensi Master Data', headers: ['Kategori / Kampus', 'Singkatan / Nilai', 'Keterangan / Prodi'], rows: referenceRows },
    ]);

    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="template-impor-anggota-kappama.xlsx"',
        'Cache-Control': 'no-store',
      },
    });
  });

  // 2) Unggah .xlsx/.csv: mode=preview (validasi & pratinjau) atau mode=commit (simpan baris valid)
  app.post('/admin/imports/members', async (c: Context<AppEnv>) => {
    const gate = await deps.contentAdminGate(c);
    if ('response' in gate) return gate.response;

    const formData = await c.req.formData().catch(() => null);
    if (!formData) {
      return c.json({ error: { code: 'BAD_REQUEST', message: 'Form unggahan tidak valid.' } }, 400);
    }

    const modeRaw = String(formData.get('mode') ?? 'preview').trim().toLowerCase();
    const mode = modeRaw === 'commit' ? 'commit' : 'preview';
    const fileEntry = formData.get('file');
    if (!(fileEntry instanceof File)) {
      return c.json({ error: { code: 'FILE_REQUIRED', message: 'Pilih berkas .xlsx atau .csv terlebih dahulu.' } }, 422);
    }

    if (fileEntry.size === 0) {
      return c.json({ error: { code: 'EMPTY_FILE', message: 'Berkas yang diunggah kosong.' } }, 422);
    }
    if (fileEntry.size > MAX_IMPORT_BYTES) {
      return c.json(
        { error: { code: 'FILE_TOO_LARGE', message: 'Ukuran berkas maksimal 2 MB.' } },
        413
      );
    }

    const lowerName = fileEntry.name.toLowerCase();
    const isCsv = lowerName.endsWith('.csv');
    const isXlsx = lowerName.endsWith('.xlsx');
    if (!isCsv && !isXlsx) {
      return c.json(
        { error: { code: 'UNSUPPORTED_FILE', message: 'Format berkas harus .xlsx atau .csv.' } },
        422
      );
    }

    let matrix: string[][];
    try {
      if (isCsv) {
        matrix = parseCsvText(await fileEntry.text());
      } else {
        const buf = new Uint8Array(await fileEntry.arrayBuffer());
        matrix = await parseXlsxBuffer(buf);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Berkas tidak dapat dibaca.';
      return c.json({ error: { code: 'PARSE_FAILED', message } }, 422);
    }

    if (matrix.length < 2) {
      return c.json(
        { error: { code: 'NO_DATA_ROWS', message: 'Berkas harus memuat baris judul kolom dan minimal 1 baris data.' } },
        422
      );
    }

    const rawHeaders = matrix[0];
    const dataRows = matrix.slice(1);
    if (dataRows.length > MAX_IMPORT_ROWS) {
      return c.json(
        { error: { code: 'TOO_MANY_ROWS', message: `Jumlah baris maksimal ${MAX_IMPORT_ROWS} per unggahan (ditemukan ${dataRows.length} baris).` } },
        422
      );
    }

    const colMap = new Map<ImportFieldKey, number>();
    const ignoredColumns: string[] = [];
    rawHeaders.forEach((rawHeader, index) => {
      const resolved = resolveImportHeader(rawHeader);
      if (resolved === 'ignore') {
        ignoredColumns.push(rawHeader.trim());
      } else if (resolved && !colMap.has(resolved)) {
        colMap.set(resolved, index);
      }
    });

    const missingHeaders = REQUIRED_IMPORT_FIELDS.filter((field) => !colMap.has(field));
    if (missingHeaders.length > 0) {
      return c.json(
        {
          error: {
            code: 'MISSING_COLUMNS',
            message: `Kolom wajib belum ditemukan: ${missingHeaders.map((f) => FIELD_LABELS[f]).join(', ')}.`,
          },
        },
        422
      );
    }

    const sql = neon(deps.getDatabaseUrl(c.env)!);
    const [universities, studyPrograms, districts, villages, industries, existingUsers, existingUsernames] =
      await Promise.all([
        sql`SELECT id, name, abbreviation FROM universities WHERE is_active = true`,
        sql`SELECT id, university_id, name, degree_level FROM study_programs WHERE is_active = true`,
        sql`SELECT id, name FROM districts`,
        sql`SELECT id, district_id, name FROM villages`,
        sql`SELECT id, name FROM industries WHERE is_active = true`,
        sql`SELECT LOWER(email) AS email FROM users`,
        sql`SELECT LOWER(username) AS username FROM member_profiles`,
      ]);

    const industryByName = new Map<string, string>();
    for (const ind of industries as Array<{ id: string; name: string }>) {
      industryByName.set(normKey(ind.name), ind.id);
    }

    const uniByKey = new Map<string, string>();
    for (const u of universities as Array<{ id: string; name: string; abbreviation: string | null }>) {
      uniByKey.set(normKey(u.name), u.id);
      if (u.abbreviation) uniByKey.set(normKey(u.abbreviation), u.id);
    }

    const prodisByUni = new Map<string, Array<{ id: string; name: string; degreeLevel: string }>>();
    for (const sp of studyPrograms as Array<{ id: string; university_id: string; name: string; degree_level: string | null }>) {
      const list = prodisByUni.get(sp.university_id) ?? [];
      list.push({ id: sp.id, name: sp.name, degreeLevel: sp.degree_level ?? '' });
      prodisByUni.set(sp.university_id, list);
    }

    const districtByName = new Map<string, string>();
    for (const d of districts as Array<{ id: string; name: string }>) {
      districtByName.set(normKey(d.name), d.id);
    }

    const villageByDistrictAndName = new Map<string, string>();
    for (const v of villages as Array<{ id: string; district_id: string; name: string }>) {
      villageByDistrictAndName.set(`${v.district_id}::${normKey(v.name)}`, v.id);
    }

    const knownEmails = new Set((existingUsers as Array<{ email: string }>).map((r) => r.email));
    const knownUsernames = new Set((existingUsernames as Array<{ username: string }>).map((r) => r.username));
    const seenEmails = new Set<string>();
    const seenUsernames = new Set<string>();

    const getCell = (cells: string[], key: ImportFieldKey): string => {
      const idx = colMap.get(key);
      if (idx === undefined) return '';
      return String(cells[idx] ?? '').trim();
    };

    const evaluatedRows: NormalizedImportRow[] = [];

    dataRows.forEach((cells, idx) => {
      const rowNumber = idx + 2;
      const errors: string[] = [];
      const warnings: string[] = [];

      const rawEmail = getCell(cells, 'email');
      const rawFullName = getCell(cells, 'fullName');
      const rawUsername = getCell(cells, 'username');
      const rawWhatsapp = getCell(cells, 'whatsapp');
      const rawInstagram = getCell(cells, 'instagram');
      const rawLinkedin = getCell(cells, 'linkedin');
      const rawMemberType = getCell(cells, 'memberType');
      const rawCohortYear = getCell(cells, 'cohortYear');
      const rawUniversity = getCell(cells, 'university');
      const rawDegree = getCell(cells, 'degreeLevel');
      const rawStudyProgram = getCell(cells, 'studyProgram');
      const rawDistrict = getCell(cells, 'district');
      const rawVillage = getCell(cells, 'village');
      const rawAddressDetail = getCell(cells, 'addressDetail');
      const rawGraduationYear = getCell(cells, 'graduationYear');
      const rawCurrentStatus = getCell(cells, 'currentStatus');
      const rawJobTitle = getCell(cells, 'jobTitle');
      const rawOrganization = getCell(cells, 'organization');
      const rawIndustry = getCell(cells, 'industry');
      const rawWorkCity = getCell(cells, 'workCity');
      const rawHideContact = getCell(cells, 'hideContact');
      const rawConsent = getCell(cells, 'consent');

      // Deteksi formula injection pada teks bebas (Instagram boleh diawali satu '@')
      const textFields: Array<[string, string]> = [
        ['Email', rawEmail],
        ['Nama Lengkap', rawFullName],
        ['Username', rawUsername],
        ['LinkedIn', rawLinkedin],
        ['Perguruan Tinggi', rawUniversity],
        ['Jenjang', rawDegree],
        ['Program Studi', rawStudyProgram],
        ['Kecamatan Asal', rawDistrict],
        ['Desa/Kelurahan', rawVillage],
        ['Alamat Detail', rawAddressDetail],
        ['Tahun Lulus', rawGraduationYear],
        ['Status Saat Ini', rawCurrentStatus],
        ['Pekerjaan', rawJobTitle],
        ['Instansi', rawOrganization],
        ['Bidang Industri', rawIndustry],
        ['Kota Kerja', rawWorkCity],
      ];
      for (const [label, val] of textFields) {
        if (hasFormulaInjection(val)) {
          errors.push(`${label} mengandung karakter formula berbahaya.`);
        }
      }
      const igWithoutAt = rawInstagram.startsWith('@') ? rawInstagram.slice(1).trim() : rawInstagram;
      if (rawInstagram && (hasFormulaInjection(igWithoutAt) || /[\s(]/.test(igWithoutAt))) {
        errors.push('Instagram tidak valid atau mengandung karakter terlarang.');
      }

      const email = rawEmail.toLowerCase();
      const username = rawUsername.toLowerCase();
      const wa = normalizeImportedWhatsapp(rawWhatsapp);
      const consentFlag = parseTruthyFlag(rawConsent);
      const hideContactFlag = parseTruthyFlag(rawHideContact);
      const memberType = parseMemberType(rawMemberType);
      const cohortYear = /^\d{4}$/.test(rawCohortYear) ? parseInt(rawCohortYear, 10) : NaN;

      if (consentFlag !== true) {
        errors.push('Persetujuan data wajib diisi "Ya" (baris ditolak sesuai UU PDP).');
      }

      if (!EMAIL_REGEX.test(email)) {
        errors.push('Format email tidak valid.');
      }
      if (rawFullName.length < 2 || rawFullName.length > 100) {
        errors.push('Nama Lengkap harus 2–100 karakter.');
      }
      if (!usernameRegex.test(username)) {
        errors.push('Username harus 3–20 karakter (huruf kecil, angka, garis bawah).');
      }
      if (!rawWhatsapp || !whatsappRegex.test(wa.normalized)) {
        errors.push('Nomor WhatsApp tidak valid (gunakan format 08xxx atau +628xxx).');
      } else if (wa.restoredZero) {
        warnings.push('Angka 0 di depan WhatsApp dipulihkan otomatis dari format angka Excel.');
      }
      if (igWithoutAt.length > 50) {
        errors.push('Username Instagram maksimal 50 karakter.');
      }
      if (rawLinkedin) {
        if (rawLinkedin.length > 255 || !isValidHttpUrl(rawLinkedin)) {
          errors.push('LinkedIn harus URL valid berawalan https:// atau http:// (maks. 255 karakter).');
        }
      }
      if (!memberType) {
        errors.push('Status Keanggotaan harus "Anggota Aktif" atau "Alumni".');
      }
      if (!Number.isInteger(cohortYear) || cohortYear < 1990 || cohortYear > 2035) {
        errors.push('Tahun Angkatan harus angka 4 digit antara 1990–2035.');
      }
      if (rawAddressDetail.length < 5 || rawAddressDetail.length > 255) {
        errors.push('Alamat Detail harus 5–255 karakter.');
      }
      if (rawHideContact && hideContactFlag === null) {
        errors.push('Sembunyikan Kontak harus "Ya" atau "Tidak".');
      }

      // Validasi kondisional kolom Alumni
      const hasAnyAlumniField = Boolean(
        rawGraduationYear || rawCurrentStatus || rawJobTitle || rawOrganization || rawIndustry || rawWorkCity
      );
      let graduationYearNum: number | null = null;
      let currentStatusCode: AlumniStatusCode | null = null;
      let industryId: string | null = null;

      if (memberType === 'alumni') {
        if (!rawGraduationYear) {
          errors.push('Tahun Lulus wajib diisi untuk Alumni.');
        } else if (!/^\d{4}$/.test(rawGraduationYear)) {
          errors.push('Tahun Lulus harus angka 4 digit antara 1990–2035.');
        } else {
          const parsedGrad = parseInt(rawGraduationYear, 10);
          if (parsedGrad < 1990 || parsedGrad > 2035) {
            errors.push('Tahun Lulus harus antara 1990–2035.');
          } else if (Number.isInteger(cohortYear) && parsedGrad < cohortYear) {
            errors.push('Tahun Lulus tidak boleh lebih kecil dari Tahun Angkatan.');
          } else {
            graduationYearNum = parsedGrad;
          }
        }

        if (!rawCurrentStatus) {
          errors.push('Status Saat Ini wajib diisi untuk Alumni.');
        } else {
          currentStatusCode = parseAlumniStatus(rawCurrentStatus);
          if (!currentStatusCode) {
            errors.push('Status Saat Ini harus salah satu dari: Bekerja, Wirausaha, Studi Lanjut, Mencari Kerja, Lainnya.');
          }
        }

        if (rawJobTitle.length > 150) {
          errors.push('Pekerjaan maksimal 150 karakter.');
        }
        if (rawOrganization.length > 150) {
          errors.push('Instansi maksimal 150 karakter.');
        }
        if (rawWorkCity.length > 100) {
          errors.push('Kota Kerja maksimal 100 karakter.');
        }
        if (rawIndustry) {
          industryId = industryByName.get(normKey(rawIndustry)) ?? null;
          if (!industryId) {
            errors.push('Bidang Industri tidak ditemukan pada master data aktif.');
          }
        }
      } else if (memberType === 'active' && hasAnyAlumniField) {
        warnings.push('Kolom alumni diabaikan untuk Anggota Aktif.');
      }

      const alumniSummary =
        memberType === 'alumni'
          ? [
              graduationYearNum ? `Lulus ${graduationYearNum}` : rawGraduationYear,
              currentStatusCode ? ALUMNI_STATUS_LABELS[currentStatusCode] : rawCurrentStatus,
              rawJobTitle,
              rawOrganization,
              rawIndustry,
              rawWorkCity,
            ]
              .filter(Boolean)
              .join(' • ')
          : '';

      const universityId = uniByKey.get(normKey(rawUniversity)) ?? null;
      if (!universityId) {
        errors.push('Perguruan Tinggi tidak ditemukan pada master data aktif.');
      }

      let studyProgramId: string | null = null;
      if (universityId) {
        const uniProdis = prodisByUni.get(universityId) ?? [];
        const spName = normKey(rawStudyProgram);
        const deg = normKey(rawDegree);
        const exact = uniProdis.filter((sp) => normKey(sp.name) === spName);
        if (deg) {
          const matchWithDegree = exact.find((sp) => normKey(sp.degreeLevel) === deg);
          studyProgramId = matchWithDegree?.id ?? null;
          if (!studyProgramId) {
            errors.push('Kombinasi Jenjang dan Program Studi tidak ditemukan untuk kampus tersebut.');
          }
        } else if (exact.length === 1) {
          studyProgramId = exact[0].id;
        } else if (exact.length > 1) {
          errors.push('Program Studi memiliki beberapa jenjang; isi kolom Jenjang.');
        } else {
          errors.push('Program Studi tidak ditemukan untuk kampus tersebut.');
        }
      }

      const districtId = districtByName.get(normKey(rawDistrict)) ?? null;
      if (!districtId) {
        errors.push('Kecamatan Asal tidak ditemukan di master data Pacitan.');
      }
      const villageId = districtId
        ? villageByDistrictAndName.get(`${districtId}::${normKey(rawVillage)}`) ?? null
        : null;
      if (districtId && !villageId) {
        errors.push('Desa/Kelurahan tidak cocok dengan Kecamatan Asal.');
      }

      // Lewati duplikat email atau username (di DB maupun duplikat dalam file) — jangan menimpa data lama.
      let isDuplicate = false;
      if (email && (knownEmails.has(email) || seenEmails.has(email))) {
        isDuplicate = true;
        warnings.push('Email sudah terdaftar atau ganda di berkas — dilewati.');
      }
      if (username && (knownUsernames.has(username) || seenUsernames.has(username))) {
        isDuplicate = true;
        warnings.push('Username sudah terdaftar atau ganda di berkas — dilewati.');
      }

      let status: NormalizedImportRow['status'];
      if (consentFlag !== true) {
        status = 'error';
      } else if (isDuplicate) {
        status = 'skip';
      } else if (errors.length > 0) {
        status = 'error';
      } else {
        status = 'valid';
        seenEmails.add(email);
        seenUsernames.add(username);
      }

      evaluatedRows.push({
        rowNumber,
        status,
        errors,
        warnings,
        preview: {
          email,
          fullName: rawFullName,
          username,
          whatsappDisplay: wa.display,
          linkedin: rawLinkedin,
          memberTypeLabel: memberType === 'alumni' ? 'Alumni' : memberType === 'active' ? 'Anggota Aktif' : rawMemberType,
          cohortYear: rawCohortYear,
          university: rawUniversity,
          studyProgram: rawDegree ? `${rawDegree} ${rawStudyProgram}` : rawStudyProgram,
          region: [rawVillage, rawDistrict].filter(Boolean).join(', '),
          alumniSummary,
          hideContact: hideContactFlag === true,
          consent: consentFlag === true,
        },
        ...(status === 'valid' &&
          universityId &&
          studyProgramId &&
          districtId &&
          villageId &&
          memberType && {
            resolved: {
              email,
              fullName: rawFullName,
              username,
              whatsappNormalized: wa.normalized,
              instagram: igWithoutAt || null,
              linkedin: rawLinkedin || null,
              memberType,
              cohortYear,
              universityId,
              studyProgramId,
              districtId,
              villageId,
              addressDetail: rawAddressDetail,
              hideContact: hideContactFlag === true,
              ...(memberType === 'alumni' &&
                graduationYearNum !== null &&
                currentStatusCode !== null && {
                  alumni: {
                    graduationYear: graduationYearNum,
                    currentStatus: currentStatusCode,
                    jobTitle: rawJobTitle || null,
                    organization: rawOrganization || null,
                    industryId,
                    workCity: rawWorkCity || null,
                  },
                }),
            },
          }),
      });
    });

    const filename = cleanFileName(fileEntry.name);

    if (mode === 'preview') {
      const valid = evaluatedRows.filter((r) => r.status === 'valid').length;
      const skipped = evaluatedRows.filter((r) => r.status === 'skip').length;
      const failed = evaluatedRows.filter((r) => r.status === 'error').length;
      return c.json({
        data: {
          mode: 'preview',
          filename,
          totalRows: evaluatedRows.length,
          ignoredColumns,
          summary: { valid, imported: 0, skipped, failed },
          rows: evaluatedRows.map(({ resolved: _omit, ...rest }) => rest),
        },
      });
    }

    // Mode commit: simpan hanya baris valid, role selalu 'member', status selalu 'pending'.
    let imported = 0;
    let skipped = 0;
    let failed = 0;

    for (const row of evaluatedRows) {
      if (row.status === 'skip') {
        skipped++;
        continue;
      }
      if (row.status !== 'valid' || !row.resolved) {
        failed++;
        continue;
      }

      const data = row.resolved;
      const placeholderClerkId = `import:${crypto.randomUUID()}`;
      let createdUserId: string | null = null;

      try {
        // Double-check role tetap 'member' dan tidak menimpa user/username yang sudah ada.
        const userRows = await sql`
          INSERT INTO users (clerk_user_id, email, role)
          VALUES (${placeholderClerkId}, ${data.email}, 'member')
          RETURNING id
        `;
        createdUserId = userRows[0]?.id ?? null;
        if (!createdUserId) {
          row.status = 'failed';
          row.errors.push('Gagal membuat akun sementara impor.');
          failed++;
          continue;
        }

        const profileRows = await sql`
          INSERT INTO member_profiles (
            user_id, full_name, username, whatsapp, instagram, linkedin,
            member_type, cohort_year, university_id, university_other,
            study_program_id, study_program_other, district_id, village_id,
            address_detail, hide_contact, status, submitted_at,
            consent_at, consent_version, rejection_reason
          ) VALUES (
            ${createdUserId}, ${data.fullName}, ${data.username}, ${data.whatsappNormalized},
            ${data.instagram}, ${data.linkedin},
            ${data.memberType}, ${data.cohortYear}, ${data.universityId}, NULL,
            ${data.studyProgramId}, NULL, ${data.districtId}, ${data.villageId},
            ${data.addressDetail}, ${data.hideContact}, 'pending', NOW(),
            NOW(), '2026.1', NULL
          )
          RETURNING id
        `;

        if (data.memberType === 'alumni' && data.alumni) {
          const memberId = profileRows[0]?.id;
          if (!memberId) {
            throw new Error('Gagal mendapatkan ID profil untuk menyimpan detail alumni.');
          }
          await sql`
            INSERT INTO alumni_details (
              member_id, graduation_year, current_status, job_title, organization, industry_id, work_city
            ) VALUES (
              ${memberId}, ${data.alumni.graduationYear}, ${data.alumni.currentStatus},
              ${data.alumni.jobTitle}, ${data.alumni.organization}, ${data.alumni.industryId}, ${data.alumni.workCity}
            )
          `;
        }
        row.status = 'imported';
        imported++;
      } catch (err) {
        const pgCode = (err as { code?: string })?.code;
        if (createdUserId) {
          await sql`DELETE FROM users WHERE id = ${createdUserId} AND clerk_user_id = ${placeholderClerkId}`.catch(() => null);
        }
        if (pgCode === '23505') {
          row.status = 'skip';
          row.warnings.push('Email atau username sudah terdaftar — dilewati.');
          skipped++;
        } else {
          row.status = 'failed';
          row.errors.push('Gagal menyimpan baris ini karena gangguan server.');
          failed++;
        }
      }
    }

    // Audit Log hanya menyimpan ringkasan angka (tanpa PII / email / nama / WhatsApp).
    await deps.writeAudit(sql, gate.user.id, 'MEMBERS_IMPORTED', 'member_profiles', null, {
      filename,
      totalRows: evaluatedRows.length,
      imported,
      skipped,
      failed,
    });

    return c.json({
      data: {
        mode: 'commit',
        filename,
        totalRows: evaluatedRows.length,
        ignoredColumns,
        summary: { valid: 0, imported, skipped, failed },
        rows: evaluatedRows.map(({ resolved: _omit, ...rest }) => rest),
      },
    });
  });
}
