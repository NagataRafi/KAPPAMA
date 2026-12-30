import { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  ChevronLeft,
  ChevronRight,
  Lock,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  UserCog,
  X,
} from 'lucide-react';
import { useAppAuth } from '../../components/auth/AuthContext';
import {
  getDistricts,
  getIndustries,
  getStudyPrograms,
  getUniversities,
  getVillages,
} from '../../services/api';
import {
  getAdminMemberDetail,
  getAdminMembers,
  restoreMember,
  suspendMember,
  updateAdminMember,
  type AdminMemberItem,
} from '../../services/admin-api';
import { Field, FormMessage, inputClass } from '../../components/admin/AdminForm';
import { LoadingSkeleton } from '../../components/common/LoadingSkeleton';
import { EmptyState } from '../../components/common/EmptyState';

const STATUS_BADGE: Record<string, string> = {
  active: 'bg-emerald-100 text-emerald-800',
  pending: 'bg-amber-100 text-amber-800',
  rejected: 'bg-rose-100 text-rose-800',
  suspended: 'bg-slate-200 text-slate-700',
  incomplete: 'bg-slate-100 text-slate-500',
};

const ROLE_LABEL: Record<string, string> = {
  super_admin: 'Super Admin',
  content_admin: 'Admin Konten',
  member: 'Anggota',
};

interface EditFormState {
  id: string;
  fullName: string;
  username: string;
  whatsapp: string;
  instagram: string;
  linkedin: string;
  memberType: 'active' | 'alumni';
  cohortYear: string;
  universityId: string;
  universityOther: string;
  studyProgramId: string;
  studyProgramOther: string;
  districtId: string;
  villageId: string;
  addressDetail: string;
  hideContact: boolean;
  graduationYear: string;
  currentStatus: 'working' | 'entrepreneur' | 'studying' | 'job_seeking' | 'other';
  jobTitle: string;
  organization: string;
  industryId: string;
  workCity: string;
}

export function AnggotaAdminPage() {
  const { token, role } = useAppAuth();
  const isSuperAdmin = role === 'super_admin';

  const [members, setMembers] = useState<AdminMemberItem[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 20, count: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [memberType, setMemberType] = useState('all');
  const [universityId, setUniversityId] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [cohort, setCohort] = useState('');

  // Lookups
  const [universities, setUniversities] = useState<Array<{ id: string; name: string; abbreviation: string }>>([]);
  const [districts, setDistricts] = useState<Array<{ id: string; name: string }>>([]);
  const [industries, setIndustries] = useState<Array<{ id: string; name: string }>>([]);
  const [editProdis, setEditProdis] = useState<Array<{ id: string; name: string; degree_level: string }>>([]);
  const [editVillages, setEditVillages] = useState<Array<{ id: string; name: string }>>([]);

  // Edit modal & status modal
  const [editForm, setEditForm] = useState<EditFormState | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [statusModal, setStatusModal] = useState<{
    mode: 'suspend' | 'restore';
    member: AdminMemberItem;
  } | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);

  useEffect(() => {
    Promise.all([getUniversities(), getDistricts(), getIndustries()])
      .then(([u, d, ind]) => {
        setUniversities(u);
        setDistricts(d);
        setIndustries(ind);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setMeta((prev) => (prev.page === 1 ? prev : { ...prev, page: 1 }));
  }, [search, status, memberType, universityId, districtId, cohort]);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminMembers(
        {
          search: search.trim() || undefined,
          status,
          memberType,
          universityId: universityId || undefined,
          districtId: districtId || undefined,
          cohort: cohort || undefined,
          page: meta.page,
          limit: meta.limit,
        },
        token
      );
      setMembers(res.data);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar anggota.');
    } finally {
      setLoading(false);
    }
  }, [token, search, status, memberType, universityId, districtId, cohort, meta.page, meta.limit]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  // Cascading dropdowns for edit modal
  useEffect(() => {
    if (!editForm?.universityId) {
      setEditProdis([]);
      return;
    }
    getStudyPrograms(editForm.universityId)
      .then((rows) => setEditProdis(rows))
      .catch(() => setEditProdis([]));
  }, [editForm?.universityId]);

  useEffect(() => {
    if (!editForm?.districtId) {
      setEditVillages([]);
      return;
    }
    getVillages(editForm.districtId)
      .then((rows) => setEditVillages(rows))
      .catch(() => setEditVillages([]));
  }, [editForm?.districtId]);

  const openEdit = async (id: string) => {
    setEditError(null);
    setMessage(null);
    try {
      const res = await getAdminMemberDetail(id, token);
      const d = res.data;
      setEditForm({
        id: d.id,
        fullName: d.fullName,
        username: d.username,
        whatsapp: d.whatsapp,
        instagram: d.instagram ?? '',
        linkedin: d.linkedin ?? '',
        memberType: d.memberType,
        cohortYear: String(d.cohortYear),
        universityId: d.universityId,
        universityOther: d.universityOther ?? '',
        studyProgramId: d.studyProgramId,
        studyProgramOther: d.studyProgramOther ?? '',
        districtId: d.districtId,
        villageId: d.villageId,
        addressDetail: d.addressDetail ?? '',
        hideContact: d.hideContact,
        graduationYear: String(d.alumni?.graduationYear ?? new Date().getFullYear()),
        currentStatus: d.alumni?.currentStatus ?? 'working',
        jobTitle: d.alumni?.jobTitle ?? '',
        organization: d.alumni?.organization ?? '',
        industryId: d.alumni?.industryId ?? '',
        workCity: d.alumni?.workCity ?? '',
      });
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : 'Gagal membuka detail anggota.', type: 'error' });
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editForm) return;
    setEditSaving(true);
    setEditError(null);
    try {
      const payload = {
        fullName: editForm.fullName,
        username: editForm.username.trim().toLowerCase(),
        whatsapp: editForm.whatsapp.trim(),
        instagram: editForm.instagram.trim() || null,
        linkedin: editForm.linkedin.trim() || null,
        memberType: editForm.memberType,
        cohortYear: Number(editForm.cohortYear),
        universityId: editForm.universityId,
        universityOther: editForm.universityOther.trim() || null,
        studyProgramId: editForm.studyProgramId,
        studyProgramOther: editForm.studyProgramOther.trim() || null,
        districtId: editForm.districtId,
        villageId: editForm.villageId,
        addressDetail: editForm.addressDetail.trim(),
        hideContact: editForm.hideContact,
        ...(editForm.memberType === 'alumni'
          ? {
              graduationYear: Number(editForm.graduationYear),
              currentStatus: editForm.currentStatus,
              jobTitle: editForm.jobTitle.trim() || null,
              organization: editForm.organization.trim() || null,
              industryId: editForm.industryId || null,
              workCity: editForm.workCity.trim() || null,
            }
          : {}),
      };
      await updateAdminMember(editForm.id, payload, token);
      setEditForm(null);
      setMessage({ text: 'Data anggota berhasil diperbarui dan dicatat di audit log.', type: 'success' });
      await loadMembers();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Gagal menyimpan perubahan anggota.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusModal || statusReason.trim().length < 3) return;
    setStatusBusy(true);
    setMessage(null);
    try {
      if (statusModal.mode === 'suspend') {
        await suspendMember(statusModal.member.id, statusReason.trim(), token);
        setMessage({ text: `Akun ${statusModal.member.fullName} ditangguhkan.`, type: 'success' });
      } else {
        await restoreMember(statusModal.member.id, statusReason.trim(), token);
        setMessage({ text: `Akun ${statusModal.member.fullName} dipulihkan menjadi aktif.`, type: 'success' });
      }
      setStatusModal(null);
      setStatusReason('');
      await loadMembers();
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : 'Gagal memproses status anggota.', type: 'error' });
    } finally {
      setStatusBusy(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(meta.total / meta.limit));

  return (
    <div className="space-y-5 max-w-6xl">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl font-extrabold text-[#0F1E36]">Manajemen Anggota</h1>
          <p className="text-xs text-slate-600">
            Cari, filter, sunting, tangguhkan, atau pulihkan data anggota. Setiap aksi tercatat pada audit log tanpa menyimpan nilai data pribadi.
          </p>
        </div>
        <button
          type="button"
          onClick={loadMembers}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Segarkan
        </button>
      </header>

      <FormMessage message={message} />

      {/* Filter Bar */}
      <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <label htmlFor="member-search" className="sr-only">Cari anggota</label>
            <input
              id="member-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, username, atau email..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#D97706]"
            />
          </div>
          <div>
            <label htmlFor="member-status" className="sr-only">Status</label>
            <select
              id="member-status"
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
            <label htmlFor="member-type" className="sr-only">Tipe anggota</label>
            <select
              id="member-type"
              value={memberType}
              onChange={(e) => setMemberType(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
            >
              <option value="all">Semua Tipe (Aktif & Alumni)</option>
              <option value="active">Mahasiswa Aktif</option>
              <option value="alumni">Alumni</option>
            </select>
          </div>
          <div>
            <label htmlFor="member-univ" className="sr-only">Perguruan tinggi</label>
            <select
              id="member-univ"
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
            <label htmlFor="member-district" className="sr-only">Kecamatan</label>
            <select
              id="member-district"
              value={districtId}
              onChange={(e) => setDistrictId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
            >
              <option value="">Semua Kecamatan Pacitan</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  Kec. {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="member-cohort" className="sr-only">Angkatan</label>
            <select
              id="member-cohort"
              value={cohort}
              onChange={(e) => setCohort(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
            >
              <option value="">Semua Angkatan</option>
              {Array.from({ length: 20 }, (_, i) => new Date().getFullYear() - i).map((yr) => (
                <option key={yr} value={String(yr)}>
                  Angkatan {yr}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Daftar Anggota */}
      {loading ? (
        <LoadingSkeleton type="card" count={3} />
      ) : error ? (
        <div role="alert" className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-6 space-y-3">
          <p className="text-xs font-semibold">{error}</p>
          <button type="button" onClick={loadMembers} className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold">
            Coba Lagi
          </button>
        </div>
      ) : members.length === 0 ? (
        <EmptyState
          title="Anggota Tidak Ditemukan"
          description="Belum ada anggota yang cocok dengan filter atau kata kunci pencarian saat ini."
          icon={UserCog}
        />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Daftar anggota KAPPAMA</caption>
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">Anggota</th>
                  <th scope="col" className="px-4 py-3 font-bold">Kampus & Angkatan</th>
                  <th scope="col" className="px-4 py-3 font-bold">Asal Pacitan</th>
                  <th scope="col" className="px-4 py-3 font-bold">Status</th>
                  <th scope="col" className="px-4 py-3 font-bold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {members.map((m) => {
                  const lockedForContentAdmin = !isSuperAdmin && m.userRole === 'super_admin';
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-[#0F1E36] flex flex-wrap items-center gap-1.5">
                          <span>{m.fullName}</span>
                          {m.userRole !== 'member' && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#0F1E36] text-white font-bold">
                              {ROLE_LABEL[m.userRole]}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          @{m.username} · {m.whatsapp}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">{m.universityAbbr || m.universityName}</div>
                        <div className="text-[11px] text-slate-500">
                          {m.memberType === 'alumni' ? 'Alumni' : 'Mahasiswa'} · {m.cohortYear}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-slate-800">Kec. {m.districtName}</div>
                        <div className="text-[11px] text-slate-500">{m.villageName}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                            STATUS_BADGE[m.status] ?? 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {m.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          {lockedForContentAdmin ? (
                            <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                              <Lock className="w-3 h-3" aria-hidden="true" /> Dilindungi
                            </span>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => void openEdit(m.id)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 font-semibold inline-flex items-center gap-1"
                              >
                                <Pencil className="w-3 h-3" aria-hidden="true" /> Edit
                              </button>
                              {(m.status === 'active' || m.status === 'pending') && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setStatusModal({ mode: 'suspend', member: m });
                                    setStatusReason('');
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold inline-flex items-center gap-1"
                                >
                                  <Ban className="w-3 h-3" aria-hidden="true" /> Tangguhkan
                                </button>
                              )}
                              {m.status === 'suspended' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setStatusModal({ mode: 'restore', member: m });
                                    setStatusReason('');
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50 font-semibold inline-flex items-center gap-1"
                                >
                                  <RotateCcw className="w-3 h-3" aria-hidden="true" /> Pulihkan
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="px-4 py-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Menampilkan {members.length} dari {meta.total} anggota (Halaman {meta.page}/{totalPages})
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={meta.page <= 1}
                onClick={() => setMeta((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))}
                className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
                aria-label="Halaman sebelumnya"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={meta.page >= totalPages}
                onClick={() => setMeta((prev) => ({ ...prev, page: Math.min(totalPages, prev.page + 1) }))}
                className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40"
                aria-label="Halaman berikutnya"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Edit Anggota */}
      {editForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-member-title"
            className="bg-white rounded-2xl p-6 max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 id="edit-member-title" className="text-lg font-extrabold text-[#0F1E36]">
                Sunting Data Anggota
              </h2>
              <button
                type="button"
                aria-label="Tutup form"
                onClick={() => setEditForm(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && <FormMessage message={{ text: editError, type: 'error' }} />}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Nama Lengkap" htmlFor="edit-fullname">
                <input
                  id="edit-fullname"
                  required
                  value={editForm.fullName}
                  onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                  className={inputClass}
                />
              </Field>
              <Field label="Username Unik" htmlFor="edit-username" hint="Huruf kecil, angka, garis bawah (3-20)">
                <input
                  id="edit-username"
                  required
                  pattern="^[a-z0-9_]{3,20}$"
                  value={editForm.username}
                  onChange={(e) => setEditForm({ ...editForm, username: e.target.value.toLowerCase() })}
                  className={inputClass}
                />
              </Field>
              <Field label="Nomor WhatsApp (Unik)" htmlFor="edit-wa">
                <input
                  id="edit-wa"
                  required
                  value={editForm.whatsapp}
                  onChange={(e) => setEditForm({ ...editForm, whatsapp: e.target.value })}
                  className={inputClass}
                />
              </Field>
              <Field label="Instagram (Opsional)" htmlFor="edit-ig">
                <input
                  id="edit-ig"
                  value={editForm.instagram}
                  onChange={(e) => setEditForm({ ...editForm, instagram: e.target.value })}
                  className={inputClass}
                />
              </Field>
              <Field label="LinkedIn URL (Opsional)" htmlFor="edit-li">
                <input
                  id="edit-li"
                  type="url"
                  value={editForm.linkedin}
                  onChange={(e) => setEditForm({ ...editForm, linkedin: e.target.value })}
                  className={inputClass}
                />
              </Field>
              <Field label="Tipe Keanggotaan" htmlFor="edit-type">
                <select
                  id="edit-type"
                  value={editForm.memberType}
                  onChange={(e) =>
                    setEditForm({ ...editForm, memberType: e.target.value as 'active' | 'alumni' })
                  }
                  className={inputClass}
                >
                  <option value="active">Mahasiswa Aktif</option>
                  <option value="alumni">Alumni</option>
                </select>
              </Field>
              <Field label="Tahun Angkatan" htmlFor="edit-cohort">
                <input
                  id="edit-cohort"
                  type="number"
                  min={1990}
                  max={2035}
                  required
                  value={editForm.cohortYear}
                  onChange={(e) => setEditForm({ ...editForm, cohortYear: e.target.value })}
                  className={inputClass}
                />
              </Field>
              <Field label="Perguruan Tinggi" htmlFor="edit-univ">
                <select
                  id="edit-univ"
                  required
                  value={editForm.universityId}
                  onChange={(e) =>
                    setEditForm({ ...editForm, universityId: e.target.value, studyProgramId: '' })
                  }
                  className={inputClass}
                >
                  <option value="">Pilih Kampus...</option>
                  {universities.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.abbreviation && u.abbreviation !== u.name ? `${u.name} (${u.abbreviation})` : u.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Program Studi" htmlFor="edit-prodi">
                <select
                  id="edit-prodi"
                  required
                  value={editForm.studyProgramId}
                  onChange={(e) => setEditForm({ ...editForm, studyProgramId: e.target.value })}
                  className={inputClass}
                >
                  <option value="">Pilih Prodi...</option>
                  {editProdis.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name === 'Lainnya' ? 'Lainnya' : sp.degree_level ? `${sp.degree_level} ${sp.name}` : sp.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Kecamatan Asal (Pacitan)" htmlFor="edit-district">
                <select
                  id="edit-district"
                  required
                  value={editForm.districtId}
                  onChange={(e) => setEditForm({ ...editForm, districtId: e.target.value, villageId: '' })}
                  className={inputClass}
                >
                  <option value="">Pilih Kecamatan...</option>
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Desa/Kelurahan" htmlFor="edit-village">
                <select
                  id="edit-village"
                  required
                  value={editForm.villageId}
                  onChange={(e) => setEditForm({ ...editForm, villageId: e.target.value })}
                  className={inputClass}
                >
                  <option value="">Pilih Desa/Kelurahan...</option>
                  {editVillages.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <Field label="Alamat Detail (Data Sensitif UU PDP)" htmlFor="edit-addr">
              <input
                id="edit-addr"
                required
                minLength={5}
                value={editForm.addressDetail}
                onChange={(e) => setEditForm({ ...editForm, addressDetail: e.target.value })}
                className={inputClass}
              />
            </Field>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={editForm.hideContact}
                onChange={(e) => setEditForm({ ...editForm, hideContact: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-[#D97706]"
              />
              <span>Sembunyikan WhatsApp & email dari sesama anggota di direktori</span>
            </label>

            {editForm.memberType === 'alumni' && (
              <div className="p-4 rounded-xl bg-amber-50/50 border border-amber-100 space-y-3">
                <h3 className="text-xs font-extrabold text-[#D97706]">Data Alumni</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field label="Tahun Lulus" htmlFor="edit-grad">
                    <input
                      id="edit-grad"
                      type="number"
                      min={1990}
                      max={2035}
                      required
                      value={editForm.graduationYear}
                      onChange={(e) => setEditForm({ ...editForm, graduationYear: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Status Saat Ini" htmlFor="edit-alumni-status">
                    <select
                      id="edit-alumni-status"
                      value={editForm.currentStatus}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          currentStatus: e.target.value as EditFormState['currentStatus'],
                        })
                      }
                      className={inputClass}
                    >
                      <option value="working">Bekerja</option>
                      <option value="entrepreneur">Wirausaha</option>
                      <option value="studying">Studi Lanjut</option>
                      <option value="job_seeking">Mencari Kerja</option>
                      <option value="other">Lainnya</option>
                    </select>
                  </Field>
                  <Field label="Jabatan/Posisi" htmlFor="edit-job">
                    <input
                      id="edit-job"
                      value={editForm.jobTitle}
                      onChange={(e) => setEditForm({ ...editForm, jobTitle: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Instansi/Perusahaan" htmlFor="edit-org">
                    <input
                      id="edit-org"
                      value={editForm.organization}
                      onChange={(e) => setEditForm({ ...editForm, organization: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Bidang Industri" htmlFor="edit-ind">
                    <select
                      id="edit-ind"
                      value={editForm.industryId}
                      onChange={(e) => setEditForm({ ...editForm, industryId: e.target.value })}
                      className={inputClass}
                    >
                      <option value="">Pilih Industri...</option>
                      {industries.map((ind) => (
                        <option key={ind.id} value={ind.id}>
                          {ind.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Kota Tempat Bekerja" htmlFor="edit-city">
                    <input
                      id="edit-city"
                      value={editForm.workCity}
                      onChange={(e) => setEditForm({ ...editForm, workCity: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditForm(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={editSaving}
                className="px-5 py-2 rounded-xl bg-[#0F1E36] hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-50"
              >
                {editSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Suspend / Pulihkan dengan Alasan */}
      {statusModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleStatusSubmit}
            role="dialog"
            aria-modal="true"
            aria-labelledby="status-modal-title"
            className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4"
          >
            <h2 id="status-modal-title" className="text-lg font-bold text-slate-900">
              {statusModal.mode === 'suspend'
                ? `Tangguhkan ${statusModal.member.fullName}?`
                : `Pulihkan ${statusModal.member.fullName}?`}
            </h2>
            <p className="text-xs text-slate-600">
              {statusModal.mode === 'suspend'
                ? 'Anggota yang ditangguhkan tidak dapat membuka direktori sampai dipulihkan oleh pengurus.'
                : 'Akun anggota akan kembali berstatus aktif dan dapat mengakses direktori.'}
            </p>
            <Field label="Alasan (Wajib, minimal 3 karakter)" htmlFor="status-reason">
              <textarea
                id="status-reason"
                rows={3}
                required
                minLength={3}
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                placeholder={
                  statusModal.mode === 'suspend'
                    ? 'Contoh: Data tidak sesuai verifikasi ulang pengurus.'
                    : 'Contoh: Data telah diverifikasi ulang dan valid.'
                }
                className={inputClass}
              />
            </Field>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setStatusModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={statusBusy || statusReason.trim().length < 3}
                className={`px-5 py-2 rounded-xl text-white text-xs font-bold disabled:opacity-50 ${
                  statusModal.mode === 'suspend' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {statusBusy
                  ? 'Memproses...'
                  : statusModal.mode === 'suspend'
                    ? 'Konfirmasi Tangguhkan'
                    : 'Konfirmasi Pulihkan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
