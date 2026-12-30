import { useState, useEffect, useCallback } from 'react';
import {
  Clock,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Search,
  Eye,
  X,
  Lock,
  CheckSquare,
} from 'lucide-react';
import { useAppAuth } from '../../components/auth/AuthContext';
import { getDistricts, getUniversities } from '../../services/api';
import {
  approveApplicant,
  bulkApprovalAction,
  getAdminApprovals,
  getAdminMemberDetail,
  rejectApplicant,
  type AdminApprovalItem,
  type AdminMemberItem,
} from '../../services/admin-api';
import { ConfirmDialog, FormMessage } from '../../components/admin/AdminForm';
import { LoadingSkeleton } from '../../components/common/LoadingSkeleton';

function formatRemaining(ms?: number): string {
  const safe = Math.max(0, ms ?? 0);
  const hours = Math.floor(safe / (1000 * 60 * 60));
  const mins = Math.floor((safe % (1000 * 60 * 60)) / (1000 * 60));
  return `${hours} jam ${mins} mnt`;
}

export function ApprovalsPage() {
  const { token } = useAppAuth();

  const [approvals, setApprovals] = useState<AdminApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Filter & pencarian
  const [search, setSearch] = useState('');
  const [memberType, setMemberType] = useState<'all' | 'active' | 'alumni'>('all');
  const [universityId, setUniversityId] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [universities, setUniversities] = useState<Array<{ id: string; name: string; abbreviation: string }>>([]);
  const [districts, setDistricts] = useState<Array<{ id: string; name: string }>>([]);

  // Pilihan massal & aksi
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [actionLoading, setActionLoading] = useState(false);

  // Modal tolak tunggal / massal & konfirmasi setujui massal
  const [rejectModal, setRejectModal] = useState<{ mode: 'single' | 'bulk'; id?: string } | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [confirmBulkApprove, setConfirmBulkApprove] = useState(false);

  // Detail pendaftar
  const [detail, setDetail] = useState<AdminMemberItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    Promise.all([getUniversities(), getDistricts()])
      .then(([u, d]) => {
        setUniversities(u);
        setDistricts(d);
      })
      .catch(() => {});
  }, []);

  const fetchApprovals = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await getAdminApprovals(
        {
          search: search.trim() || undefined,
          memberType,
          universityId: universityId || undefined,
          districtId: districtId || undefined,
        },
        token
      );
      setApprovals(res.data);
      setSelectedIds([]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat antrean persetujuan.');
    } finally {
      setLoading(false);
    }
  }, [token, search, memberType, universityId, districtId]);

  useEffect(() => {
    void fetchApprovals();
  }, [fetchApprovals]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === approvals.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(approvals.map((a) => a.id));
    }
  };

  const openDetail = async (id: string) => {
    setDetailLoading(true);
    setMessage(null);
    try {
      const res = await getAdminMemberDetail(id, token);
      setDetail(res.data);
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : 'Gagal memuat detail pendaftar.', type: 'error' });
    } finally {
      setDetailLoading(false);
    }
  };

  const handleApprove = async (id: string) => {
    try {
      setActionLoading(true);
      setMessage(null);
      await approveApplicant(id, token);
      setMessage({ text: 'Pendaftar berhasil disetujui menjadi Anggota Aktif.', type: 'success' });
      if (detail?.id === id) setDetail(null);
      await fetchApprovals();
    } catch (err: unknown) {
      setMessage({ text: err instanceof Error ? err.message : 'Gagal menyetujui pendaftar.', type: 'error' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectModal || rejectReason.trim().length < 3) return;
    try {
      setActionLoading(true);
      setMessage(null);
      if (rejectModal.mode === 'single' && rejectModal.id) {
        await rejectApplicant(rejectModal.id, rejectReason.trim(), token);
        setMessage({ text: 'Pendaftar berhasil ditolak.', type: 'success' });
        if (detail?.id === rejectModal.id) setDetail(null);
      } else if (rejectModal.mode === 'bulk' && selectedIds.length > 0) {
        const res = await bulkApprovalAction(
          { ids: selectedIds, action: 'reject', reason: rejectReason.trim() },
          token
        );
        setMessage({ text: res.data.message, type: 'success' });
      }
      setRejectModal(null);
      setRejectReason('');
      await fetchApprovals();
    } catch (err: unknown) {
      setMessage({ text: err instanceof Error ? err.message : 'Gagal menolak pendaftar.', type: 'error' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleBulkApprove = async () => {
    if (selectedIds.length === 0) return;
    try {
      setActionLoading(true);
      setMessage(null);
      const res = await bulkApprovalAction({ ids: selectedIds, action: 'approve' }, token);
      setMessage({ text: res.data.message, type: 'success' });
      setConfirmBulkApprove(false);
      await fetchApprovals();
    } catch (err: unknown) {
      setMessage({ text: err instanceof Error ? err.message : 'Gagal menyetujui massal.', type: 'error' });
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-5 max-w-6xl">
      <header className="bg-[#0F1E36] rounded-2xl p-6 text-white shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <span className="inline-block text-[10px] uppercase font-extrabold tracking-wider bg-amber-400/20 text-amber-300 px-2.5 py-0.5 rounded-full">
            Auto-Approve 24 Jam (Lazy Server)
          </span>
          <h1 className="text-xl sm:text-2xl font-extrabold">Antrean Persetujuan Anggota</h1>
          <p className="text-slate-300 text-xs">
            Tinjau pendaftar baru sebelum batas 24 jam tercapai. Status dihitung tunggal lewat getEffectiveStatus().
          </p>
        </div>
        <button
          type="button"
          onClick={fetchApprovals}
          className="self-start sm:self-auto px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center gap-1.5"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Segarkan
        </button>
      </header>

      <FormMessage message={message} />

      {/* Filter & Pencarian */}
      <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
            <label htmlFor="approval-search" className="sr-only">Cari pendaftar</label>
            <input
              id="approval-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama atau username..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#D97706]"
            />
          </div>
          <div>
            <label htmlFor="approval-type" className="sr-only">Filter tipe</label>
            <select
              id="approval-type"
              value={memberType}
              onChange={(e) => setMemberType(e.target.value as 'all' | 'active' | 'alumni')}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
            >
              <option value="all">Semua Tipe</option>
              <option value="active">Mahasiswa Aktif</option>
              <option value="alumni">Alumni</option>
            </select>
          </div>
          <div>
            <label htmlFor="approval-univ" className="sr-only">Filter kampus</label>
            <select
              id="approval-univ"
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
            <label htmlFor="approval-district" className="sr-only">Filter kecamatan</label>
            <select
              id="approval-district"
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
        </div>

        {/* Bilah Aksi Massal */}
        {approvals.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={selectedIds.length === approvals.length && approvals.length > 0}
                onChange={toggleSelectAll}
                className="w-4 h-4 rounded border-slate-300 text-[#D97706] focus:ring-[#D97706]"
              />
              <span>
                Pilih semua ({selectedIds.length}/{approvals.length})
              </span>
            </label>

            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => setConfirmBulkApprove(true)}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <CheckSquare className="w-3.5 h-3.5" aria-hidden="true" />
                  Setujui Terpilih ({selectedIds.length})
                </button>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => {
                    setRejectModal({ mode: 'bulk' });
                    setRejectReason('');
                  }}
                  className="px-3.5 py-1.5 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  Tolak Terpilih ({selectedIds.length})
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Daftar Antrean */}
      {loading ? (
        <LoadingSkeleton type="card" count={3} />
      ) : error ? (
        <div role="alert" className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-6 space-y-3">
          <p className="text-xs font-semibold">{error}</p>
          <button
            type="button"
            onClick={fetchApprovals}
            className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold"
          >
            Coba Lagi
          </button>
        </div>
      ) : approvals.length === 0 ? (
        <div className="bg-white rounded-2xl p-10 text-center border border-slate-100 shadow-sm space-y-2">
          <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-800">Antrean Bersih</h2>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Tidak ada pendaftar pending yang sesuai filter. Pendaftar yang melewati 24 jam otomatis menjadi aktif.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {approvals.map((item) => {
            const prodiDisplay = item.study_program_name === 'Lainnya'
              ? item.study_program_other || 'Lainnya'
              : item.study_program_degree && item.study_program_name
                ? `${item.study_program_degree} ${item.study_program_name}`
                : item.study_program_name || '-';
            return (
              <article
                key={item.id}
                className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <input
                    type="checkbox"
                    aria-label={`Pilih ${item.full_name}`}
                    checked={selectedIds.includes(item.id)}
                    onChange={() => toggleSelect(item.id)}
                    className="mt-1 w-4 h-4 rounded border-slate-300 text-[#D97706] focus:ring-[#D97706] shrink-0"
                  />
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-[#0F172A]">{item.full_name}</span>
                      <span className="text-xs text-slate-400">@{item.username}</span>
                      <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-[#D97706]">
                        {item.member_type === 'alumni' ? 'Alumni' : 'Mahasiswa'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-xs text-slate-600">
                      <div>
                        <span className="text-slate-400">Kampus:</span>{' '}
                        <strong>{item.university_name || item.university_other}</strong> ({prodiDisplay} · {item.cohort_year})
                      </div>
                      <div>
                        <span className="text-slate-400">Asal:</span>{' '}
                        <strong>Kec. {item.district_name}</strong>, {item.village_name}
                      </div>
                      <div>
                        <span className="text-slate-400">Kontak:</span> {item.whatsapp} · {item.email}
                      </div>
                      <div className="flex items-center gap-1.5 text-amber-700 font-semibold">
                        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Sisa auto-approve: {formatRemaining(item.timeRemainingMs)}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100 shrink-0">
                  <button
                    type="button"
                    onClick={() => void openDetail(item.id)}
                    disabled={detailLoading}
                    className="px-3 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 font-bold text-xs inline-flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" /> Detail
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleApprove(item.id)}
                    disabled={actionLoading}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> Setujui
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRejectModal({ mode: 'single', id: item.id });
                      setRejectReason('');
                    }}
                    disabled={actionLoading}
                    className="px-3.5 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 font-bold text-xs inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" /> Tolak
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Detail Pendaftar */}
      {detail && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="applicant-detail-title"
            className="bg-white rounded-2xl p-6 max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 id="applicant-detail-title" className="text-lg font-extrabold text-[#0F1E36]">
                  {detail.fullName}
                </h2>
                <p className="text-xs text-slate-500">@{detail.username} · {detail.email}</p>
              </div>
              <button
                type="button"
                aria-label="Tutup detail"
                onClick={() => setDetail(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-slate-400">Tipe & Angkatan</dt>
                <dd className="font-semibold text-slate-800">
                  {detail.memberType === 'alumni' ? 'Alumni' : 'Mahasiswa Aktif'} · {detail.cohortYear}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">WhatsApp</dt>
                <dd className="font-semibold text-slate-800">{detail.whatsapp}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Perguruan Tinggi</dt>
                <dd className="font-semibold text-slate-800">
                  {detail.universityName}{detail.universityOther ? ` (${detail.universityOther})` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Program Studi</dt>
                <dd className="font-semibold text-slate-800">
                  {detail.studyProgramDegree ? `${detail.studyProgramDegree} ` : ''}{detail.studyProgramName}
                  {detail.studyProgramOther ? ` (${detail.studyProgramOther})` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Asal Pacitan</dt>
                <dd className="font-semibold text-slate-800">
                  Kec. {detail.districtName}, {detail.villageName}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Sisa Auto-Approve</dt>
                <dd className="font-semibold text-amber-700">{formatRemaining(detail.timeRemainingMs)}</dd>
              </div>
            </dl>

            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-1">
              <div className="font-bold text-amber-900 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" /> Alamat Detail (Tercatat di Audit Log)
              </div>
              <p className="text-amber-900">{detail.addressDetail || '-'}</p>
            </div>

            {detail.alumni && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                <div className="font-bold text-slate-800">Informasi Alumni</div>
                <p className="text-slate-600">
                  Lulus {detail.alumni.graduationYear ?? '-'} · Status: {detail.alumni.currentStatus ?? '-'} ·{' '}
                  {detail.alumni.jobTitle ?? '-'} di {detail.alumni.organization ?? '-'} ({detail.alumni.workCity ?? '-'})
                </p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => void handleApprove(detail.id)}
                disabled={actionLoading}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
              >
                Setujui
              </button>
              <button
                type="button"
                onClick={() => {
                  setRejectModal({ mode: 'single', id: detail.id });
                  setRejectReason('');
                }}
                disabled={actionLoading}
                className="px-4 py-2 rounded-xl border border-rose-200 text-rose-700 text-xs font-bold"
              >
                Tolak
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Alasan Penolakan (Tunggal / Massal) */}
      {rejectModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleRejectSubmit}
            role="dialog"
            aria-modal="true"
            aria-labelledby="reject-modal-title"
            className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4"
          >
            <h2 id="reject-modal-title" className="text-lg font-bold text-slate-900">
              {rejectModal.mode === 'bulk'
                ? `Tolak ${selectedIds.length} Pendaftar Terpilih`
                : 'Alasan Penolakan Pendaftar'}
            </h2>
            <p className="text-xs text-slate-600">
              Alasan wajib diisi (minimal 3 karakter). Pendaftar dapat memperbaiki datanya lalu mengajukan ulang.
            </p>
            <div>
              <label htmlFor="reject-reason" className="sr-only">Alasan penolakan</label>
              <textarea
                id="reject-reason"
                rows={3}
                required
                minLength={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Contoh: Mohon lengkapi nama program studi dan kecamatan asal di Pacitan."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={actionLoading || rejectReason.trim().length < 3}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {actionLoading ? 'Memproses...' : 'Konfirmasi Tolak'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Konfirmasi Setujui Massal */}
      <ConfirmDialog
        open={confirmBulkApprove}
        title={`Setujui ${selectedIds.length} Pendaftar?`}
        description="Pendaftar terpilih akan langsung berstatus aktif dan mendapat akses direktori anggota KAPPAMA."
        confirmLabel="Ya, Setujui Semua"
        busy={actionLoading}
        onCancel={() => setConfirmBulkApprove(false)}
        onConfirm={() => void handleBulkApprove()}
      />
    </div>
  );
}
