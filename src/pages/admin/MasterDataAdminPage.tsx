import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Power, Trash2 } from 'lucide-react';
import { useAppAuth } from '../../components/auth/AuthContext';
import {
  createMasterIndustry,
  createMasterStudyProgram,
  createMasterUniversity,
  deleteMasterIndustry,
  deleteMasterStudyProgram,
  deleteMasterUniversity,
  getMasterIndustries,
  getMasterRegions,
  getMasterStudyPrograms,
  getMasterUniversities,
  updateMasterIndustry,
  updateMasterStudyProgram,
  updateMasterUniversity,
  type MasterIndustry,
  type MasterRegionsData,
  type MasterStudyProgram,
  type MasterUniversity,
} from '../../services/admin-api';
import { ConfirmDialog, Field, FormMessage, inputClass } from '../../components/admin/AdminForm';
import { LoadingSkeleton } from '../../components/common/LoadingSkeleton';

type Tab = 'universities' | 'study-programs' | 'industries' | 'regions';
const DEGREES = ['D1', 'D2', 'D3', 'D4', 'S1', 'Profesi', 'S2', 'S3'] as const;

export function MasterDataAdminPage() {
  const { token } = useAppAuth();
  const [tab, setTab] = useState<Tab>('universities');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const [universities, setUniversities] = useState<MasterUniversity[]>([]);
  const [prodis, setProdis] = useState<MasterStudyProgram[]>([]);
  const [industries, setIndustries] = useState<MasterIndustry[]>([]);
  const [regions, setRegions] = useState<MasterRegionsData>({ districts: [], villages: [] });

  // Filters
  const [prodiUnivFilter, setProdiUnivFilter] = useState('');
  const [regionDistrictFilter, setRegionDistrictFilter] = useState('');

  // Forms
  const [univForm, setUnivForm] = useState({ id: null as string | null, name: '', abbreviation: '', city: 'Kota Malang', isActive: true });
  const [prodiForm, setProdiForm] = useState({ id: null as string | null, universityId: '', name: '', degreeLevel: 'S1', isActive: true });
  const [indForm, setIndForm] = useState({ id: null as string | null, name: '', isActive: true });

  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'university' | 'study-program' | 'industry';
    id: string;
    label: string;
    inUse: boolean;
  } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, spRes, indRes, regRes] = await Promise.all([
        getMasterUniversities(token),
        getMasterStudyPrograms(prodiUnivFilter || undefined, token),
        getMasterIndustries(token),
        getMasterRegions(regionDistrictFilter || undefined, token),
      ]);
      setUniversities(uRes.data);
      setProdis(spRes.data);
      setIndustries(indRes.data);
      setRegions(regRes.data);
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : 'Gagal memuat master data.', type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [token, prodiUnivFilter, regionDistrictFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const saveUniversity = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const payload = {
        name: univForm.name,
        abbreviation: univForm.abbreviation || null,
        city: univForm.city || 'Kota Malang',
        isActive: univForm.isActive,
      };
      if (univForm.id) {
        await updateMasterUniversity(univForm.id, payload, token);
      } else {
        await createMasterUniversity(payload, token);
      }
      setUnivForm({ id: null, name: '', abbreviation: '', city: 'Kota Malang', isActive: true });
      setMessage({ text: 'Perguruan tinggi berhasil disimpan.', type: 'success' });
      await loadAll();
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : 'Gagal menyimpan perguruan tinggi.', type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const saveProdi = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const payload = {
        universityId: prodiForm.universityId,
        name: prodiForm.name,
        degreeLevel: prodiForm.degreeLevel,
        isActive: prodiForm.isActive,
      };
      if (prodiForm.id) {
        await updateMasterStudyProgram(prodiForm.id, payload, token);
      } else {
        await createMasterStudyProgram(payload, token);
      }
      setProdiForm({ id: null, universityId: prodiForm.universityId, name: '', degreeLevel: 'S1', isActive: true });
      setMessage({ text: 'Program studi berhasil disimpan.', type: 'success' });
      await loadAll();
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : 'Gagal menyimpan program studi.', type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const saveIndustry = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const payload = { name: indForm.name, isActive: indForm.isActive };
      if (indForm.id) {
        await updateMasterIndustry(indForm.id, payload, token);
      } else {
        await createMasterIndustry(payload, token);
      }
      setIndForm({ id: null, name: '', isActive: true });
      setMessage({ text: 'Bidang industri berhasil disimpan.', type: 'success' });
      await loadAll();
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : 'Gagal menyimpan bidang industri.', type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const runDelete = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    setMessage(null);
    try {
      let res: { data: { deactivated: boolean; message: string } };
      if (confirmDelete.kind === 'university') {
        res = await deleteMasterUniversity(confirmDelete.id, token);
      } else if (confirmDelete.kind === 'study-program') {
        res = await deleteMasterStudyProgram(confirmDelete.id, token);
      } else {
        res = await deleteMasterIndustry(confirmDelete.id, token);
      }
      setMessage({ text: res.data.message, type: 'success' });
      setConfirmDelete(null);
      await loadAll();
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : 'Gagal memproses penghapusan.', type: 'error' });
      setConfirmDelete(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 max-w-6xl">
      <header className="space-y-1">
        <h1 className="text-xl font-extrabold text-[#0F1E36]">Master Data Referensi</h1>
        <p className="text-xs text-slate-600">
          Kelola daftar perguruan tinggi, program studi (unik per kampus & jenjang), bidang industri, serta lihat wilayah resmi Pacitan. Data yang sedang digunakan akan dinonaktifkan, bukan dihapus.
        </p>
      </header>

      <FormMessage message={message} />

      {/* Tab Bar */}
      <div role="tablist" aria-label="Kategori master data" className="flex flex-wrap gap-2">
        {(
          [
            ['universities', `Perguruan Tinggi (${universities.length})`],
            ['study-programs', `Program Studi (${prodis.length})`],
            ['industries', `Industri (${industries.length})`],
            ['regions', `Wilayah Pacitan (${regions.districts.length} Kec.)`],
          ] as Array<[Tab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
              tab === key
                ? 'bg-[#0F1E36] text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingSkeleton type="card" count={2} />
      ) : tab === 'universities' ? (
        <div className="space-y-4">
          <form onSubmit={saveUniversity} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#0F1E36]">
              {univForm.id ? 'Ubah Perguruan Tinggi' : 'Tambah Perguruan Tinggi'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Nama Resmi Kampus" htmlFor="md-u-name">
                <input
                  id="md-u-name"
                  required
                  value={univForm.name}
                  onChange={(e) => setUnivForm({ ...univForm, name: e.target.value })}
                  className={inputClass}
                />
              </Field>
              <Field label="Singkatan" htmlFor="md-u-abbr">
                <input
                  id="md-u-abbr"
                  value={univForm.abbreviation}
                  onChange={(e) => setUnivForm({ ...univForm, abbreviation: e.target.value })}
                  className={inputClass}
                />
              </Field>
              <Field label="Wilayah" htmlFor="md-u-city">
                <select
                  id="md-u-city"
                  value={univForm.city}
                  onChange={(e) => setUnivForm({ ...univForm, city: e.target.value })}
                  className={inputClass}
                >
                  <option value="Kota Malang">Kota Malang</option>
                  <option value="Kabupaten Malang">Kabupaten Malang</option>
                  <option value="Malang">Malang</option>
                </select>
              </Field>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={univForm.isActive}
                  onChange={(e) => setUnivForm({ ...univForm, isActive: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 text-[#D97706]"
                />
                Aktif pada dropdown publik & onboarding
              </label>
              <div className="flex gap-2">
                {univForm.id && (
                  <button
                    type="button"
                    onClick={() => setUnivForm({ id: null, name: '', abbreviation: '', city: 'Kota Malang', isActive: true })}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D97706] text-white text-xs font-bold disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  {univForm.id ? 'Simpan Perubahan' : 'Tambah Kampus'}
                </button>
              </div>
            </div>
          </form>

          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Daftar master perguruan tinggi</caption>
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">Nama</th>
                  <th scope="col" className="px-4 py-3 font-bold">Wilayah</th>
                  <th scope="col" className="px-4 py-3 font-bold">Pemakaian</th>
                  <th scope="col" className="px-4 py-3 font-bold">Status</th>
                  <th scope="col" className="px-4 py-3 font-bold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {universities.map((u) => {
                  const inUse = u.memberCount + u.studyProgramCount + u.programCount > 0;
                  return (
                    <tr key={u.id}>
                      <td className="px-4 py-3">
                        <div className="font-bold text-[#0F1E36]">{u.name}</div>
                        {u.abbreviation && <div className="text-[11px] text-slate-500">{u.abbreviation}</div>}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{u.city || '-'}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {u.studyProgramCount} prodi · {u.memberCount} anggota
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            u.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {u.isActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            setUnivForm({
                              id: u.id,
                              name: u.name,
                              abbreviation: u.abbreviation ?? '',
                              city: u.city ?? 'Kota Malang',
                              isActive: u.isActive,
                            })
                          }
                          className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3 h-3" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({ kind: 'university', id: u.id, label: u.name, inUse })
                          }
                          className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold inline-flex items-center gap-1"
                        >
                          {inUse ? <Power className="w-3 h-3" /> : <Trash2 className="w-3 h-3" />}
                          {inUse ? 'Nonaktifkan' : 'Hapus'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'study-programs' ? (
        <div className="space-y-4">
          <form onSubmit={saveProdi} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#0F1E36]">
              {prodiForm.id ? 'Ubah Program Studi' : 'Tambah Program Studi'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="Perguruan Tinggi" htmlFor="md-sp-univ">
                <select
                  id="md-sp-univ"
                  required
                  value={prodiForm.universityId}
                  onChange={(e) => setProdiForm({ ...prodiForm, universityId: e.target.value })}
                  className={inputClass}
                >
                  <option value="">Pilih Kampus...</option>
                  {universities.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Nama Program Studi (Tanpa Prefiks Jenjang)" htmlFor="md-sp-name">
                <input
                  id="md-sp-name"
                  required
                  value={prodiForm.name}
                  onChange={(e) => setProdiForm({ ...prodiForm, name: e.target.value })}
                  placeholder="Contoh: Teknik Informatika"
                  className={inputClass}
                />
              </Field>
              <Field label="Jenjang" htmlFor="md-sp-deg">
                <select
                  id="md-sp-deg"
                  value={prodiForm.degreeLevel}
                  onChange={(e) => setProdiForm({ ...prodiForm, degreeLevel: e.target.value })}
                  className={inputClass}
                >
                  {DEGREES.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={prodiForm.isActive}
                  onChange={(e) => setProdiForm({ ...prodiForm, isActive: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 text-[#D97706]"
                />
                Aktif
              </label>
              <div className="flex gap-2">
                {prodiForm.id && (
                  <button
                    type="button"
                    onClick={() => setProdiForm({ id: null, universityId: '', name: '', degreeLevel: 'S1', isActive: true })}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D97706] text-white text-xs font-bold disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  {prodiForm.id ? 'Simpan Perubahan' : 'Tambah Prodi'}
                </button>
              </div>
            </div>
          </form>

          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4">
            <label htmlFor="filter-prodi-univ" className="block text-[11px] font-bold text-slate-600 mb-1">
              Saring berdasarkan Perguruan Tinggi
            </label>
            <select
              id="filter-prodi-univ"
              value={prodiUnivFilter}
              onChange={(e) => setProdiUnivFilter(e.target.value)}
              className="w-full sm:w-80 px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
            >
              <option value="">Semua Perguruan Tinggi</option>
              {universities.map((u) => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
          </div>

          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Daftar master program studi</caption>
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">Program Studi</th>
                  <th scope="col" className="px-4 py-3 font-bold">Kampus</th>
                  <th scope="col" className="px-4 py-3 font-bold">Anggota</th>
                  <th scope="col" className="px-4 py-3 font-bold">Status</th>
                  <th scope="col" className="px-4 py-3 font-bold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {prodis.map((sp) => {
                  const inUse = sp.memberCount > 0;
                  return (
                    <tr key={sp.id}>
                      <td className="px-4 py-3 font-bold text-[#0F1E36]">
                        {sp.name === 'Lainnya' ? 'Lainnya' : `${sp.degreeLevel} ${sp.name}`}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{sp.universityAbbr || sp.universityName}</td>
                      <td className="px-4 py-3 text-slate-600">{sp.memberCount}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            sp.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {sp.isActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            setProdiForm({
                              id: sp.id,
                              universityId: sp.universityId,
                              name: sp.name,
                              degreeLevel: sp.degreeLevel || 'S1',
                              isActive: sp.isActive,
                            })
                          }
                          className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3 h-3" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({
                              kind: 'study-program',
                              id: sp.id,
                              label: `${sp.degreeLevel} ${sp.name}`,
                              inUse,
                            })
                          }
                          className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold inline-flex items-center gap-1"
                        >
                          {inUse ? <Power className="w-3 h-3" /> : <Trash2 className="w-3 h-3" />}
                          {inUse ? 'Nonaktifkan' : 'Hapus'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'industries' ? (
        <div className="space-y-4">
          <form onSubmit={saveIndustry} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#0F1E36]">
              {indForm.id ? 'Ubah Bidang Industri' : 'Tambah Bidang Industri'}
            </h2>
            <div className="flex flex-col sm:flex-row gap-3 items-end">
              <div className="flex-1 w-full">
                <Field label="Nama Bidang Industri" htmlFor="md-ind-name">
                  <input
                    id="md-ind-name"
                    required
                    value={indForm.name}
                    onChange={(e) => setIndForm({ ...indForm, name: e.target.value })}
                    className={inputClass}
                  />
                </Field>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2.5 rounded-xl bg-[#D97706] text-white text-xs font-bold disabled:opacity-50"
              >
                {indForm.id ? 'Simpan' : 'Tambah'}
              </button>
            </div>
          </form>

          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Daftar master bidang industri</caption>
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">Bidang Industri</th>
                  <th scope="col" className="px-4 py-3 font-bold">Alumni</th>
                  <th scope="col" className="px-4 py-3 font-bold">Status</th>
                  <th scope="col" className="px-4 py-3 font-bold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {industries.map((ind) => {
                  const inUse = ind.alumniCount > 0;
                  return (
                    <tr key={ind.id}>
                      <td className="px-4 py-3 font-bold text-[#0F1E36]">{ind.name}</td>
                      <td className="px-4 py-3 text-slate-600">{ind.alumniCount}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            ind.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {ind.isActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setIndForm({ id: ind.id, name: ind.name, isActive: ind.isActive })}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3 h-3" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({ kind: 'industry', id: ind.id, label: ind.name, inUse })
                          }
                          className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold inline-flex items-center gap-1"
                        >
                          {inUse ? <Power className="w-3 h-3" /> : <Trash2 className="w-3 h-3" />}
                          {inUse ? 'Nonaktifkan' : 'Hapus'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 space-y-2">
            <p className="text-xs text-slate-600">
              Data wilayah Kabupaten Pacitan bersifat <strong>baca-saja</strong> (sumber resmi BPS & LPPD 2024: 12 kecamatan, 172 desa/kelurahan).
            </p>
            <label htmlFor="reg-dist" className="block text-[11px] font-bold text-slate-600">
              Saring Desa/Kelurahan per Kecamatan
            </label>
            <select
              id="reg-dist"
              value={regionDistrictFilter}
              onChange={(e) => setRegionDistrictFilter(e.target.value)}
              className="w-full sm:w-72 px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
            >
              <option value="">Semua Kecamatan (12)</option>
              {regions.districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.id} — Kec. {d.name} ({d.villageCount} desa/kel.)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto">
              <table className="w-full text-left text-xs">
                <caption className="sr-only">Daftar 12 kecamatan Pacitan</caption>
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-bold">Kode</th>
                    <th scope="col" className="px-4 py-2.5 font-bold">Kecamatan</th>
                    <th scope="col" className="px-4 py-2.5 font-bold text-right">Desa/Kel.</th>
                    <th scope="col" className="px-4 py-2.5 font-bold text-right">Anggota</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {regions.districts.map((d) => (
                    <tr key={d.id}>
                      <td className="px-4 py-2 font-mono text-[11px] text-slate-500">{d.id}</td>
                      <td className="px-4 py-2 font-semibold text-[#0F1E36]">{d.name}</td>
                      <td className="px-4 py-2 text-right">{d.villageCount}</td>
                      <td className="px-4 py-2 text-right font-bold">{d.memberCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-x-auto max-h-[460px] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <caption className="sr-only">Daftar desa dan kelurahan Pacitan</caption>
                <thead className="bg-slate-50 text-slate-600 sticky top-0">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-bold">Kode</th>
                    <th scope="col" className="px-4 py-2.5 font-bold">Desa/Kelurahan</th>
                    <th scope="col" className="px-4 py-2.5 font-bold">Kecamatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {regions.villages.map((v) => (
                    <tr key={v.id}>
                      <td className="px-4 py-2 font-mono text-[11px] text-slate-500">{v.id}</td>
                      <td className="px-4 py-2 font-semibold text-slate-800">{v.name}</td>
                      <td className="px-4 py-2 text-slate-600">{v.districtName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={
          confirmDelete?.inUse
            ? `Nonaktifkan ${confirmDelete.label}?`
            : `Hapus ${confirmDelete?.label}?`
        }
        description={
          confirmDelete?.inUse
            ? 'Data ini sedang digunakan oleh data anggota/prodi/program sehingga hanya akan dinonaktifkan agar tidak merusak relasi data.'
            : 'Data belum dipakai dan akan dihapus permanen dari master data.'
        }
        confirmLabel={confirmDelete?.inUse ? 'Ya, Nonaktifkan' : 'Ya, Hapus'}
        busy={busy}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => void runDelete()}
      />
    </div>
  );
}
