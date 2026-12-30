import { describe, expect, it } from 'vitest';
import {
  buildCsv,
  buildXlsx,
  resolveExportColumns,
  sanitizeSpreadsheetCell,
} from './export-builder';

describe('export-builder: CSV/Formula Injection protection', () => {
  it('menetralkan awalan formula berbahaya (=, +, -, @, tab, CR, dan spasi di depan)', () => {
    expect(sanitizeSpreadsheetCell('=CMD|\' /C calc\'!A0')).toBe("'=CMD|' /C calc'!A0");
    expect(sanitizeSpreadsheetCell('+6281234567890')).toBe("'+6281234567890");
    expect(sanitizeSpreadsheetCell('-2+3')).toBe("'-2+3");
    expect(sanitizeSpreadsheetCell('@SUM(A1:A5)')).toBe("'@SUM(A1:A5)");
    expect(sanitizeSpreadsheetCell('\t=1+1')).toBe("'\t=1+1");
    expect(sanitizeSpreadsheetCell('\r=1+1')).toBe("'\r=1+1");
    expect(sanitizeSpreadsheetCell('   =HYPERLINK("http://evil")')).toBe(
      '\'   =HYPERLINK("http://evil")'
    );
  });

  it('tidak mengubah teks normal dan angka positif biasa', () => {
    expect(sanitizeSpreadsheetCell('Bagas Pratama')).toBe('Bagas Pratama');
    expect(sanitizeSpreadsheetCell(2024)).toBe('2024');
    expect(sanitizeSpreadsheetCell(null)).toBe('');
    expect(sanitizeSpreadsheetCell(undefined)).toBe('');
  });

  it('menghasilkan CSV UTF-8 BOM valid dengan escaping kutip/koma dan anti-injection', () => {
    const bytes = buildCsv(
      ['Nama', 'Catatan', 'WhatsApp'],
      [['Budi, S.Kom', '=1+1', '+628123456789']]
    );
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
    expect(text.startsWith('\uFEFF')).toBe(true);
    expect(text).toContain('"Budi, S.Kom",\'=1+1,\'+628123456789');
  });

  it('menghasilkan berkas XLSX (ZIP OOXML) valid dengan XML ter-escape dan anti-injection', () => {
    const bytes = buildXlsx(
      'Anggota',
      ['Nama', 'Rumus'],
      [['Dian & <Test>', '=SUM(A1:A2)']]
    );
    // ZIP Local File Header signature: PK\x03\x04
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);

    // Karena memakai metode STORE, teks XML di dalam ZIP dapat diverifikasi langsung.
    const raw = new TextDecoder().decode(bytes);
    expect(raw).toContain('[Content_Types].xml');
    expect(raw).toContain('xl/worksheets/sheet1.xml');
    expect(raw).toContain('Dian &amp; &lt;Test&gt;');
    expect(raw).toContain('&apos;=SUM(A1:A2)');
  });

  it('menyaring kolom ekspor secara ketat sesuai allowlist PRD', () => {
    const cols = resolveExportColumns('fullName,clerkUserId,ipHash,username');
    expect(cols.map((c) => c.key)).toEqual(['fullName', 'username']);
  });
});
