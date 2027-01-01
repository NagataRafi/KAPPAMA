import { useEffect } from 'react';

export const SITE_URL = 'https://kappama.byngt.my.id';
export const SITE_NAME = 'KAPPAMA';

export interface PageMeta {
  title: string;
  description: string;
  canonicalPath?: string;
  noindex?: boolean;
}

const DEFAULT_META: PageMeta = {
  title: 'KAPPAMA — Keluarga Pelajar Pacitan di Malang',
  description:
    'Website resmi KAPPAMA (Keluarga Pelajar Pacitan di Malang): profil organisasi, program kerja, galeri kegiatan, serta jejaring anggota dan alumni.',
  canonicalPath: '/',
};

/** Metadata SEO untuk seluruh rute publik statis di App.tsx. */
export const PUBLIC_ROUTE_META: Record<string, PageMeta> = {
  '/': DEFAULT_META,
  '/profil': {
    title: 'Tentang KAPPAMA — Keluarga Pelajar Pacitan di Malang',
    description:
      'Mengenal KAPPAMA, organisasi mahasiswa daerah yang mewadahi pelajar dan mahasiswa asal Pacitan, Jawa Timur, yang menempuh studi di Kota Malang.',
    canonicalPath: '/profil',
  },
  '/profil/visi-misi': {
    title: 'Visi & Misi — KAPPAMA',
    description:
      'Visi dan misi KAPPAMA dalam mempererat persaudaraan, mengembangkan potensi mahasiswa, membangun jejaring alumni, dan berkontribusi bagi Kabupaten Pacitan.',
    canonicalPath: '/profil/visi-misi',
  },
  '/profil/struktur': {
    title: 'Struktur Organisasi — KAPPAMA',
    description:
      'Susunan kepengurusan KAPPAMA per periode: Pembina, Penasihat, Ketua Umum, dan Wakil Ketua Umum Keluarga Pelajar Pacitan di Malang.',
    canonicalPath: '/profil/struktur',
  },
  '/profil/ad-art': {
    title: 'AD/ART Organisasi — KAPPAMA',
    description:
      'Dokumen resmi Anggaran Dasar dan Anggaran Rumah Tangga (AD/ART) KAPPAMA yang dapat dibaca langsung maupun diunduh beserta arsip riwayat versi.',
    canonicalPath: '/profil/ad-art',
  },
  '/program-kerja': {
    title: 'Program Kerja — KAPPAMA',
    description:
      'Daftar program kerja, kegiatan sosial, pengabdian masyarakat, dan kolaborasi kampus mahasiswa Pacitan di Malang bersama KAPPAMA.',
    canonicalPath: '/program-kerja',
  },
  '/galeri': {
    title: 'Galeri Kegiatan — KAPPAMA',
    description:
      'Dokumentasi album foto dan video kegiatan Keluarga Pelajar Pacitan di Malang (KAPPAMA) per tahun dan program kerja.',
    canonicalPath: '/galeri',
  },
  '/daftar': {
    title: 'Pendaftaran Anggota — KAPPAMA',
    description:
      'Syarat dan alur pendaftaran resmi anggota aktif serta alumni KAPPAMA bagi pelajar dan mahasiswa asal 12 kecamatan di Kabupaten Pacitan yang berkuliah di Malang.',
    canonicalPath: '/daftar',
  },
  '/kebijakan-privasi': {
    title: 'Kebijakan Privasi — KAPPAMA',
    description:
      'Kebijakan privasi dan pelindungan data pribadi anggota KAPPAMA sesuai prinsip UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP).',
    canonicalPath: '/kebijakan-privasi',
  },
  '/syarat-penggunaan': {
    title: 'Syarat Penggunaan — KAPPAMA',
    description:
      'Ketentuan dan syarat penggunaan website resmi, direktori anggota, serta layanan digital KAPPAMA (Keluarga Pelajar Pacitan di Malang).',
    canonicalPath: '/syarat-penggunaan',
  },
};

const PRIVATE_PREFIXES = ['/admin', '/anggota', '/profil-saya', '/onboarding', '/status'];

export function resolveRouteMeta(pathname: string): PageMeta {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : '/';

  if (PUBLIC_ROUTE_META[normalized]) {
    return PUBLIC_ROUTE_META[normalized];
  }

  if (normalized.startsWith('/program-kerja/')) {
    return {
      title: 'Detail Program Kerja — KAPPAMA',
      description:
        'Detail kegiatan, dokumentasi foto, dan video program kerja KAPPAMA (Keluarga Pelajar Pacitan di Malang).',
      canonicalPath: normalized,
    };
  }

  if (normalized.startsWith('/galeri/')) {
    return {
      title: 'Detail Album Galeri — KAPPAMA',
      description:
        'Album dokumentasi foto dan video kegiatan KAPPAMA (Keluarga Pelajar Pacitan di Malang).',
      canonicalPath: normalized,
    };
  }

  if (PRIVATE_PREFIXES.some((prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`))) {
    return {
      title: normalized.startsWith('/admin')
        ? 'Panel Pengurus — KAPPAMA'
        : normalized.startsWith('/anggota')
          ? 'Direktori Anggota — KAPPAMA'
          : 'Area Anggota — KAPPAMA',
      description: 'Halaman internal khusus anggota dan pengurus KAPPAMA.',
      noindex: true,
    };
  }

  return {
    title: 'Halaman Tidak Ditemukan — KAPPAMA',
    description: 'Halaman yang Anda cari tidak tersedia di website KAPPAMA.',
    noindex: true,
  };
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string | null) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!href) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function applyDocumentMeta(meta: PageMeta) {
  document.title = meta.title;
  upsertMeta('name', 'description', meta.description);
  upsertMeta('name', 'robots', meta.noindex ? 'noindex, nofollow' : 'index, follow');
  upsertMeta('property', 'og:title', meta.title);
  upsertMeta('property', 'og:description', meta.description);
  upsertMeta('name', 'twitter:title', meta.title);
  upsertMeta('name', 'twitter:description', meta.description);

  const canonicalUrl = !meta.noindex && meta.canonicalPath ? `${SITE_URL}${meta.canonicalPath}` : null;
  upsertCanonical(canonicalUrl);
  if (canonicalUrl) {
    upsertMeta('property', 'og:url', canonicalUrl);
  }
}

export function usePageMeta(meta: PageMeta | null) {
  const title = meta?.title;
  const description = meta?.description;
  const canonicalPath = meta?.canonicalPath;
  const noindex = meta?.noindex;

  useEffect(() => {
    if (!title || !description) return;
    applyDocumentMeta({ title, description, canonicalPath, noindex });
  }, [title, description, canonicalPath, noindex]);
}
