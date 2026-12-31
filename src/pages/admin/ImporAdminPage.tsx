import { useState, useRef } from 'react';
import {
  Download,
  Upload,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
  SkipForward,
  XCircle,
  Info,
  Loader2,
} from 'lucide-react';
import { fetchApi, fetchApiBlob } from '../../services/api';

const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

type ImportRowStatus = 'valid' | 'skip' | 'error' | 'imported' | 'failed';

interface ImportRowResult {
  rowNumber: number;
  status: ImportRowStatus;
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
}

interface GoogleFormQuestion {
  title: string;
  answerType: string;
  required: string;
  choices: string;
}

const GOOGLE_FORM_QUESTIONS: readonly GoogleFormQuestion[] = [
  { title: 'Email', answerType: 'Jawaban singkat (Validasi Email)', required: 'Wajib', choices: '-' },
  { title: 'Nama Lengkap', answerType: 'Jawaban singkat', required: 'Wajib', choices: '2–100 karakter' },
  { title: 'Username', answerType: 'Jawaban singkat', required: 'Wajib', choices: '3–20 karakter (huruf kecil, angka, garis bawah _)' },
  { title: 'Nomor WhatsApp', answerType: 'Jawaban singkat (Teks)', required: 'Wajib', choices: 'Format 08xxx atau +628xxx (matikan format angka di Sheets agar angka 0 tidak hilang)' },
  { title: 'Instagram', answerType: 'Jawaban singkat', required: 'Opsional', choices: 'Username Instagram (maks. 50 karakter)' },
  { title: 'LinkedIn', answerType: 'Jawaban singkat (URL)', required: 'Opsional', choices: 'URL lengkap berawalan https:// atau http://' },
  { title: 'Status Keanggotaan', answerType: 'Pilihan ganda', required: 'Wajib', choices: 'Anggota Aktif | Alumni' },
  { title: 'Tahun Angkatan', answerType: 'Jawaban singkat (Angka)', required: 'Wajib', choices: '4 digit (1990–2035)' },
  { title: 'Perguruan Tinggi', answerType: 'Dropdown', required: 'Wajib', choices: 'Sesuai lembar "Referensi Master Data" pada template .xlsx' },
  { title: 'Jenjang', answerType: 'Dropdown', required: 'Wajib bila prodi punya >1 jenjang', choices: 'Contoh: D3, D4, S1, S2, S3 (lihat lembar referensi)' },
  { title: 'Program Studi', answerType: 'Dropdown / Jawaban singkat', required: 'Wajib', choices: 'Sesuai lembar "Referensi Master Data" pada template .xlsx' },
  { title: 'Kecamatan Asal', answerType: 'Dropdown', required: 'Wajib', choices: '12 kecamatan Pacitan (lihat lembar referensi)' },
  { title: 'Desa/Kelurahan', answerType: 'Dropdown / Jawaban singkat', required: 'Wajib', choices: '172 desa/kelurahan Pacitan sesuai kecamatan (lihat lembar referensi)' },
  { title: 'Alamat Detail', answerType: 'Paragraf', required: 'Wajib', choices: '5–255 karakter (dusun/RT/RW/jalan — rahasia UU PDP)' },
  { title: 'Tahun Lulus', answerType: 'Jawaban singkat (Angka)', required: 'Wajib khusus Alumni', choices: '4 digit (1990–2035, ≥ Tahun Angkatan)' },
  { title: 'Status Saat Ini', answerType: 'Pilihan ganda / Dropdown', required: 'Wajib khusus Alumni', choices: 'Bekerja | Wirausaha | Studi Lanjut | Mencari Kerja | Lainnya' },
  { title: 'Pekerjaan', answerType: 'Jawaban singkat', required: 'Opsional (khusus Alumni)', choices: 'Jabatan/profesi (maks. 150 karakter)' },
  { title: 'Instansi', answerType: 'Jawaban singkat', required: 'Opsional (khusus Alumni)', choices: 'Perusahaan/instansi/kampus lanjut (maks. 150 karakter)' },
  { title: 'Bidang Industri', answerType: 'Dropdown', required: 'Opsional (khusus Alumni)', choices: 'Sesuai daftar Bidang Industri di lembar "Referensi Master Data"' },
  { title: 'Kota Kerja', answerType: 'Jawaban singkat', required: 'Opsional (khusus Alumni)', choices: 'Kota tempat bekerja/usaha/studi (maks. 100 karakter)' },
  { title: 'Sembunyikan Kontak', answerType: 'Pilihan ganda', required: 'Opsional', choices: 'Ya | Tidak (default: Tidak)' },
  { title: 'Persetujuan Data', answerType: 'Kotak centang / Pilihan ganda', required: 'Wajib', choices: 'Ya (baris selain "Ya" otomatis ditolak sesuai UU PDP No. 27/2022)' },
] as const;

interface ImportResponse {
  data: {
    mode: 'preview' | 'commit';
    filename: string;
    totalRows: number;
    ignoredColumns: string[];
    summary: {
      valid: number;
      imported: number;
      skipped: number;
      failed: number;
    };
    rows: ImportRowResult[];
  };
}

const STATUS_BADGES: Record<ImportRowStatus, { label: string; className: string }> = {
  valid: { label: 'Siap', className: 'bg-sky-50 text-sky-700 border-sky-200' },
  imported: { label: 'Berhasil', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  skip: { label: 'Dilewati', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  error: { label: 'Ditolak', className: 'bg-rose-50 text-rose-700 border-rose-200' },
  failed: { label: 'Gagal', className: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export function ImporAdminPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportResponse['data'] | null>(null);
  const [loadingMode, setLoadingMode] = useState<'template' | 'preview' | 'commit' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleDownloadTemplate = async () => {
    setErrorMessage(null);
    setLoadingMode('template');
    try {
      const { blob, filename } = await fetchApiBlob('/admin/imports/template');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename || 'template-impor-anggota-kappama.xlsx';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal mengunduh template.');
    } finally {
      setLoadingMode(null);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMessage(null);
    setResult(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.csv')) {
      setErrorMessage('Format berkas harus .xlsx atau .csv.');
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setErrorMessage('Ukuran berkas maksimal 2 MB.');
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  };

  const runImport = async (mode: 'preview' | 'commit') => {
    if (!selectedFile) {
      setErrorMessage('Pilih berkas .xlsx atau .csv terlebih dahulu.');
      return;
    }
    setErrorMessage(null);
    setLoadingMode(mode);
    try {
      const formData = new FormData();
      formData.append('mode', mode);
      formData.append('file', selectedFile);
      const res = await fetchApi<ImportResponse>('/admin/imports/members', {
        method: 'POST',
        body: formData,
      });
      setResult(res.data);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal memproses berkas impor.');
    } finally {
      setLoadingMode(null);
    }
  };

  const handleReset = () => {
    setSelectedFile(null);
    setResult(null);
    setErrorMessage(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const isBusy = loadingMode !== null;

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-100 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold text-[#0F1E36]">Impor Anggota</h1>
          <p className="text-sm text-slate-600">
            Unggah data anggota dari template Excel (.xlsx) atau CSV hasil Google Form (maks. 2 MB &amp; 500 baris).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleDownloadTemplate()}
          disabled={isBusy}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[#0F1E36] hover:bg-[#1a2e4f] text-white text-sm font-bold shadow-sm transition-colors disabled:opacity-50 shrink-0"
        >
          {loadingMode === 'template' ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="w-4 h-4 text-amber-400" aria-hidden="true" />
          )}
          <span>Unduh Template .xlsx</span>
        </button>
      </div>

      {/* Catatan aturan keamanan & skema */}
      <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 text-xs text-amber-900 space-y-1.5">
        <p className="font-bold flex items-center gap-1.5">
          <Info className="w-4 h-4 shrink-0" aria-hidden="true" /> Ketentuan Impor &amp; Kepatuhan UU PDP
        </p>
        <ul className="list-disc pl-5 space-y-1">
          <li>Baris tanpa persetujuan data (<code>Ya</code>) ditolak. Email atau username yang sudah ada dilewati dan data lama tidak ditimpa.</li>
          <li>Semua data masuk sebagai peran <strong>member</strong> dengan status <strong>menunggu persetujuan</strong>; akun otomatis terhubung saat pemilik email login dengan email terverifikasi.</li>
          <li>Kolom <code>Timestamp</code> dari Google Form diabaikan otomatis. Nomor WhatsApp dibaca sebagai teks agar angka <code>0</code> di depan tidak hilang.</li>
          <li><strong>Khusus Alumni:</strong> kolom <code>Tahun Lulus</code> dan <code>Status Saat Ini</code> wajib diisi dan disimpan ke tabel <code>alumni_details</code>; kolom alumni lainnya bersifat opsional. Anggota Aktif boleh mengosongkan semua kolom alumni.</li>
        </ul>
      </div>

      {/* Form Unggah */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-100 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <label
            htmlFor="import-file"
            className="flex-1 flex items-center gap-3 px-4 py-3.5 rounded-2xl border-2 border-dashed border-slate-200 hover:border-[#D97706] cursor-pointer transition-colors bg-slate-50/60"
          >
            <FileSpreadsheet className="w-6 h-6 text-[#D97706] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <span className="block text-sm font-bold text-[#0F1E36] truncate">
                {selectedFile ? selectedFile.name : 'Pilih berkas .xlsx atau .csv'}
              </span>
              <span className="block text-xs text-slate-500">
                {selectedFile
                  ? `${(selectedFile.size / 1024).toFixed(1)} KB — siap dipratinjau`
                  : 'Maksimal 2 MB dan 500 baris data'}
              </span>
            </div>
            <input
              ref={fileInputRef}
              id="import-file"
              type="file"
              accept=".xlsx,.csv"
              onChange={handleFileChange}
              disabled={isBusy}
              className="sr-only"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void runImport('preview')}
              disabled={!selectedFile || isBusy}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-[#D97706] hover:bg-amber-600 text-white text-sm font-bold shadow-sm transition-colors disabled:opacity-50"
            >
              {loadingMode === 'preview' ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="w-4 h-4" aria-hidden="true" />
              )}
              <span>Pratinjau Data</span>
            </button>
            {(selectedFile || result) && (
              <button
                type="button"
                onClick={handleReset}
                disabled={isBusy}
                className="px-4 py-3 rounded-2xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-sm font-semibold disabled:opacity-50"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {errorMessage && (
          <div role="alert" className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>

      {/* Ringkasan & Pratinjau */}
      {result && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-sm">
              <p className="text-xs font-semibold text-slate-500">Total Baris</p>
              <p className="text-2xl font-extrabold text-[#0F1E36] mt-1">{result.totalRows}</p>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-sm">
              <p className="text-xs font-semibold text-slate-500 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                {result.mode === 'commit' ? 'Berhasil Diimpor' : 'Siap Diimpor'}
              </p>
              <p className="text-2xl font-extrabold text-emerald-700 mt-1">
                {result.mode === 'commit' ? result.summary.imported : result.summary.valid}
              </p>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-sm">
              <p className="text-xs font-semibold text-slate-500 flex items-center gap-1">
                <SkipForward className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                Dilewati (Duplikat)
              </p>
              <p className="text-2xl font-extrabold text-amber-700 mt-1">{result.summary.skipped}</p>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-sm">
              <p className="text-xs font-semibold text-slate-500 flex items-center gap-1">
                <XCircle className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />
                Gagal / Ditolak
              </p>
              <p className="text-2xl font-extrabold text-rose-700 mt-1">{result.summary.failed}</p>
            </div>
          </div>

          {result.ignoredColumns.length > 0 && (
            <p className="text-xs text-slate-600 bg-slate-100 border border-slate-200 rounded-xl px-4 py-2">
              Kolom diabaikan otomatis: <strong>{result.ignoredColumns.join(', ')}</strong>
            </p>
          )}

          {result.mode === 'preview' && result.summary.valid > 0 && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-sm text-emerald-900">
                <strong>{result.summary.valid} baris valid</strong> siap disimpan sebagai status menunggu persetujuan.
              </p>
              <button
                type="button"
                onClick={() => void runImport('commit')}
                disabled={isBusy}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm disabled:opacity-50"
              >
                {loadingMode === 'commit' ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                )}
                <span>Simpan {result.summary.valid} Baris Valid</span>
              </button>
            </div>
          )}

          {result.mode === 'commit' && (
            <div role="status" className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-sm text-emerald-900">
              Impor selesai dicatat di Audit Log: <strong>{result.summary.imported} berhasil</strong>,{' '}
              <strong>{result.summary.skipped} dilewati</strong>, <strong>{result.summary.failed} gagal</strong>.
            </div>
          )}

          <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-100">
                  <tr>
                    <th className="px-4 py-3 font-bold">Baris</th>
                    <th className="px-4 py-3 font-bold">Status</th>
                    <th className="px-4 py-3 font-bold">Email</th>
                    <th className="px-4 py-3 font-bold">Nama &amp; Username</th>
                    <th className="px-4 py-3 font-bold">WhatsApp</th>
                    <th className="px-4 py-3 font-bold">Status / Angkatan</th>
                    <th className="px-4 py-3 font-bold">Kampus / Prodi</th>
                    <th className="px-4 py-3 font-bold">Asal Pacitan</th>
                    <th className="px-4 py-3 font-bold">Catatan / Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.rows.map((row) => {
                    const badge = STATUS_BADGES[row.status];
                    return (
                      <tr key={row.rowNumber} className="align-top hover:bg-slate-50/60">
                        <td className="px-4 py-3 font-mono text-slate-500">#{row.rowNumber}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-block px-2.5 py-0.5 rounded-full border font-bold ${badge.className}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{row.preview.email || '-'}</td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{row.preview.fullName || '-'}</p>
                          <p className="text-slate-500 font-mono">@{row.preview.username || '-'}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap">
                          {row.preview.whatsappDisplay || '-'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="text-slate-700">{row.preview.memberTypeLabel || '-'}</p>
                          <p className="text-slate-500">{row.preview.cohortYear || '-'}</p>
                          {row.preview.alumniSummary && (
                            <p className="text-[11px] text-[#0F1E36]/80 mt-0.5 whitespace-normal max-w-[180px]">
                              {row.preview.alumniSummary}
                            </p>
                          )}
                          {row.preview.linkedin && (
                            <p className="text-[11px] text-sky-700 truncate max-w-[180px]">
                              {row.preview.linkedin}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-slate-700">{row.preview.university || '-'}</p>
                          <p className="text-slate-500">{row.preview.studyProgram || '-'}</p>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{row.preview.region || '-'}</td>
                        <td className="px-4 py-3 max-w-xs space-y-1">
                          {row.errors.map((err, i) => (
                            <p key={`e-${i}`} className="text-rose-700 font-medium">
                              • {err}
                            </p>
                          ))}
                          {row.warnings.map((warn, i) => (
                            <p key={`w-${i}`} className="text-amber-700">
                              ! {warn}
                            </p>
                          ))}
                          {row.errors.length === 0 && row.warnings.length === 0 && (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Panduan Pertanyaan Google Form */}
      <section className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="p-6 sm:p-8 border-b border-slate-100 space-y-1">
          <h2 className="text-lg font-extrabold text-[#0F1E36]">Daftar Pertanyaan Google Form (22 Kolom)</h2>
          <p className="text-xs text-slate-600">
            Gunakan judul pertanyaan persis seperti tabel di bawah agar ekspor CSV/XLSX Google Form langsung terbaca otomatis (kolom <code>Timestamp</code> diabaikan). Daftar kampus, prodi, wilayah, dan bidang industri lengkap tersedia di lembar <strong>Referensi Master Data</strong> pada template <code>.xlsx</code>.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-100">
              <tr>
                <th className="px-4 py-3 font-bold">#</th>
                <th className="px-4 py-3 font-bold">Judul Pertanyaan (Persis)</th>
                <th className="px-4 py-3 font-bold">Tipe Jawaban</th>
                <th className="px-4 py-3 font-bold">Status Wajib</th>
                <th className="px-4 py-3 font-bold">Pilihan / Ketentuan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {GOOGLE_FORM_QUESTIONS.map((q, idx) => (
                <tr key={q.title} className="hover:bg-slate-50/60">
                  <td className="px-4 py-2.5 font-mono text-slate-400">{idx + 1}</td>
                  <td className="px-4 py-2.5 font-semibold text-[#0F1E36] whitespace-nowrap">{q.title}</td>
                  <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">{q.answerType}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        q.required === 'Wajib'
                          ? 'bg-rose-50 text-rose-700'
                          : q.required.includes('khusus Alumni') && q.required.startsWith('Wajib')
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {q.required}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{q.choices}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
