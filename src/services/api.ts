/**
 * API Client untuk KAPPAMA Frontend
 */

const API_BASE = '/api';

// Provider token dipasang AuthContext setelah Clerk siap (isLoaded && isSignedIn).
// Setiap permintaan memakai token segar (skipCache) agar token kedaluwarsa tidak
// lagi memicu "Silakan login" palsu.
let tokenProvider: (() => Promise<string | null>) | null = null;

export function setApiTokenProvider(provider: (() => Promise<string | null>) | null): void {
  tokenProvider = provider;
}

async function resolveToken(explicit?: string | null): Promise<string | null> {
  if (tokenProvider) {
    try {
      const fresh = await tokenProvider();
      if (fresh) return fresh;
    } catch {
      // Clerk belum siap; pakai token eksplisit bila ada.
    }
  }
  return explicit ?? null;
}

function sendRequest(endpoint: string, options: RequestInit, token: string | null) {
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  return fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });
}

export class ApiError extends Error {
  code?: string;
  status: number;
  details?: unknown;

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function friendlyHttpError(status: number, fallback: string): string {
  if (status >= 500) return 'Terjadi gangguan pada server. Silakan coba beberapa saat lagi.';
  if (status === 401) return 'Sesi login tidak valid atau telah berakhir. Silakan login ulang.';
  if (status === 403) return 'Anda tidak memiliki akses untuk melakukan tindakan ini.';
  if (status === 404) return 'Data yang diminta tidak ditemukan.';
  if (status === 429) return 'Terlalu banyak permintaan. Silakan tunggu sebentar lalu coba lagi.';
  return fallback;
}

export async function fetchApi<T>(
  endpoint: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  let bearer = await resolveToken(token);
  let response = await sendRequest(endpoint, options, bearer);

  // Token bisa kedaluwarsa di tengah sesi. Ambil token baru sekali, lalu ulangi.
  if (response.status === 401) {
    const fresh = await resolveToken(null);
    if (fresh && fresh !== bearer) {
      bearer = fresh;
      response = await sendRequest(endpoint, options, bearer);
    }
  }

  const data = (await response.json().catch(() => null)) as {
    error?: { message?: string; code?: string; details?: unknown };
  } | null;

  if (!response.ok) {
    const errorMsg =
      data?.error?.message ||
      friendlyHttpError(
        response.status,
        'Permintaan tidak dapat diproses. Silakan periksa kembali data Anda dan coba lagi.'
      );
    throw new ApiError(errorMsg, response.status, data?.error?.code, data?.error?.details);
  }

  return data as T;
}

/**
 * Mengunduh berkas biner (CSV/XLSX) lewat header Authorization (token tidak pernah masuk URL).
 */
export async function fetchApiBlob(
  endpoint: string,
  options: RequestInit = {},
  token?: string | null
): Promise<{ blob: Blob; filename: string }> {
  let bearer = await resolveToken(token);
  const doFetch = (authToken: string | null) => {
    const headers = new Headers(options.headers || {});
    if (authToken) headers.set('Authorization', `Bearer ${authToken}`);
    return fetch(`${API_BASE}${endpoint}`, { ...options, headers });
  };

  let response = await doFetch(bearer);
  if (response.status === 401) {
    const fresh = await resolveToken(null);
    if (fresh && fresh !== bearer) {
      bearer = fresh;
      response = await doFetch(bearer);
    }
  }

  if (!response.ok) {
    const errBody = (await response.json().catch(() => null)) as {
      error?: { message?: string; code?: string; details?: unknown };
    } | null;
    throw new ApiError(
      errBody?.error?.message ||
        (response.status >= 500
          ? 'Gagal mengunduh berkas karena gangguan server. Silakan coba beberapa saat lagi.'
          : 'Gagal mengunduh berkas. Silakan coba lagi.'),
      response.status,
      errBody?.error?.code,
      errBody?.error?.details
    );
  }

  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/i);
  const filename = match?.[1] || 'ekspor-kappama';
  const blob = await response.blob();
  return { blob, filename };
}

// Master data lookups
export async function getDistricts() {
  const res = await fetchApi<{ data: Array<{ id: string; name: string }> }>('/lookups/districts');
  return res.data;
}

export async function getVillages(districtId?: string) {
  const url = districtId ? `/lookups/villages?districtId=${encodeURIComponent(districtId)}` : '/lookups/villages';
  const res = await fetchApi<{ data: Array<{ id: string; district_id: string; name: string }> }>(url);
  return res.data;
}

export async function getUniversities() {
  const res = await fetchApi<{ data: Array<{ id: string; name: string; abbreviation: string; city: string }> }>('/lookups/universities');
  return res.data;
}

export async function getStudyPrograms(universityId?: string) {
  const url = universityId ? `/lookups/study-programs?universityId=${encodeURIComponent(universityId)}` : '/lookups/study-programs';
  const res = await fetchApi<{ data: Array<{ id: string; university_id: string; name: string; degree_level: string }> }>(url);
  return res.data;
}

export async function getIndustries() {
  const res = await fetchApi<{ data: Array<{ id: string; name: string }> }>('/lookups/industries');
  return res.data;
}

export interface ApiMemberProfile {
  id: string;
  fullName: string;
  username: string;
  whatsapp: string;
  memberType: 'active' | 'alumni';
  cohortYear: number;
  status: 'incomplete' | 'pending' | 'active' | 'rejected' | 'suspended';
  effectiveStatus: string;
  hideContact: boolean;
  timeRemainingMs?: number;
  instagram?: string | null;
  linkedin?: string | null;
  universityName?: string;
  universityAbbr?: string;
  studyProgramName?: string;
  districtName?: string;
  villageName?: string;
  email?: string | null;
  addressDetail?: string | null;
  photoKey?: string | null;
  alumni?: {
    graduationYear: number;
    currentStatus: string;
    jobTitle?: string | null;
    organization?: string | null;
    industryName?: string | null;
    workCity?: string | null;
  } | null;
}

// Me (User & Profile)
export async function getMyProfile(token?: string | null) {
  return fetchApi<{
    data: {
      user: { id: string; email: string; role: string };
      profile: ApiMemberProfile | null;
      alumni: unknown;
      status: string;
    };
  }>('/me', {}, token);
}

export async function getMyStatus(token?: string | null) {
  return fetchApi<{
    data: {
      status: string;
      submittedAt?: string;
      timeRemainingMs?: number;
      rejectionReason?: string;
      approvalType?: string;
      message?: string;
    };
  }>('/me/status', {}, token);
}

export async function submitOnboarding(payload: Record<string, unknown>, token?: string | null) {
  return fetchApi<{ data: { message: string; memberId: string; status: string } }>(
    '/me/onboarding',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export async function updateMyProfile(payload: Record<string, unknown>, token?: string | null) {
  return fetchApi<{ data: { message: string } }>(
    '/me/profile',
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    token
  );
}

// Direktori Anggota
export interface MemberFilterParams {
  search?: string;
  type?: 'all' | 'active' | 'alumni';
  cohort?: number;
  universityId?: string;
  studyProgramId?: string;
  districtId?: string;
  page?: number;
  limit?: number;
}

export async function getMembers(params: MemberFilterParams = {}, token?: string | null) {
  const searchParams = new URLSearchParams();
  if (params.search) searchParams.set('search', params.search);
  if (params.type && params.type !== 'all') searchParams.set('type', params.type);
  if (params.cohort) searchParams.set('cohort', params.cohort.toString());
  if (params.universityId) searchParams.set('universityId', params.universityId);
  if (params.studyProgramId) searchParams.set('studyProgramId', params.studyProgramId);
  if (params.districtId) searchParams.set('districtId', params.districtId);
  if (params.page) searchParams.set('page', params.page.toString());
  if (params.limit) searchParams.set('limit', params.limit.toString());

  const query = searchParams.toString() ? `?${searchParams.toString()}` : '';
  return fetchApi<{
    data: Array<ApiMemberProfile>;
    meta: { page: number; limit: number; count: number; total: number };
  }>(`/members${query}`, {}, token);
}

export async function getMemberDetail(username: string, token?: string | null) {
  return fetchApi<{ data: ApiMemberProfile }>(`/members/${encodeURIComponent(username)}`, {}, token);
}
