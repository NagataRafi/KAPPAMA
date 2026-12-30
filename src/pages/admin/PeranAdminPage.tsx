import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { useAppAuth } from '../../components/auth/AuthContext';
import { getAdminUsers, updateUserRole, type AdminUserItem } from '../../services/admin-api';
import { ConfirmDialog, FormMessage } from '../../components/admin/AdminForm';
import { LoadingSkeleton } from '../../components/common/LoadingSkeleton';
import { EmptyState } from '../../components/common/EmptyState';

const ROLE_LABELS: Record<AdminUserItem['role'], string> = {
  member: 'Anggota',
  content_admin: 'Admin Konten',
  super_admin: 'Super Admin',
};

const ROLE_BADGE: Record<AdminUserItem['role'], string> = {
  super_admin: 'bg-[#0F1E36] text-amber-300',
  content_admin: 'bg-amber-100 text-amber-900',
  member: 'bg-slate-100 text-slate-700',
};

export function PeranAdminPage() {
  const { token } = useAppAuth();
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [superAdminCount, setSuperAdminCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [pendingChange, setPendingChange] = useState<{
    user: AdminUserItem;
    nextRole: AdminUserItem['role'];
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminUsers(
        { search: search.trim() || undefined, role: roleFilter },
        token
      );
      setUsers(res.data);
      setSuperAdminCount(res.meta.superAdminCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar pengguna.');
    } finally {
      setLoading(false);
    }
  }, [token, search, roleFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const confirmUpdate = async () => {
    if (!pendingChange) return;
    setBusy(true);
    setMessage(null);
    try {
      await updateUserRole(pendingChange.user.id, pendingChange.nextRole, token);
      setMessage({
        text: `Peran ${pendingChange.user.fullName || pendingChange.user.email} diubah menjadi ${ROLE_LABELS[pendingChange.nextRole]}.`,
        type: 'success',
      });
      setPendingChange(null);
      await load();
    } catch (err) {
      setMessage({
        text: err instanceof Error ? err.message : 'Gagal mengubah peran pengguna.',
        type: 'error',
      });
      setPendingChange(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 max-w-5xl">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl font-extrabold text-[#0F1E36]">Manajemen Peran Pengguna</h1>
          <p className="text-xs text-slate-600">
            Khusus Super Admin. Minimal harus ada 1 Super Admin aktif setiap saat (saat ini: <strong>{superAdminCount}</strong>).
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Segarkan
        </button>
      </header>

      <FormMessage message={message} />

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" aria-hidden="true" />
          <label htmlFor="role-search" className="sr-only">Cari pengguna</label>
          <input
            id="role-search"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, username, atau email..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#D97706]"
          />
        </div>
        <div>
          <label htmlFor="role-filter" className="sr-only">Filter peran</label>
          <select
            id="role-filter"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
          >
            <option value="all">Semua Peran</option>
            <option value="super_admin">Super Admin</option>
            <option value="content_admin">Admin Konten</option>
            <option value="member">Anggota</option>
          </select>
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton type="card" count={2} />
      ) : error ? (
        <div role="alert" className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-6 space-y-3">
          <p className="text-xs font-semibold">{error}</p>
          <button type="button" onClick={load} className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold">
            Coba Lagi
          </button>
        </div>
      ) : users.length === 0 ? (
        <EmptyState
          title="Pengguna Tidak Ditemukan"
          description="Tidak ada akun yang cocok dengan filter pencarian."
          icon={ShieldCheck}
        />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Daftar peran pengguna KAPPAMA</caption>
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">Pengguna</th>
                  <th scope="col" className="px-4 py-3 font-bold">Status Profil</th>
                  <th scope="col" className="px-4 py-3 font-bold">Peran Saat Ini</th>
                  <th scope="col" className="px-4 py-3 font-bold text-right">Ubah Peran</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const isLastSuper = u.role === 'super_admin' && superAdminCount <= 1;
                  return (
                    <tr key={u.id}>
                      <td className="px-4 py-3">
                        <div className="font-bold text-[#0F1E36]">{u.fullName || '(Belum onboarding)'}</div>
                        <div className="text-[11px] text-slate-500">
                          {u.username ? `@${u.username} · ` : ''}{u.email}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 capitalize">{u.memberStatus}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${ROLE_BADGE[u.role]}`}>
                          {ROLE_LABELS[u.role]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <label htmlFor={`role-${u.id}`} className="sr-only">
                          Pilih peran untuk {u.fullName || u.email}
                        </label>
                        <select
                          id={`role-${u.id}`}
                          value={u.role}
                          disabled={isLastSuper}
                          title={isLastSuper ? 'Super Admin terakhir tidak boleh diturunkan.' : undefined}
                          onChange={(e) => {
                            const nextRole = e.target.value as AdminUserItem['role'];
                            if (nextRole !== u.role) {
                              setPendingChange({ user: u, nextRole });
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold disabled:bg-slate-100 disabled:text-slate-400"
                        >
                          <option value="member">Anggota</option>
                          <option value="content_admin">Admin Konten</option>
                          <option value="super_admin">Super Admin</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingChange)}
        title="Konfirmasi Perubahan Peran"
        description={
          pendingChange
            ? `Ubah peran ${pendingChange.user.fullName || pendingChange.user.email} dari ${ROLE_LABELS[pendingChange.user.role]} menjadi ${ROLE_LABELS[pendingChange.nextRole]}? Perubahan dicatat pada audit log.`
            : ''
        }
        confirmLabel="Ya, Ubah Peran"
        busy={busy}
        onCancel={() => setPendingChange(null)}
        onConfirm={() => void confirmUpdate()}
      />
    </div>
  );
}
