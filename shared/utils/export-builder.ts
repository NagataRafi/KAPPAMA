/**
 * Utilitas pembuatan berkas ekspor CSV dan XLSX tanpa dependensi eksternal,
 * kompatibel dengan runtime Cloudflare Workers / Pages Functions, serta
 * dilindungi terhadap CSV / Spreadsheet Formula Injection (OWASP).
 */

export interface ExportColumnDef {
  key: string;
  label: string;
  sensitive?: boolean;
}

/** Daftar kolom yang diizinkan diekspor sesuai PRD Bagian 6 F3 & F6. */
export const MEMBER_EXPORT_COLUMNS: readonly ExportColumnDef[] = [
  { key: 'fullName', label: 'Nama Lengkap' },
  { key: 'username', label: 'Username' },
  { key: 'email', label: 'Email' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'instagram', label: 'Instagram' },
  { key: 'linkedin', label: 'LinkedIn' },
  { key: 'memberType', label: 'Tipe Anggota' },
  { key: 'status', label: 'Status' },
  { key: 'cohortYear', label: 'Angkatan' },
  { key: 'universityName', label: 'Perguruan Tinggi' },
  { key: 'studyProgramName', label: 'Program Studi' },
  { key: 'districtName', label: 'Kecamatan Asal' },
  { key: 'villageName', label: 'Desa/Kelurahan Asal' },
  { key: 'addressDetail', label: 'Alamat Detail', sensitive: true },
  { key: 'graduationYear', label: 'Tahun Lulus' },
  { key: 'currentStatus', label: 'Status Alumni' },
  { key: 'jobTitle', label: 'Jabatan/Posisi' },
  { key: 'organization', label: 'Instansi/Perusahaan' },
  { key: 'industryName', label: 'Bidang Industri' },
  { key: 'workCity', label: 'Kota Kerja' },
  { key: 'submittedAt', label: 'Tanggal Daftar' },
  { key: 'approvedAt', label: 'Tanggal Disetujui' },
] as const;

export const DEFAULT_EXPORT_COLUMN_KEYS = [
  'fullName',
  'username',
  'email',
  'whatsapp',
  'memberType',
  'status',
  'cohortYear',
  'universityName',
  'studyProgramName',
  'districtName',
  'villageName',
  'graduationYear',
  'currentStatus',
  'jobTitle',
  'organization',
  'industryName',
  'workCity',
] as const;

const ALLOWED_KEYS = new Set(MEMBER_EXPORT_COLUMNS.map((col) => col.key));

export function resolveExportColumns(requested?: string | null): ExportColumnDef[] {
  if (!requested || !requested.trim()) {
    const defaults = new Set<string>(DEFAULT_EXPORT_COLUMN_KEYS);
    return MEMBER_EXPORT_COLUMNS.filter((col) => defaults.has(col.key));
  }
  const picked = new Set(
    requested
      .split(',')
      .map((item) => item.trim())
      .filter((item) => ALLOWED_KEYS.has(item))
  );
  if (picked.size === 0) {
    const defaults = new Set<string>(DEFAULT_EXPORT_COLUMN_KEYS);
    return MEMBER_EXPORT_COLUMNS.filter((col) => defaults.has(col.key));
  }
  return MEMBER_EXPORT_COLUMNS.filter((col) => picked.has(col.key));
}

/**
 * Netralisasi CSV / Formula Injection: sel yang diawali '=', '+', '-', '@',
 * tab, atau CR (termasuk spasi di depan karakter formula) diberi awalan petik
 * tunggal (') agar Excel/LibreOffice/Google Sheets tidak mengeksekusi rumus.
 */
export function sanitizeSpreadsheetCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const cleaned = String(value).replace(/\u0000/g, '');
  if (!cleaned) return '';
  if (/^[\t\r]/.test(cleaned) || /^\s*[=+\-@]/.test(cleaned)) {
    return `'${cleaned}`;
  }
  return cleaned;
}

function escapeCsvCell(value: unknown): string {
  const safe = sanitizeSpreadsheetCell(value);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsv(headers: string[], rows: unknown[][]): Uint8Array {
  const lines = [
    headers.map((h) => escapeCsvCell(h)).join(','),
    ...rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(',')),
  ];
  // UTF-8 BOM agar Excel langsung mengenali karakter UTF-8.
  return new TextEncoder().encode(`\uFEFF${lines.join('\r\n')}\r\n`);
}

// ---------------------------------------------------------------------------
// Generator XLSX minimal (OOXML ZIP STORE + inlineStr, bebas dependensi)
// ---------------------------------------------------------------------------
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function escapeXml(value: string): string {
  return value
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function excelColumnName(indexZeroBased: number): string {
  let n = indexZeroBased + 1;
  let name = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function buildZipStore(entries: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const size = entry.data.length;

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Compression: STORE
    lv.setUint16(10, 0, true); // Mod time
    lv.setUint16(12, 0x5421, true); // Mod date (2022-01-01)
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    localParts.push(local, entry.data);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // STORE
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length + size;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // End of central directory
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const output = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    output.set(part, cursor);
    cursor += part.length;
  }
  return output;
}

export interface XlsxSheetInput {
  name: string;
  headers: string[];
  rows: unknown[][];
}

function buildWorksheetXml(headers: string[], rows: unknown[][]): string {
  const allRows = [headers, ...rows];
  const sheetRowsXml = allRows
    .map((row, rowIndex) => {
      const rNum = rowIndex + 1;
      const cellsXml = row
        .map((cell, colIndex) => {
          const ref = `${excelColumnName(colIndex)}${rNum}`;
          const safe = escapeXml(sanitizeSpreadsheetCell(cell));
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${safe}</t></is></c>`;
        })
        .join('');
      return `<row r="${rNum}">${cellsXml}</row>`;
    })
    .join('');

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetData>${sheetRowsXml}</sheetData>` +
    '</worksheet>'
  );
}

/** Membuat berkas XLSX multi-lembar tanpa dependensi eksternal (sel selalu inlineStr + sanitasi formula). */
export function buildXlsxMultiSheet(sheets: XlsxSheetInput[]): Uint8Array {
  if (sheets.length === 0) {
    throw new Error('Minimal satu lembar diperlukan untuk membuat berkas XLSX.');
  }
  const usedNames = new Set<string>();
  const normalized = sheets.map((sheet, index) => {
    let base = sheet.name.replace(/[\\/*?:[\]]/g, '').trim().slice(0, 31) || `Sheet${index + 1}`;
    if (usedNames.has(base.toLowerCase())) {
      const suffix = `_${index + 1}`;
      base = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    }
    usedNames.add(base.toLowerCase());
    return { ...sheet, safeName: escapeXml(base) };
  });

  const encoder = new TextEncoder();
  const overrides = normalized
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join('');
  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    overrides +
    '</Types>';

  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const sheetTags = normalized
    .map((s, i) => `<sheet name="${s.safeName}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('');
  const workbook =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets>${sheetTags}</sheets>` +
    '</workbook>';

  const relTags = normalized
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join('');
  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    relTags +
    '</Relationships>';

  const entries: Array<{ name: string; data: Uint8Array }> = [
    { name: '[Content_Types].xml', data: encoder.encode(contentTypes) },
    { name: '_rels/.rels', data: encoder.encode(rootRels) },
    { name: 'xl/workbook.xml', data: encoder.encode(workbook) },
    { name: 'xl/_rels/workbook.xml.rels', data: encoder.encode(workbookRels) },
  ];

  normalized.forEach((s, i) => {
    entries.push({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: encoder.encode(buildWorksheetXml(s.headers, s.rows)),
    });
  });

  return buildZipStore(entries);
}

export function buildXlsx(sheetName: string, headers: string[], rows: unknown[][]): Uint8Array {
  return buildXlsxMultiSheet([{ name: sheetName, headers, rows }]);
}
