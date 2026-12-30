import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  BarChart3,
  CalendarDays,
  Clock,
  FileText,
  GraduationCap,
  Images,
  RefreshCw,
  Table2,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAppAuth } from '../../components/auth/AuthContext';
import { getContentSummary, type ContentSummary } from '../../services/content-api';
import { getAdminStats, type AdminStatsData } from '../../services/admin-api';
import { LoadingSkeleton } from '../../components/common/LoadingSkeleton';

interface BarRow {
  label: string;
  value: number;
  sublabel?: string;
}

function AccessibleStatChart({
  title,
  caption,
  rows,
  emptyText,
  barColor = 'bg-[#0F1E36]',
}: {
  title: string;
  caption: string;
  rows: BarRow[];
  emptyText: string;
  barColor?: string;
}) {
  const [showTable, setShowTable] = useState(false);
  const maxVal = Math.max(1, ...rows.map((r) => r.value));
  const total = rows.reduce((sum, r) => sum + r.value, 0);

  return (
    <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#0F1E36]">{title}</h3>
          <p className="text-[11px] text-slate-500">{caption}</p>
        </div>
        {rows.length > 0 && (
          <button
            type="button"
            onClick={() => setShowTable((prev) => !prev)}
            aria-pressed={showTable}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
          >
            {showTable ? (
              <>
                <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" /> Lihat Grafik
              </>
            ) : (
              <>
                <Table2 className="w-3.5 h-3.5" aria-hidden="true" /> Tabel Alternatif
              </>
            )}
          </button>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="text-xs text-slate-500 py-4 text-center">{emptyText}</p>
      ) : showTable ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">{title}</caption>
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th scope="col" className="px-3 py-2 font-bold">Kategori</th>
                <th scope="col" className="px-3 py-2 font-bold text-right">Jumlah</th>
                <th scope="col" className="px-3 py-2 font-bold text-right">Persentase</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.label}>
                  <td className="px-3 py-2 font-medium text-slate-800">
                    {r.label}
                    {r.sublabel && <span className="block text-[10px] text-slate-500">{r.sublabel}</span>}
                  </td>
                  <td className="px-3 py-2 text-right font-bold text-[#0F1E36]">{r.value}</td>
                  <td className="px-3 py-2 text-right text-slate-600">
                    {total > 0 ? `${Math.round((r.value / total) * 100)}%` : '0%'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          role="img"
          aria-label={`Grafik ${title}: ${rows.map((r) => `${r.label} ${r.value}`).join(', ')}`}
          className="space-y-2.5"
        >
          {rows.map((r) => {
            const pct = Math.max(r.value > 0 ? 4 : 0, Math.round((r.value / maxVal) * 100));
            return (
              <div key={r.label} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-700 truncate" title={r.label}>
                    {r.label}
                    {r.sublabel && <span className="text-[11px] font-normal text-slate-500"> · {r.sublabel}</span>}
                  </span>
                  <span className="font-bold text-[#0F1E36] shrink-0">{r.value}</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${barColor} transition-all`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
          {/* Tabel pembaca layar tetap tersedia bagi pengguna screen reader saat mode grafik aktif */}
          <table className="sr-only">
            <caption>{title}</caption>
            <thead>
              <tr>
                <th>Kategori</th>
                <th>Jumlah</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label}>
                  <td>{r.label}</td>
                  <td>{r.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function AdminDashboardPage() {
  const { token, role } = useAppAuth();
  const isSuperAdmin = role === 'super_admin';

  const [summary, setSummary] = useState<ContentSummary | null>(null);
  const [stats, setStats] = useState<AdminStatsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [summaryRes, statsRes] = await Promise.all([
        getContentSummary(token),
        isSuperAdmin ? getAdminStats(token) : Promise.resolve(null),
      ]);
      setSummary(summaryRes.data);
      setStats(statsRes?.data ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat ringkasan.');
    } finally {
      setLoading(false);
    }
  }, [token, isSuperAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  const cards = summary
    ? [
        {
          label: 'Pendaftar Menunggu Persetujuan',
          value: stats ? stats.totals.pending : summary.pendingMembers,
          to: '/admin/persetujuan',
          icon: Clock,
          accent: 'text-amber-600 bg-amber-50',
        },
        ...(stats
          ? [
              {
                label: 'Mahasiswa Aktif Terverifikasi',
                value: stats.totals.activeStudents,
                to: '/admin/anggota',
                icon: UserCheck,
                accent: 'text-emerald-700 bg-emerald-50',
              },
              {
                label: 'Alumni Terverifikasi',
                value: stats.totals.alumni,
                to: '/admin/anggota',
                icon: GraduationCap,
                accent: 'text-[#D97706] bg-amber-50',
              },
            ]
          : []),
        {
          label: 'Program Kerja Terbit',
          value: summary.publishedPrograms,
          to: '/admin/program-kerja',
          icon: CalendarDays,
          accent: 'text-emerald-600 bg-emerald-50',
        },
        {
          label: 'Program Kerja Draf',
          value: summary.draftPrograms,
          to: '/admin/program-kerja',
          icon: CalendarDays,
          accent: 'text-slate-600 bg-slate-100',
        },
        {
          label: 'Album Galeri Terbit',
          value: summary.publishedAlbums,
          to: '/admin/galeri',
          icon: Images,
          accent: 'text-emerald-600 bg-emerald-50',
        },
        {
          label: 'Album Galeri Draf',
          value: summary.draftAlbums,
          to: '/admin/galeri',
          icon: Images,
          accent: 'text-slate-600 bg-slate-100',
        },
        {
          label: 'Periode Kepengurusan',
          value: summary.periods,
          to: '/admin/struktur',
          icon: Users,
          accent: 'text-[#0F1E36] bg-slate-100',
        },
        {
          label: 'Dokumen AD/ART',
          value: summary.bylaws,
          to: '/admin/ad-art',
          icon: FileText,
          accent: 'text-[#0F1E36] bg-slate-100',
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <header className="bg-[#0F1E36] text-white rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold">
            {isSuperAdmin ? 'Dashboard Statistik & Pengurus' : 'Dashboard Pengurus'}
          </h1>
          <p className="text-slate-300 text-xs sm:text-sm">
            {isSuperAdmin
              ? 'Statistik agregat keanggotaan, persetujuan, dan ringkasan konten organisasi.'
              : 'Ringkasan tugas konten dan pendaftaran.'}{' '}
            Masuk sebagai {isSuperAdmin ? 'Super Admin' : 'Admin Konten'}.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Segarkan
        </button>
      </header>

      {loading ? (
        <LoadingSkeleton type="card" count={4} />
      ) : error ? (
        <div role="alert" className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-6 space-y-3">
          <p className="text-sm font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4" aria-hidden="true" /> {error}
          </p>
          <button
            type="button"
            onClick={load}
            className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold"
          >
            Coba Lagi
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {cards.map((card) => (
              <Link
                key={card.label}
                to={card.to}
                className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm hover:shadow-md transition-shadow flex items-start gap-4"
              >
                <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${card.accent}`}>
                  <card.icon className="w-5 h-5" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-2xl font-extrabold text-[#0F1E36]">{card.value}</span>
                  <span className="block text-xs text-slate-600 font-semibold">{card.label}</span>
                </span>
              </Link>
            ))}
          </div>

          {isSuperAdmin && stats && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div>
                  <h2 className="text-base font-extrabold text-[#0F1E36]">Statistik Keanggotaan</h2>
                  <p className="text-xs text-slate-600">
                    Total profil: {stats.totals.totalProfiles} (Ditolak: {stats.totals.rejected} · Ditangguhkan: {stats.totals.suspended})
                  </p>
                </div>
                <Link
                  to="/admin/ekspor"
                  className="px-3.5 py-2 rounded-xl bg-[#0F1E36] text-white text-xs font-bold hover:bg-slate-800"
                >
                  Ekspor CSV / Excel
                </Link>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <AccessibleStatChart
                  title="Mahasiswa Aktif vs Alumni"
                  caption="Perbandingan anggota aktif (status active)"
                  barColor="bg-[#D97706]"
                  emptyText="Belum ada anggota aktif."
                  rows={[
                    { label: 'Mahasiswa Aktif', value: stats.totals.activeStudents },
                    { label: 'Alumni', value: stats.totals.alumni },
                    { label: 'Menunggu Persetujuan', value: stats.totals.pending },
                  ]}
                />

                <AccessibleStatChart
                  title="Tren Pendaftar per Bulan"
                  caption="Jumlah pengajuan onboarding 12 bulan terakhir"
                  barColor="bg-emerald-600"
                  emptyText="Belum ada pendaftar dalam 12 bulan terakhir."
                  rows={stats.monthlyRegistrations.map((m) => ({
                    label: m.month,
                    value: m.count,
                  }))}
                />

                <AccessibleStatChart
                  title="Sebaran per Perguruan Tinggi"
                  caption="Anggota terverifikasi berdasarkan kampus di Malang"
                  barColor="bg-[#0F1E36]"
                  emptyText="Belum ada data sebaran kampus."
                  rows={stats.byUniversity.map((u) => ({
                    label: u.abbreviation ? `${u.name} (${u.abbreviation})` : u.name,
                    value: u.count,
                  }))}
                />

                <AccessibleStatChart
                  title="Sebaran per Angkatan"
                  caption="Tahun masuk kuliah anggota aktif dan alumni"
                  barColor="bg-sky-700"
                  emptyText="Belum ada data angkatan."
                  rows={stats.byCohort.map((c) => ({
                    label: `Angkatan ${c.year}`,
                    sublabel: `${c.activeCount} aktif · ${c.alumniCount} alumni`,
                    value: c.count,
                  }))}
                />

                <div className="lg:col-span-2">
                  <AccessibleStatChart
                    title="Sebaran per Kecamatan Pacitan"
                    caption="Seluruh 12 kecamatan resmi Kabupaten Pacitan"
                    barColor="bg-amber-600"
                    emptyText="Belum ada data sebaran kecamatan."
                    rows={stats.byDistrict.map((d) => ({
                      label: `Kec. ${d.name}`,
                      value: d.count,
                    }))}
                  />
                </div>
              </div>
            </div>
          )}
        </>
      )}

      <section className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
        <h2 className="font-bold text-sm text-[#0F1E36] mb-3">Aksi Cepat</h2>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/persetujuan" className="px-4 py-2 rounded-xl bg-[#D97706] text-white text-xs font-bold">
            Tinjau Antrean Persetujuan
          </Link>
          <Link to="/admin/anggota" className="px-4 py-2 rounded-xl bg-[#0F1E36] text-white text-xs font-bold">
            Kelola Anggota
          </Link>
          <Link to="/admin/program-kerja/baru" className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700">
            Tambah Program Kerja
          </Link>
          <Link to="/admin/galeri/baru" className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700">
            Tambah Album Galeri
          </Link>
          {isSuperAdmin && (
            <Link to="/admin/audit-log" className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700">
              Lihat Audit Log
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
