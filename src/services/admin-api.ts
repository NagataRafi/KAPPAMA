import { fetchApi, fetchApiBlob } from './api';

export interface AdminApprovalItem {
  id: string;
  full_name: string;
  username: string;
  whatsapp: string;
  email: string;
  cohort_year: number;
  member_type: 'active' | 'alumni';
  submitted_at: string;
  status: string;
  university_name: string | null;
  university_other?: string | null;
  study_program_name: string | null;
  study_program_degree?: string | null;
  study_program_other?: string | null;
  district_name: string | null;
  village_name: string | null;
  timeRemainingMs?: number;
}

export interface AdminMemberItem {
  id: string;
  userId: string;
  userRole: 'member' | 'content_admin' | 'super_admin';
  fullName: string;
  username: string;
  email: string;
  whatsapp: string;
  instagram: string | null;
  linkedin: string | null;
  memberType: 'active' | 'alumni';
  cohortYear: number;
  universityId: string;
  universityName: string;
  universityAbbr: string | null;
  universityOther: string | null;
  studyProgramId: string;
  studyProgramName: string;
  studyProgramDegree: string | null;
  studyProgramOther: string | null;
  districtId: string;
  districtName: string;
  villageId: string;
  villageName: string;
  addressDetail?: string | null;
  hideContact: boolean;
  status: 'incomplete' | 'pending' | 'active' | 'rejected' | 'suspended';
  submittedAt: string | null;
  approvedAt: string | null;
  approvalType: 'manual' | 'auto' | null;
  rejectionReason: string | null;
  timeRemainingMs?: number;
  alumni: {
    graduationYear: number | null;
    currentStatus: 'working' | 'entrepreneur' | 'studying' | 'job_seeking' | 'other' | null;
    jobTitle: string | null;
    organization: string | null;
    industryId: string | null;
    industryName: string | null;
    workCity: string | null;
  } | null;
}

export interface AdminUserItem {
  id: string;
  email: string;
  role: 'member' | 'content_admin' | 'super_admin';
  createdAt: string;
  memberId: string | null;
  fullName: string | null;
  username: string | null;
  memberStatus: string;
  memberType: string | null;
}

export interface AdminStatsData {
  totals: {
    activeStudents: number;
    alumni: number;
    pending: number;
    rejected: number;
    suspended: number;
    totalProfiles: number;
    totalUsers: number;
  };
  byUniversity: Array<{ id: string; name: string; abbreviation: string | null; count: number }>;
  byCohort: Array<{ year: number; count: number; activeCount: number; alumniCount: number }>;
  byDistrict: Array<{ id: string; name: string; count: number }>;
  monthlyRegistrations: Array<{ month: string; count: number }>;
}

export interface MasterUniversity {
  id: string;
  name: string;
  abbreviation: string | null;
  city: string | null;
  isActive: boolean;
  studyProgramCount: number;
  memberCount: number;
  programCount: number;
}

export interface MasterStudyProgram {
  id: string;
  universityId: string;
  universityName: string;
  universityAbbr: string | null;
  name: string;
  degreeLevel: string;
  isActive: boolean;
  memberCount: number;
}

export interface MasterIndustry {
  id: string;
  name: string;
  isActive: boolean;
  alumniCount: number;
}

export interface MasterRegionsData {
  districts: Array<{ id: string; name: string; villageCount: number; memberCount: number }>;
  villages: Array<{ id: string; districtId: string; districtName: string; name: string }>;
}

export interface AuditLogItem {
  id: string;
  actorId: string | null;
  actorRole: string;
  actorLabel: string;
  actorUsername: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).trim() !== '' && v !== 'all') {
      sp.set(k, String(v));
    }
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

// ---------------------------------------------------------------------------
// Antrean Persetujuan
// ---------------------------------------------------------------------------
export async function getAdminApprovals(
  params: { search?: string; memberType?: string; universityId?: string; districtId?: string } = {},
  token?: string | null
) {
  return fetchApi<{ data: AdminApprovalItem[] }>(`/admin/approvals${buildQuery(params)}`, {}, token);
}

export async function approveApplicant(id: string, token?: string | null) {
  return fetchApi<{ data: { message: string } }>(
    `/admin/approvals/${id}/approve`,
    { method: 'POST' },
    token
  );
}

export async function rejectApplicant(id: string, reason: string, token?: string | null) {
  return fetchApi<{ data: { message: string } }>(
    `/admin/approvals/${id}/reject`,
    { method: 'POST', body: JSON.stringify({ reason }) },
    token
  );
}

export async function bulkApprovalAction(
  payload: { ids: string[]; action: 'approve' | 'reject'; reason?: string },
  token?: string | null
) {
  return fetchApi<{
    data: { processed: number; autoPromoted: number; skipped: number; message: string };
  }>('/admin/approvals/bulk', { method: 'POST', body: JSON.stringify(payload) }, token);
}

// ---------------------------------------------------------------------------
// Manajemen Anggota
// ---------------------------------------------------------------------------
export async function getAdminMembers(
  params: {
    status?: string;
    memberType?: string;
    universityId?: string;
    districtId?: string;
    cohort?: string | number;
    search?: string;
    page?: number;
    limit?: number;
  } = {},
  token?: string | null
) {
  return fetchApi<{
    data: AdminMemberItem[];
    meta: { page: number; limit: number; count: number; total: number };
  }>(`/admin/members${buildQuery(params)}`, {}, token);
}

export async function getAdminMemberDetail(id: string, token?: string | null) {
  return fetchApi<{ data: AdminMemberItem }>(`/admin/members/${id}`, {}, token);
}

export async function updateAdminMember(
  id: string,
  payload: Record<string, unknown>,
  token?: string | null
) {
  return fetchApi<{ data: { message: string; changedFields: string[] } }>(
    `/admin/members/${id}`,
    { method: 'PUT', body: JSON.stringify(payload) },
    token
  );
}

export async function suspendMember(id: string, reason: string, token?: string | null) {
  return fetchApi<{ data: { message: string } }>(
    `/admin/members/${id}/suspend`,
    { method: 'POST', body: JSON.stringify({ reason }) },
    token
  );
}

export async function restoreMember(id: string, reason: string, token?: string | null) {
  return fetchApi<{ data: { message: string } }>(
    `/admin/members/${id}/restore`,
    { method: 'POST', body: JSON.stringify({ reason }) },
    token
  );
}

// ---------------------------------------------------------------------------
// Manajemen Peran (Super Admin)
// ---------------------------------------------------------------------------
export async function getAdminUsers(
  params: { role?: string; search?: string; page?: number; limit?: number } = {},
  token?: string | null
) {
  return fetchApi<{
    data: AdminUserItem[];
    meta: { page: number; limit: number; count: number; total: number; superAdminCount: number };
  }>(`/admin/users${buildQuery(params)}`, {}, token);
}

export async function updateUserRole(
  id: string,
  role: 'member' | 'content_admin' | 'super_admin',
  token?: string | null
) {
  return fetchApi<{ data: { message: string } }>(
    `/admin/users/${id}/role`,
    { method: 'PUT', body: JSON.stringify({ role }) },
    token
  );
}

// ---------------------------------------------------------------------------
// Statistik Dashboard (Super Admin)
// ---------------------------------------------------------------------------
export async function getAdminStats(token?: string | null) {
  return fetchApi<{ data: AdminStatsData }>('/admin/stats', {}, token);
}

// ---------------------------------------------------------------------------
// Ekspor Data (Super Admin)
// ---------------------------------------------------------------------------
export async function downloadMembersExport(
  params: {
    format: 'csv' | 'xlsx';
    columns: string[];
    status?: string;
    memberType?: string;
    universityId?: string;
    districtId?: string;
    cohort?: string;
    search?: string;
  },
  token?: string | null
) {
  const query = buildQuery({
    format: params.format,
    columns: params.columns.join(','),
    status: params.status,
    memberType: params.memberType,
    universityId: params.universityId,
    districtId: params.districtId,
    cohort: params.cohort,
    search: params.search,
  });
  return fetchApiBlob(`/admin/exports/members${query}`, { method: 'GET' }, token);
}

// ---------------------------------------------------------------------------
// Master Data (Super Admin)
// ---------------------------------------------------------------------------
export async function getMasterUniversities(token?: string | null) {
  return fetchApi<{ data: MasterUniversity[] }>('/admin/master-data/universities', {}, token);
}

export async function createMasterUniversity(payload: Record<string, unknown>, token?: string | null) {
  return fetchApi<{ data: { id: string; message: string } }>(
    '/admin/master-data/universities',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export async function updateMasterUniversity(
  id: string,
  payload: Record<string, unknown>,
  token?: string | null
) {
  return fetchApi<{ data: { id: string; message: string } }>(
    `/admin/master-data/universities/${id}`,
    { method: 'PUT', body: JSON.stringify(payload) },
    token
  );
}

export async function deleteMasterUniversity(id: string, token?: string | null) {
  return fetchApi<{ data: { deactivated: boolean; message: string } }>(
    `/admin/master-data/universities/${id}`,
    { method: 'DELETE' },
    token
  );
}

export async function getMasterStudyPrograms(universityId?: string, token?: string | null) {
  return fetchApi<{ data: MasterStudyProgram[] }>(
    `/admin/master-data/study-programs${buildQuery({ universityId })}`,
    {},
    token
  );
}

export async function createMasterStudyProgram(
  payload: Record<string, unknown>,
  token?: string | null
) {
  return fetchApi<{ data: { id: string; message: string } }>(
    '/admin/master-data/study-programs',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export async function updateMasterStudyProgram(
  id: string,
  payload: Record<string, unknown>,
  token?: string | null
) {
  return fetchApi<{ data: { id: string; message: string } }>(
    `/admin/master-data/study-programs/${id}`,
    { method: 'PUT', body: JSON.stringify(payload) },
    token
  );
}

export async function deleteMasterStudyProgram(id: string, token?: string | null) {
  return fetchApi<{ data: { deactivated: boolean; message: string } }>(
    `/admin/master-data/study-programs/${id}`,
    { method: 'DELETE' },
    token
  );
}

export async function getMasterIndustries(token?: string | null) {
  return fetchApi<{ data: MasterIndustry[] }>('/admin/master-data/industries', {}, token);
}

export async function createMasterIndustry(payload: Record<string, unknown>, token?: string | null) {
  return fetchApi<{ data: { id: string; message: string } }>(
    '/admin/master-data/industries',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export async function updateMasterIndustry(
  id: string,
  payload: Record<string, unknown>,
  token?: string | null
) {
  return fetchApi<{ data: { id: string; message: string } }>(
    `/admin/master-data/industries/${id}`,
    { method: 'PUT', body: JSON.stringify(payload) },
    token
  );
}

export async function deleteMasterIndustry(id: string, token?: string | null) {
  return fetchApi<{ data: { deactivated: boolean; message: string } }>(
    `/admin/master-data/industries/${id}`,
    { method: 'DELETE' },
    token
  );
}

export async function getMasterRegions(districtId?: string, token?: string | null) {
  return fetchApi<{ data: MasterRegionsData }>(
    `/admin/master-data/regions${buildQuery({ districtId })}`,
    {},
    token
  );
}

// ---------------------------------------------------------------------------
// Audit Log (Super Admin, baca-saja)
// ---------------------------------------------------------------------------
export async function getAdminAuditLogs(
  params: {
    actorId?: string;
    action?: string;
    entity?: string;
    dateFrom?: string;
    dateTo?: string;
    page?: number;
    limit?: number;
  } = {},
  token?: string | null
) {
  return fetchApi<{
    data: AuditLogItem[];
    meta: { page: number; limit: number; count: number; total: number };
    filters: { actions: string[]; actors: Array<{ id: string; label: string; role: string }> };
  }>(`/admin/audit-logs${buildQuery(params)}`, {}, token);
}
