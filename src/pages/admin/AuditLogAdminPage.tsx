import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, ScrollText } from 'lucide-react';
import { useAppAuth } from '../../components/auth/AuthContext';
import { getAdminAuditLogs, type AuditLogItem } from '../../services/admin-api';
import { LoadingSkeleton } from '../../components/common/LoadingSkeleton';
import { EmptyState } from '../../components/common/EmptyState';

export function AuditLogAdminPage() {
  const { token } = useAppAuth();
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 25, count: 0, total: 0 });
  const [availableActions, setAvailableActions] = useState<string[]>([]);
  const [availableActors, setAvailableActors] = useState<Array<{ id: string; label: string; role: string }>>([]);

  const [actorId, setActorId] = useState('');
  const [action, setAction] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMeta((prev) => (prev.page === 1 ? prev : { ...prev, page: 1 }));
  }, [actorId, action, dateFrom, dateTo]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminAuditLogs(
        {
          actorId: actorId || undefined,
          action: action || undefined,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          page: meta.page,
          limit: meta.limit,
        },
        token
      );
      setLogs(res.data);
      setMeta(res.meta);
      setAvailableActions(res.filters.actions);
      setAvailableActors(res.filters.actors);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat audit log.');
    } finally {
      setLoading(false);
    }
  }, [token, actorId, action, dateFrom, dateTo, meta.page, meta.limit]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(meta.total / meta.limit));

  return (
    <div className="space-y-5 max-w-6xl">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-xl font-extrabold text-[#0F1E36]">Audit Log Sistem (Baca-Saja)</h1>
          <p className="text-xs text-slate-600">
            Khusus Super Admin. Catatan permanen aktivitas sensitif pengurus tanpa menyimpan nilai data pribadi mentah.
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

      {/* Filters */}
      <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label htmlFor="audit-actor" className="block text-[11px] font-bold text-slate-600 mb-1">Aktor</label>
          <select
            id="audit-actor"
            value={actorId}
            onChange={(e) => setActorId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
          >
            <option value="">Semua Aktor</option>
            {availableActors.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label} ({a.role})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="audit-action" className="block text-[11px] font-bold text-slate-600 mb-1">Aksi</label>
          <select
            id="audit-action"
            value={action}
            onChange={(e) => setAction(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
          >
            <option value="">Semua Aksi</option>
            {availableActions.map((act) => (
              <option key={act} value={act}>{act}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="audit-from" className="block text-[11px] font-bold text-slate-600 mb-1">Dari Tanggal</label>
          <input
            id="audit-from"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
          />
        </div>
        <div>
          <label htmlFor="audit-to" className="block text-[11px] font-bold text-slate-600 mb-1">Sampai Tanggal</label>
          <input
            id="audit-to"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
          />
        </div>
      </section>

      {loading ? (
        <LoadingSkeleton type="card" count={3} />
      ) : error ? (
        <div role="alert" className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-6 space-y-3">
          <p className="text-xs font-semibold">{error}</p>
          <button type="button" onClick={load} className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold">
            Coba Lagi
          </button>
        </div>
      ) : logs.length === 0 ? (
        <EmptyState
          title="Belum Ada Catatan Audit"
          description="Tidak ada aktivitas yang cocok dengan filter yang dipilih."
          icon={ScrollText}
        />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Catatan audit log sistem KAPPAMA</caption>
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">Waktu</th>
                  <th scope="col" className="px-4 py-3 font-bold">Aktor</th>
                  <th scope="col" className="px-4 py-3 font-bold">Aksi</th>
                  <th scope="col" className="px-4 py-3 font-bold">Entitas</th>
                  <th scope="col" className="px-4 py-3 font-bold">Metadata Aman</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((row) => (
                  <tr key={row.id} className="align-top">
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {new Date(row.createdAt).toLocaleString('id-ID', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#0F1E36]">{row.actorLabel}</div>
                      <div className="text-[10px] text-slate-500 uppercase">{row.actorRole}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 font-mono text-[11px] font-bold text-[#0F1E36]">
                        {row.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <div>{row.entity}</div>
                      {row.entityId && (
                        <div className="font-mono text-[10px] text-slate-400">{row.entityId.slice(0, 8)}…</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <code className="block max-w-xs break-all text-[11px] text-slate-600 bg-slate-50 px-2 py-1 rounded">
                        {JSON.stringify(row.metadata)}
                      </code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Menampilkan {logs.length} dari {meta.total} entri (Halaman {meta.page}/{totalPages})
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
    </div>
  );
}
