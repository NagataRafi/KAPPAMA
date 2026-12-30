import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAppAuth } from '../auth/AuthContext';

export function SuperAdminGuard({ children }: { children: ReactNode }) {
  const { role } = useAppAuth();

  if (role !== 'super_admin') {
    return (
      <div className="max-w-md mx-auto py-12 text-center">
        <div className="bg-white rounded-2xl p-8 border border-slate-100 shadow-sm space-y-3">
          <ShieldAlert className="w-11 h-11 text-rose-500 mx-auto" aria-hidden="true" />
          <h1 className="text-lg font-bold text-slate-900">Akses Khusus Super Admin</h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Halaman ini hanya dapat diakses oleh Super Admin KAPPAMA. Permintaan ke server dari peran lain juga ditolak otomatis.
          </p>
          <Link
            to="/admin"
            className="inline-block px-4 py-2 rounded-xl bg-[#0F1E36] text-white text-xs font-bold hover:bg-slate-800"
          >
            Kembali ke Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
