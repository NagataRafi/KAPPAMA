/**
 * Parser CSV & XLSX tanpa dependensi eksternal untuk impor anggota KAPPAMA.
 * Kompatibel dengan runtime Cloudflare Workers / Pages Functions dan Node 20+.
 * Menjaga Nomor WhatsApp sebagai teks (angka 0 di depan tidak hilang) dan
 * melindungi terhadap ZIP bomb serta formula injection.
 */

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_IMPORT_ROWS = 500;
const MAX_ZIP_ENTRIES = 100;
const MAX_ZIP_ENTRY_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_ZIP_TOTAL_BYTES = 20 * 1024 * 1024; // 20 MB

export const IMPORT_TEMPLATE_HEADERS = [
  'Email',
  'Nama Lengkap',
  'Username',
  'Nomor WhatsApp',
  'Instagram',
  'LinkedIn',
  'Status Keanggotaan',
  'Tahun Angkatan',
  'Perguruan Tinggi',
  'Jenjang',
  'Program Studi',
  'Kecamatan Asal',
  'Desa/Kelurahan',
  'Alamat Detail',
  'Tahun Lulus',
  'Status Saat Ini',
  'Pekerjaan',
  'Instansi',
  'Bidang Industri',
  'Kota Kerja',
  'Sembunyikan Kontak',
  'Persetujuan Data',
] as const;

export type ImportFieldKey =
  | 'email'
  | 'fullName'
  | 'username'
  | 'whatsapp'
  | 'instagram'
  | 'linkedin'
  | 'memberType'
  | 'cohortYear'
  | 'university'
  | 'degreeLevel'
  | 'studyProgram'
  | 'district'
  | 'village'
  | 'addressDetail'
  | 'graduationYear'
  | 'currentStatus'
  | 'jobTitle'
  | 'organization'
  | 'industry'
  | 'workCity'
  | 'hideContact'
  | 'consent';

export type AlumniStatusCode = 'working' | 'entrepreneur' | 'studying' | 'job_seeking' | 'other';

export const ALUMNI_STATUS_LABELS: Record<AlumniStatusCode, string> = {
  working: 'Bekerja',
  entrepreneur: 'Wirausaha',
  studying: 'Studi Lanjut',
  job_seeking: 'Mencari Kerja',
  other: 'Lainnya',
};

export const REQUIRED_IMPORT_FIELDS: readonly ImportFieldKey[] = [
  'email',
  'fullName',
  'username',
  'whatsapp',
  'memberType',
  'cohortYear',
  'university',
  'studyProgram',
  'district',
  'village',
  'addressDetail',
  'consent',
] as const;

function normalizeHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const HEADER_ALIASES: Record<string, ImportFieldKey | 'ignore'> = {
  timestamp: 'ignore',
  'cap waktu': 'ignore',
  'tanda waktu': 'ignore',
  email: 'email',
  'alamat email': 'email',
  'email address': 'email',
  'nama lengkap': 'fullName',
  nama: 'fullName',
  username: 'username',
  'nama pengguna': 'username',
  'nomor whatsapp': 'whatsapp',
  'no whatsapp': 'whatsapp',
  'no wa': 'whatsapp',
  'nomor wa': 'whatsapp',
  whatsapp: 'whatsapp',
  instagram: 'instagram',
  'akun instagram': 'instagram',
  'username instagram': 'instagram',
  linkedin: 'linkedin',
  'url linkedin': 'linkedin',
  'profil linkedin': 'linkedin',
  'akun linkedin': 'linkedin',
  'status keanggotaan': 'memberType',
  'tipe anggota': 'memberType',
  'tipe keanggotaan': 'memberType',
  'status anggota': 'memberType',
  'tahun angkatan': 'cohortYear',
  angkatan: 'cohortYear',
  'perguruan tinggi': 'university',
  universitas: 'university',
  kampus: 'university',
  'asal kampus': 'university',
  jenjang: 'degreeLevel',
  'jenjang pendidikan': 'degreeLevel',
  'program studi': 'studyProgram',
  prodi: 'studyProgram',
  jurusan: 'studyProgram',
  'kecamatan asal': 'district',
  kecamatan: 'district',
  'desa kelurahan': 'village',
  'desa kelurahan asal': 'village',
  desa: 'village',
  kelurahan: 'village',
  'alamat detail': 'addressDetail',
  'detail alamat': 'addressDetail',
  'alamat lengkap': 'addressDetail',
  'tahun lulus': 'graduationYear',
  'status saat ini': 'currentStatus',
  'status alumni': 'currentStatus',
  'status pekerjaan': 'currentStatus',
  pekerjaan: 'jobTitle',
  jabatan: 'jobTitle',
  'jabatan posisi': 'jobTitle',
  instansi: 'organization',
  perusahaan: 'organization',
  'instansi perusahaan': 'organization',
  'bidang industri': 'industry',
  industri: 'industry',
  'kota kerja': 'workCity',
  'kota domisili kerja': 'workCity',
  'sembunyikan kontak': 'hideContact',
  'privasi kontak': 'hideContact',
  'persetujuan data': 'consent',
  'persetujuan uu pdp': 'consent',
  persetujuan: 'consent',
};

export function resolveImportHeader(rawHeader: string): ImportFieldKey | 'ignore' | null {
  const norm = normalizeHeader(rawHeader);
  return HEADER_ALIASES[norm] ?? null;
}

export function hasFormulaInjection(value: string): boolean {
  if (!value) return false;
  return /^[\t\r]/.test(value) || /^\s*[=+\-@]/.test(value);
}

/**
 * Membersihkan nomor WhatsApp sebagai teks dan menjaga angka 0 di depan.
 * Bila Excel sempat mengubah "0812..." menjadi angka "812...", angka 0 dipulihkan dengan peringatan.
 */
export function normalizeImportedWhatsapp(raw: string): {
  display: string;
  normalized: string;
  restoredZero: boolean;
} {
  let cleaned = raw.trim().replace(/^'+/, '').replace(/[\s\-().]/g, '');
  let restoredZero = false;

  if (/^8[1-9][0-9]{6,11}$/.test(cleaned)) {
    cleaned = `0${cleaned}`;
    restoredZero = true;
  }

  let normalized = cleaned;
  if (cleaned.startsWith('0')) {
    normalized = `+62${cleaned.slice(1)}`;
  } else if (cleaned.startsWith('62')) {
    normalized = `+${cleaned}`;
  }

  const display = cleaned.startsWith('+62') ? `0${cleaned.slice(3)}` : cleaned;
  return { display, normalized, restoredZero };
}

export function parseTruthyFlag(raw: string): boolean | null {
  const norm = raw.trim().toLowerCase();
  if (!norm) return null;
  if (['ya', 'y', 'yes', 'true', '1', 'setuju', 'iya', 'sembunyikan'].includes(norm)) return true;
  if (['tidak', 't', 'n', 'no', 'false', '0', 'batal', 'tdk', 'tidak setuju', 'tampilkan'].includes(norm)) {
    return false;
  }
  return null;
}

export function parseMemberType(raw: string): 'active' | 'alumni' | null {
  const norm = raw.trim().toLowerCase();
  if (['active', 'aktif', 'anggota aktif', 'mahasiswa', 'mahasiswa aktif', 'pelajar'].includes(norm)) {
    return 'active';
  }
  if (['alumni', 'lulus', 'lulusan'].includes(norm)) return 'alumni';
  return null;
}

export function parseAlumniStatus(raw: string): AlumniStatusCode | null {
  const norm = raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!norm) return null;
  if (['working', 'bekerja', 'bekerja karyawan profesional', 'karyawan', 'profesional'].includes(norm)) {
    return 'working';
  }
  if (['entrepreneur', 'wirausaha', 'wirausaha bisnis mandiri', 'pengusaha', 'bisnis'].includes(norm)) {
    return 'entrepreneur';
  }
  if (['studying', 'studi lanjut', 'studi lanjut s2 s3 spesialis', 'kuliah', 'kuliah lanjut'].includes(norm)) {
    return 'studying';
  }
  if (['job seeking', 'mencari kerja', 'fresh graduate'].includes(norm)) {
    return 'job_seeking';
  }
  if (['other', 'lainnya', 'lain lain'].includes(norm)) {
    return 'other';
  }
  return null;
}

// ---------------------------------------------------------------------------
// Parser CSV (RFC 4180, deteksi otomatis koma vs titik koma, sel tetap string)
// ---------------------------------------------------------------------------
function detectCsvDelimiter(text: string): ',' | ';' {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  let inQuotes = false;
  let commas = 0;
  let semis = 0;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch === ',') commas++;
    else if (!inQuotes && ch === ';') semis++;
  }
  return semis > commas ? ';' : ',';
}

export function parseCsvText(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  if (!text.trim()) return [];
  const delimiter = detectCsvDelimiter(text);

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      if (text[i + 1] === '\n') i++;
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  return rows;
}

// ---------------------------------------------------------------------------
// Parser XLSX minimal (ZIP STORE/DEFLATE via DecompressionStream)
// ---------------------------------------------------------------------------
function decodeXmlEntities(value: string): string {
  return value.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (_m, ent: string) => {
    if (ent === 'amp') return '&';
    if (ent === 'lt') return '<';
    if (ent === 'gt') return '>';
    if (ent === 'quot') return '"';
    if (ent === 'apos') return "'";
    if (ent.startsWith('#x')) {
      const code = parseInt(ent.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    }
    if (ent.startsWith('#')) {
      const code = parseInt(ent.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    }
    return '';
  });
}

function colLettersToIndex(ref: string): number {
  const letters = /^[A-Z]+/i.exec(ref)?.[0]?.toUpperCase() ?? '';
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

async function inflateRawBounded(compressed: Uint8Array, limitBytes: number): Promise<Uint8Array> {
  const stream = new Blob([new Uint8Array(compressed)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limitBytes) {
      await reader.cancel();
      throw new Error('Isi berkas XLSX melebihi batas keamanan.');
    }
    chunks.push(value);
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function unzipXlsxEntries(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 22) {
    throw new Error('Berkas XLSX tidak valid atau rusak.');
  }

  // Cari End of Central Directory (maks 64 KB komentar di akhir)
  let eocdOffset = -1;
  const searchStart = Math.max(0, bytes.byteLength - 65557);
  for (let i = bytes.byteLength - 22; i >= searchStart; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Berkas XLSX tidak valid (struktur ZIP tidak ditemukan).');
  }

  const entryCount = view.getUint16(eocdOffset + 10, true);
  if (entryCount > MAX_ZIP_ENTRIES) {
    throw new Error('Berkas XLSX memiliki terlalu banyak bagian internal.');
  }

  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder();
  const entries = new Map<string, Uint8Array>();
  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < entryCount; i++) {
    if (cursor + 46 > bytes.byteLength || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error('Struktur berkas XLSX rusak.');
    }
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor += 46 + nameLen + extraLen + commentLen;

    const isNeeded =
      name === 'xl/sharedStrings.xml' ||
      name === 'xl/workbook.xml' ||
      name === 'xl/_rels/workbook.xml.rels' ||
      name.startsWith('xl/worksheets/sheet');
    if (!isNeeded) continue;

    if (uncompressedSize > MAX_ZIP_ENTRY_BYTES) {
      throw new Error('Ukuran lembar XLSX melebihi batas keamanan.');
    }

    if (localOffset + 30 > bytes.byteLength || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error('Struktur entri XLSX tidak valid.');
    }
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.byteLength) {
      throw new Error('Data berkas XLSX terpotong atau rusak.');
    }

    const rawSlice = bytes.subarray(dataStart, dataEnd);
    let data: Uint8Array;
    if (method === 0) {
      data = rawSlice;
    } else if (method === 8) {
      data = await inflateRawBounded(rawSlice, MAX_ZIP_ENTRY_BYTES);
    } else {
      throw new Error('Metode kompresi XLSX tidak didukung. Simpan ulang sebagai .xlsx standar atau .csv.');
    }

    totalUncompressed += data.byteLength;
    if (totalUncompressed > MAX_ZIP_TOTAL_BYTES) {
      throw new Error('Total isi berkas XLSX melebihi batas keamanan.');
    }
    entries.set(name, data);
  }

  return entries;
}

function extractTextTags(xml: string): string {
  const parts: string[] = [];
  const regex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    parts.push(decodeXmlEntities(match[1]));
  }
  return parts.join('');
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siRegex = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
  let match: RegExpExecArray | null;
  while ((match = siRegex.exec(xml)) !== null) {
    strings.push(extractTextTags(match[1]));
  }
  return strings;
}

function resolveFirstWorksheetPath(entries: Map<string, Uint8Array>, decoder: TextDecoder): string {
  const wbBytes = entries.get('xl/workbook.xml');
  const relsBytes = entries.get('xl/_rels/workbook.xml.rels');
  if (wbBytes && relsBytes) {
    const wbXml = decoder.decode(wbBytes);
    const relsXml = decoder.decode(relsBytes);
    const firstSheetMatch = /<sheet\b[^>]*r:id="([^"]+)"/i.exec(wbXml);
    if (firstSheetMatch) {
      const rId = firstSheetMatch[1];
      const relRegex = /<Relationship\b[^>]*>/gi;
      let relMatch: RegExpExecArray | null;
      while ((relMatch = relRegex.exec(relsXml)) !== null) {
        const tag = relMatch[0];
        if (!new RegExp(`\\bId="${rId}"`).test(tag)) continue;
        const targetMatch = /\bTarget="([^"]+)"/i.exec(tag);
        if (targetMatch) {
          const target = targetMatch[1].replace(/^\/+/, '');
          const normalized = target.startsWith('xl/') ? target : `xl/${target}`;
          if (entries.has(normalized)) return normalized;
        }
      }
    }
  }
  if (entries.has('xl/worksheets/sheet1.xml')) return 'xl/worksheets/sheet1.xml';
  const fallback = [...entries.keys()].find((k) => k.startsWith('xl/worksheets/sheet'));
  if (!fallback) throw new Error('Lembar kerja tidak ditemukan di dalam berkas XLSX.');
  return fallback;
}

function parseWorksheetXml(xml: string, sharedStrings: string[]): string[][] {
  const rows: string[][] = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(xml)) !== null) {
    const rowContent = rowMatch[1];
    const cells: string[] = [];
    const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cellMatch: RegExpExecArray | null;

    while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
      const attrs = cellMatch[1];
      const body = cellMatch[2] ?? '';
      const refMatch = /\br="([^"]+)"/.exec(attrs);
      const colIndex = refMatch ? colLettersToIndex(refMatch[1]) : cells.length;
      const typeMatch = /\bt="([^"]+)"/.exec(attrs);
      const cellType = typeMatch ? typeMatch[1] : '';

      let value = '';
      if (cellType === 'inlineStr') {
        const isMatch = /<is(?:\s[^>]*)?>([\s\S]*?)<\/is>/.exec(body);
        value = isMatch ? extractTextTags(isMatch[1]) : '';
      } else if (cellType === 's') {
        const vMatch = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(body);
        const ssIndex = vMatch ? parseInt(vMatch[1].trim(), 10) : -1;
        value = ssIndex >= 0 && ssIndex < sharedStrings.length ? sharedStrings[ssIndex] : '';
      } else {
        const vMatch = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(body);
        value = vMatch ? decodeXmlEntities(vMatch[1]) : '';
      }

      while (cells.length < colIndex) cells.push('');
      cells[colIndex] = value;
    }

    if (cells.some((c) => c.trim() !== '')) {
      rows.push(cells);
    }
  }

  return rows;
}

export async function parseXlsxBuffer(bytes: Uint8Array): Promise<string[][]> {
  const entries = await unzipXlsxEntries(bytes);
  const decoder = new TextDecoder();
  const ssBytes = entries.get('xl/sharedStrings.xml');
  const sharedStrings = ssBytes ? parseSharedStrings(decoder.decode(ssBytes)) : [];
  const sheetPath = resolveFirstWorksheetPath(entries, decoder);
  const sheetBytes = entries.get(sheetPath);
  if (!sheetBytes) throw new Error('Lembar data pertama tidak dapat dibaca.');
  return parseWorksheetXml(decoder.decode(sheetBytes), sharedStrings);
}
