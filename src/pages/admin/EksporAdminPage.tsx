import { useEffect, useState } from 'react';
import { Download, ShieldAlert } from 'lucide-react';
import { useAppAuth } from '../../components/auth/AuthContext';
import { getDistricts, getUniversities } from '../../services/api';
import { downloadMembersExport } from '../../services/admin-api';
import {
  DEFAULT_EXPORT_COLUMN_KEYS,
  MEMBER_EXPORT_COLUMNS,
} from '../../../shared/utils/export-builder';
import { ConfirmDialog, FormMessage } from '../../components/admin/AdminForm';

export function EksporAdminPage() {
  const { token } = useAppAuth();
  const [format, setFormat] = useState<'csv' | 'xlsx'>('csv');
  const [selectedCols, setSelectedCols] = useState<string[]>([...DEFAULT_EXPORT_COLUMN_KEYS]);

  // Filters
  const [status, setStatus] = useState('active');
  const [memberType, setMemberType] = useState('all');
  const [universityId, setUniversityId] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [cohort, setCohort] = useState('');
  const [search, setSearch] = useState('');

  const [universities, setUniversities] = useState<Array<{ id: string; name: string; abbreviation: string }>>([]);
  const [districts, setDistricts] = useState<Array<{ id: string; name: string }>>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    Promise.all([getUniversities(), getDistricts()])
      .then(([u, d]) => {
        setUniversities(u);
        setDistricts(d);
      })
      .catch(() => {});
  }, []);

  const toggleColumn = (key: string) => {
    setSelectedCols((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const runExport = async () => {
    if (selectedCols.length === 0) return;
    setBusy(true);
    setMessage(null);
    try {
      const { blob, filename } = await downloadMembersExport(
        {
          format,
          columns: selectedCols,
          status,
          memberType,
          universityId: universityId || undefined,
          districtId: districtId || undefined,
          cohort: cohort || undefined,
          search: search.trim() || undefined,
        },
        token
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setConfirmOpen(false);
      setMessage({
        text: `Berkas ${filename} berhasil diunduh dan aktivitas ekspor tercatat pada audit log.`,
        type: 'success',
      });
    } catch (err) {
      setConfirmOpen(false);
      setMessage({
        text: err instanceof Error ? err.message : 'Gagal mengekspor data anggota.',
        type: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const includesSensitive = selectedCols.includes('addressDetail');

  return (
    <div className="space-y-5 max-w-4xl">
      <header className="space-y-1">
        <h1 className="text-xl font-extrabold text-[#0F1E36]">Ekspor Data Anggota & Alumni</h1>
        <p className="text-xs text-slate-600">
          Khusus Super Admin. Berkas ekspor otomatis dinetralkan dari CSV/Formula Injection dan setiap pengunduhan dicatat pada audit log.
        </p>
      </header>

      <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
        <p>
          <strong>Peringatan Privasi (UU PDP No. 27/2022):</strong> Berkas hasil ekspor memuat data pribadi anggota.
          Simpan secara aman, jangan bagikan di ruang publik, dan hapus salinan lokal bila tidak lagi digunakan.
        </p>
      </div>

      <FormMessage message={message} />

      {/* Filter Data */}
      <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#0F1E36]">1. Filter Data yang Diekspor</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label htmlFor="exp-status" className="block text-[11px] font-bold text-slate-600 mb-1">Status</label>
            <select
              id="exp-status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
            >
              <option value="all">Semua Status</option>
              <option value="active">Aktif</option>
              <option value="pending">Pending</option>
              <option value="rejected">Ditolak</option>
              <option value="suspended">Ditangguhkan</option>
            </select>
          </div>
          <div>
            <label htmlFor="exp-type" className="block text-[11px] font-bold text-slate-600 mb-1">Tipe</label>
            <select
              id="exp-type"
              value={memberType}
              onChange={(e) => setMemberType(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
            >
              <option value="all">Semua Tipe</option>
              <option value="active">Mahasiswa Aktif</option>
              <option value="alumni">Alumni</option>
            </select>
          </div>
          <div>
            <label htmlFor="exp-univ" className="block text-[11px] font-bold text-slate-600 mb-1">Kampus</label>
            <select
              id="exp-univ"
              value={universityId}
              onChange={(e) => setUniversityId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
            >
              <option value="">Semua Kampus</option>
              {universities.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.abbreviation && u.abbreviation !== u.name ? `${u.name} (${u.abbreviation})` : u.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="exp-dist" className="block text-[11px] font-bold text-slate-600 mb-1">Kecamatan Pacitan</label>
            <select
              id="exp-dist"
              value={districtId}
              onChange={(e) => setDistrictId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
            >
              <option value="">Semua Kecamatan</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  Kec. {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="exp-cohort" className="block text-[11px] font-bold text-slate-600 mb-1">Angkatan</label>
            <input
              id="exp-cohort"
              type="number"
              min={1990}
              max={2035}
              placeholder="Contoh: 2024"
              value={cohort}
              onChange={(e) => setCohort(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
          </div>
          <div>
            <label htmlFor="exp-search" className="block text-[11px] font-bold text-slate-600 mb-1">Pencarian Nama</label>
            <input
              id="exp-search"
              type="text"
              placeholder="Opsional..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs"
            />
          </div>
        </div>
      </section>

      {/* Pilih Kolom */}
      <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#0F1E36]">
            2. Pilih Kolom ({selectedCols.length}/{MEMBER_EXPORT_COLUMNS.length})
          </h2>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setSelectedCols([...DEFAULT_EXPORT_COLUMN_KEYS])}
              className="px-2.5 py-1 rounded-lg border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50"
            >
              Standar (Tanpa Alamat Detail)
            </button>
            <button
              type="button"
              onClick={() => setSelectedCols(MEMBER_EXPORT_COLUMNS.map((c) => c.key))}
              className="px-2.5 py-1 rounded-lg border border-slate-200 font-semibold text-slate-700 hover:bg-slate-50"
            >
              Pilih Semua
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
          {MEMBER_EXPORT_COLUMNS.map((col) => (
            <label
              key={col.key}
              className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer ${
                selectedCols.includes(col.key)
                  ? 'border-[#D97706] bg-amber-50/50 font-semibold text-[#0F1E36]'
                  : 'border-slate-200 text-slate-600'
              }`}
            >
              <input
                type="checkbox"
                checked={selectedCols.includes(col.key)}
                onChange={() => toggleColumn(col.key)}
                className="w-4 h-4 rounded border-slate-300 text-[#D97706]"
              />
              <span>
                {col.label}
                {col.sensitive && (
                  <span className="ml-1 text-[10px] font-extrabold text-rose-600">(Sensitif)</span>
                )}
              </span>
            </label>
          ))}
        </div>
      </section>

      {/* Format & Unduh */}
      <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#0F1E36]">3. Format Berkas</h2>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setFormat('csv')}
            className={`px-4 py-2.5 rounded-xl border-2 text-xs font-bold ${
              format === 'csv'
                ? 'border-[#D97706] bg-amber-50 text-[#0F1E36]'
                : 'border-slate-200 text-slate-600'
            }`}
          >
            CSV (.csv) — Ringan & Universal
          </button>
          <button
            type="button"
            onClick={() => setFormat('xlsx')}
            className={`px-4 py-2.5 rounded-xl border-2 text-xs font-bold ${
              format === 'xlsx'
                ? 'border-[#D97706] bg-amber-50 text-[#0F1E36]'
                : 'border-slate-200 text-slate-600'
            }`}
          >
            Excel (.xlsx) — Lembar Kerja Resmi
          </button>
        </div>

        <button
          type="button"
          disabled={selectedCols.length === 0 || busy}
          onClick={() => setConfirmOpen(true)}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F1E36] hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-50"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          Unduh Data ({format.toUpperCase()})
        </button>
      </section>

      <ConfirmDialog
        open={confirmOpen}
        title={`Konfirmasi Ekspor ${format.toUpperCase()}`}
        description={
          includesSensitive
            ? 'Ekspor ini menyertakan kolom Alamat Detail (sensitif). Pastikan Anda berwenang dan menjaga kerahasiaan berkas sesuai UU PDP. Aktivitas ini akan tercatat pada audit log.'
            : `Anda akan mengunduh ${selectedCols.length} kolom data anggota dalam format ${format.toUpperCase()}. Aktivitas ekspor akan tercatat di audit log.`
        }
        confirmLabel="Ya, Unduh Sekarang"
        busy={busy}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void runExport()}
      />
    </div>
  );
}
