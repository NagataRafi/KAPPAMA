import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Clock,
  CalendarDays,
  Images,
  Building2,
  Users,
  UserCog,
  ShieldCheck,
  Database,
  Download,
  ScrollText,
  FileText,
  Upload,
  Menu,
  X,
  ShieldAlert,
  ArrowLeft,
} from 'lucide-react';
import { useAppAuth } from '../auth/AuthContext';
import { LoadingSkeleton } from '../common/LoadingSkeleton';

interface MenuItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  superAdminOnly?: boolean;
}

const SHARED_MENU: MenuItem[] = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/persetujuan', label: 'Persetujuan Anggota', icon: Clock },
  { to: '/admin/anggota', label: 'Manajemen Anggota', icon: UserCog },
  { to: '/admin/impor', label: 'Impor Anggota', icon: Upload },
  { to: '/admin/program-kerja', label: 'Program Kerja', icon: CalendarDays },
  { to: '/admin/galeri', label: 'Galeri & Album', icon: Images },
  { to: '/admin/profil-organisasi', label: 'Profil Organisasi', icon: Building2 },
  { to: '/admin/struktur', label: 'Struktur & Periode', icon: Users },
  { to: '/admin/ad-art', label: 'AD/ART', icon: FileText },
];

const SUPER_ADMIN_MENU: MenuItem[] = [
  { to: '/admin/peran', label: 'Manajemen Peran', icon: ShieldCheck, superAdminOnly: true },
  { to: '/admin/master-data', label: 'Master Data', icon: Database, superAdminOnly: true },
  { to: '/admin/ekspor', label: 'Ekspor Data', icon: Download, superAdminOnly: true },
  { to: '/admin/audit-log', label: 'Audit Log', icon: ScrollText, superAdminOnly: true },
];

const LABELS: Record<string, string> = {
  admin: 'Panel Pengurus',
  persetujuan: 'Persetujuan Anggota',
  anggota: 'Manajemen Anggota',
  impor: 'Impor Anggota',
  'program-kerja': 'Program Kerja',
  galeri: 'Galeri',
  'profil-organisasi': 'Profil Organisasi',
  struktur: 'Struktur & Periode',
  'ad-art': 'AD/ART',
  peran: 'Manajemen Peran',
  'master-data': 'Master Data',
  ekspor: 'Ekspor Data',
  'audit-log': 'Audit Log',
};

export function AdminLayout() {
  const { role, isLoadingProfile } = useAppAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const isAdmin = role === 'super_admin' || role === 'content_admin';
  const isSuperAdmin = role === 'super_admin';

  if (isLoadingProfile) {
    return (
      <div className="container mx-auto px-4 py-10 max-w-5xl">
        <LoadingSkeleton type="card" count={2} />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="container mx-auto max-w-md py-20 px-4 text-center">
        <div className="bg-white rounded-3xl p-8 border border-slate-100 shadow-sm space-y-3">
          <ShieldAlert className="w-12 h-12 text-rose-500 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">Akses Ditolak</h1>
          <p className="text-xs text-slate-600">
            Panel pengurus hanya dapat diakses oleh Admin Konten dan Super Admin KAPPAMA.
          </p>
          <Link to="/" className="inline-block text-xs font-bold text-[#D97706] hover:underline">
            Kembali ke beranda
          </Link>
        </div>
      </div>
    );
  }

  const segments = location.pathname.split('/').filter(Boolean);
  const crumbs = segments.map((segment, index) => ({
    label: LABELS[segment] ?? (segment.length > 20 ? 'Detail' : segment),
    to: `/${segments.slice(0, index + 1).join('/')}`,
  }));

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
      isActive
        ? 'bg-[#D97706] text-white shadow-sm'
        : 'text-slate-200 hover:bg-white/10 hover:text-white'
    }`;

  return (
    <div className="bg-[#F8FAFC] min-h-screen">
      {/* Header mobile */}
      <div className="lg:hidden bg-[#0F1E36] text-white px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 shrink-0 rounded-lg bg-white p-0.5 flex items-center justify-center shadow-sm">
            <img
              src="/logo-kappama-emblem.webp"
              alt="Logo KAPPAMA"
              width="32"
              height="32"
              className="w-full h-full object-contain"
            />
          </div>
          <span className="font-bold text-sm truncate">Panel Pengurus KAPPAMA</span>
        </div>
        <button
          type="button"
          onClick={() => setMenuOpen((open) => !open)}
          aria-label={menuOpen ? 'Tutup menu pengurus' : 'Buka menu pengurus'}
          aria-expanded={menuOpen}
          className="p-2 rounded-lg bg-white/10 hover:bg-white/20"
        >
          {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      <div className="flex">
        {/* Sidebar */}
        <aside
          className={`${
            menuOpen ? 'block' : 'hidden'
          } lg:block w-full lg:w-64 shrink-0 bg-[#0F1E36] text-white lg:min-h-[calc(100vh-5rem)]`}
        >
          <div className="hidden lg:flex items-center gap-3 px-5 py-6 border-b border-slate-700/60">
            <div className="w-10 h-10 shrink-0 rounded-xl bg-white p-1 flex items-center justify-center shadow-sm">
              <img
                src="/logo-kappama-emblem.webp"
                alt="Logo KAPPAMA"
                width="40"
                height="40"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <span className="block text-[11px] uppercase tracking-widest text-amber-400 font-extrabold">
                {isSuperAdmin ? 'Super Admin' : 'Admin Konten'}
              </span>
              <span className="block text-lg font-extrabold leading-tight">KAPPAMA</span>
            </div>
          </div>
          <nav aria-label="Navigasi panel pengurus" className="p-3 space-y-1">
            {SHARED_MENU.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMenuOpen(false)}
                className={navLinkClass}
              >
                <item.icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            ))}

            {isSuperAdmin && (
              <div className="pt-3 mt-3 border-t border-slate-700/70 space-y-1">
                <span className="block px-3.5 py-1 text-[10px] font-extrabold uppercase tracking-widest text-amber-300/90">
                  Khusus Super Admin
                </span>
                {SUPER_ADMIN_MENU.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setMenuOpen(false)}
                    className={navLinkClass}
                  >
                    <item.icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </div>
            )}

            <Link
              to="/"
              className="flex items-center gap-2.5 px-3.5 py-2.5 mt-4 rounded-xl text-xs font-semibold text-slate-300 border border-slate-700/70 hover:bg-white/10"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Kembali ke Situs</span>
            </Link>
          </nav>
        </aside>

        {/* Konten */}
        <div className="flex-1 min-w-0">
          <div className="px-4 sm:px-8 pt-6">
            <nav aria-label="Breadcrumb" className="text-xs text-slate-500">
              <ol className="flex flex-wrap items-center gap-1.5">
                {crumbs.map((crumb, index) => (
                  <li key={crumb.to} className="flex items-center gap-1.5">
                    {index > 0 && <span aria-hidden="true">/</span>}
                    {index === crumbs.length - 1 ? (
                      <span aria-current="page" className="font-semibold text-slate-700">
                        {crumb.label}
                      </span>
                    ) : (
                      <Link to={crumb.to} className="hover:text-[#D97706]">
                        {crumb.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ol>
            </nav>
          </div>
          <div className="px-4 sm:px-8 py-6">
            <Outlet />
          </div>
        </div>
      </div>
    </div>
  );
}
