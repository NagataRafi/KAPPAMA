import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { PUBLIC_ROUTE_META, SITE_URL, resolveRouteMeta } from './seo';

describe('SEO dasar: sitemap.xml, robots.txt, dan metadata rute', () => {
  const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
  const robotsPath = path.resolve(process.cwd(), 'public/robots.txt');

  it('public/sitemap.xml hanya memuat halaman publik di domain resmi tanpa rute privat/admin', () => {
    const xml = fs.readFileSync(sitemapPath, 'utf-8');
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');

    const locs = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1]);
    expect(locs.length).toBe(Object.keys(PUBLIC_ROUTE_META).length);

    for (const route of Object.keys(PUBLIC_ROUTE_META)) {
      expect(locs).toContain(`${SITE_URL}${route}`);
    }

    // Pastikan tidak ada rute admin, login, onboarding, status, atau direktori anggota
    for (const forbidden of ['/admin', '/login', '/onboarding', '/status', '/anggota', '/profil-saya']) {
      expect(xml).not.toContain(forbidden);
    }
  });

  it('public/robots.txt mencantumkan Sitemap resmi dan melarang indeks rute privat', () => {
    const txt = fs.readFileSync(robotsPath, 'utf-8');
    expect(txt).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`);
    expect(txt).toContain('Disallow: /admin');
    expect(txt).toContain('Disallow: /anggota');
    expect(txt).toContain('Disallow: /onboarding');
    expect(txt).toContain('Disallow: /profil-saya');
  });

  it('setiap halaman publik memiliki title & meta description yang sesuai dan dapat diindeks', () => {
    const titles = new Set<string>();
    for (const [route, meta] of Object.entries(PUBLIC_ROUTE_META)) {
      const resolved = resolveRouteMeta(route);
      expect(resolved.title.length, route).toBeGreaterThan(10);
      expect(resolved.description.length, route).toBeGreaterThan(50);
      expect(resolved.noindex, route).toBeFalsy();
      expect(resolved.canonicalPath, route).toBe(route);
      expect(titles.has(resolved.title), `duplikat title pada ${route}`).toBe(false);
      titles.add(resolved.title);
      expect(resolved).toEqual(meta);
    }

    // Rute detail publik dinamis tetap indexable
    expect(resolveRouteMeta('/program-kerja/bakti-sosial-2026').noindex).toBeFalsy();
    expect(resolveRouteMeta('/galeri/makrab-2026').noindex).toBeFalsy();
  });

  it('halaman privat, admin, dan 404 ditandai noindex', () => {
    const nonPublic = [
      '/admin',
      '/admin/anggota',
      '/admin/ekspor',
      '/onboarding',
      '/status',
      '/anggota',
      '/anggota/bagas_pacitan',
      '/profil-saya',
      '/halaman-tidak-ada',
    ];
    for (const route of nonPublic) {
      expect(resolveRouteMeta(route).noindex, route).toBe(true);
    }
  });
});
