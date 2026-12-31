import { describe, expect, it } from 'vitest';
import { buildXlsxMultiSheet } from './export-builder';
import {
  IMPORT_TEMPLATE_HEADERS,
  hasFormulaInjection,
  normalizeImportedWhatsapp,
  parseAlumniStatus,
  parseCsvText,
  parseMemberType,
  parseTruthyFlag,
  parseXlsxBuffer,
  resolveImportHeader,
} from './import-parser';

describe('import-parser', () => {
  it('mem-parsing CSV koma, titik koma, BOM, dan mengabaikan Timestamp Google Form', () => {
    const csvComma = '\uFEFFTimestamp,Email,Nomor WhatsApp,Alamat Detail\r\n"2026/12/31 10:00",a@b.id,"081234567890","Jl. Pacitan, RT 01"\r\n';
    const rowsComma = parseCsvText(csvComma);
    expect(rowsComma).toHaveLength(2);
    expect(resolveImportHeader(rowsComma[0][0])).toBe('ignore');
    expect(rowsComma[1][2]).toBe('081234567890');
    expect(rowsComma[1][3]).toBe('Jl. Pacitan, RT 01');

    const csvSemi = 'Cap Waktu;Email;Nomor WhatsApp\n2026;a@b.id;085612345678';
    const rowsSemi = parseCsvText(csvSemi);
    expect(rowsSemi[0][0]).toBe('Cap Waktu');
    expect(resolveImportHeader(rowsSemi[0][0])).toBe('ignore');
    expect(rowsSemi[1][2]).toBe('085612345678');
  });

  it('menjaga angka 0 di depan WhatsApp dan memulihkan jika Excel memotong 0', () => {
    expect(normalizeImportedWhatsapp('0812-3456-7890')).toEqual({
      display: '081234567890',
      normalized: '+6281234567890',
      restoredZero: false,
    });
    expect(normalizeImportedWhatsapp("'081234567890")).toEqual({
      display: '081234567890',
      normalized: '+6281234567890',
      restoredZero: false,
    });
    expect(normalizeImportedWhatsapp('81234567890')).toEqual({
      display: '081234567890',
      normalized: '+6281234567890',
      restoredZero: true,
    });
    expect(normalizeImportedWhatsapp('+6281234567890')).toEqual({
      display: '081234567890',
      normalized: '+6281234567890',
      restoredZero: false,
    });
  });

  it('mendeteksi formula injection dan flag persetujuan/keanggotaan', () => {
    expect(hasFormulaInjection('=HYPERLINK("http://evil")')).toBe(true);
    expect(hasFormulaInjection('+1+1')).toBe(true);
    expect(hasFormulaInjection('-cmd')).toBe(true);
    expect(hasFormulaInjection('@SUM(A1:A2)')).toBe(true);
    expect(hasFormulaInjection('  =1')).toBe(true);
    expect(hasFormulaInjection('Budi Santoso')).toBe(false);

    expect(parseTruthyFlag('Ya')).toBe(true);
    expect(parseTruthyFlag('Setuju')).toBe(true);
    expect(parseTruthyFlag('Tidak')).toBe(false);
    expect(parseTruthyFlag('')).toBeNull();
    expect(parseMemberType('Anggota Aktif')).toBe('active');
    expect(parseMemberType('Alumni')).toBe('alumni');
    expect(parseAlumniStatus('Bekerja')).toBe('working');
    expect(parseAlumniStatus('Wirausaha / Bisnis Mandiri')).toBe('entrepreneur');
    expect(parseAlumniStatus('Studi Lanjut')).toBe('studying');
    expect(parseAlumniStatus('Mencari Kerja')).toBe('job_seeking');
    expect(parseAlumniStatus('Lainnya')).toBe('other');
    expect(parseAlumniStatus('Tidak Dikenal')).toBeNull();
    expect(resolveImportHeader('Tahun Lulus')).toBe('graduationYear');
    expect(resolveImportHeader('Status Saat Ini')).toBe('currentStatus');
    expect(resolveImportHeader('Bidang Industri')).toBe('industry');
    expect(resolveImportHeader('LinkedIn')).toBe('linkedin');
  });

  it('round-trip XLSX multi-lembar membaca lembar pertama dan menjaga teks WhatsApp', async () => {
    const bytes = buildXlsxMultiSheet([
      {
        name: 'Data Anggota',
        headers: [...IMPORT_TEMPLATE_HEADERS],
        rows: [
          [
            'uji@kappama.id',
            'Nama Uji',
            'nama_uji',
            '081234567890',
            'ig_uji',
            'https://www.linkedin.com/in/nama-uji',
            'Alumni',
            '2019',
            'Politeknik Negeri Malang',
            'D4',
            'Teknik Informatika',
            'Pacitan',
            'Pacitan',
            'Jl. Contoh No. 1',
            '2023',
            'Bekerja',
            'Engineer',
            'PT Contoh',
            'Teknologi Informasi',
            'Kota Malang',
            'Tidak',
            'Ya',
          ],
        ],
      },
      { name: 'Contoh Pengisian', headers: [...IMPORT_TEMPLATE_HEADERS], rows: [] },
      { name: 'Referensi Master Data', headers: ['Kategori', 'Nilai', 'Ket'], rows: [] },
    ]);

    const parsed = await parseXlsxBuffer(bytes);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual([...IMPORT_TEMPLATE_HEADERS]);
    expect(parsed[0]).toHaveLength(22);
    expect(parsed[1][3]).toBe('081234567890');
    expect(parsed[1][14]).toBe('2023');
  });
});
