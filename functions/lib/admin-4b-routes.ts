import type { Context, Hono } from 'hono';
import { neon, type NeonQueryFunction } from '@neondatabase/serverless';
import { getEffectiveStatus } from '../../shared/utils/effective-status';
import {
  buildCsv,
  buildXlsx,
  resolveExportColumns,
} from '../../shared/utils/export-builder';
import {
  adminMemberUpdateSchema,
  bulkApprovalInputSchema,
  industryMasterSchema,
  studyProgramMasterSchema,
  universityMasterSchema,
} from '../../shared/schema/admin-schema';

export interface Admin4bAuthUser {
  id: string;
  clerkUserId: string;
  email: string;
  role: 'member' | 'content_admin' | 'super_admin';
}

export type Admin4bGate = { user: Admin4bAuthUser } | { response: Response };

export interface Admin4bDeps<TEnv extends { DATABASE_URL?: string; DATABASE_URL_UNPOOLED?: string }> {
  contentAdminGate: (c: Context<{ Bindings: TEnv }>) => Promise<Admin4bGate>;
  superAdminGate: (c: Context<{ Bindings: TEnv }>) => Promise<Admin4bGate>;
  getDatabaseUrl: (env?: TEnv) => string | undefined;
  validationError: (c: Context<{ Bindings: TEnv }>, message: string, details?: unknown) => Response;
  writeAudit: (
    sql: NeonQueryFunction<false, false>,
    actorId: string | null,
    action: string,
    entity: string,
    entityId: string | null,
    metadata?: Record<string, unknown>
  ) => Promise<void>;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Evaluasi lazy auto-approve 24 jam menggunakan fungsi tunggal getEffectiveStatus()
 * sebelum menampilkan antrean, daftar anggota, statistik, atau ekspor.
 */
export async function promoteExpiredPendingMembers(
  sql: NeonQueryFunction<false, false>,
  writeAudit: Admin4bDeps<Record<string, unknown>>['writeAudit']
): Promise<number> {
  const pending = await sql`
    SELECT id, status, submitted_at
    FROM member_profiles
    WHERE status = 'pending' AND deleted_at IS NULL
  `;

  let promoted = 0;
  for (const row of pending) {
    const eff = getEffectiveStatus({
      status: row.status as 'pending',
      submittedAt: row.submitted_at as string | Date | null,
    });
    if (eff.isAutoPromoted) {
      const updated = await sql`
        UPDATE member_profiles
        SET status = 'active', approved_at = NOW(), approval_type = 'auto', updated_at = NOW()
        WHERE id = ${row.id} AND status = 'pending'
        RETURNING id
      `;
      if (updated.length > 0) {
        promoted += 1;
        await writeAudit(sql, null, 'MEMBER_AUTO_APPROVED', 'member_profiles', row.id as string, {
          type: 'auto',
        });
      }
    }
  }
  return promoted;
}

function mapMemberListRow(r: Record<string, unknown>) {
  return {
    id: r.id,
    userId: r.user_id,
    userRole: r.user_role,
    fullName: r.full_name,
    username: r.username,
    email: r.email,
    whatsapp: r.whatsapp,
    instagram: r.instagram ?? null,
    linkedin: r.linkedin ?? null,
    memberType: r.member_type,
    cohortYear: Number(r.cohort_year),
    universityId: r.university_id,
    universityName: r.university_name || r.university_other || '',
    universityAbbr: r.university_abbr ?? null,
    universityOther: r.university_other ?? null,
    studyProgramId: r.study_program_id,
    studyProgramName: r.study_program_name || r.study_program_other || '',
    studyProgramDegree: r.study_program_degree ?? null,
    studyProgramOther: r.study_program_other ?? null,
    districtId: r.district_id,
    districtName: r.district_name ?? '',
    villageId: r.village_id,
    villageName: r.village_name ?? '',
    hideContact: Boolean(r.hide_contact),
    status: r.status,
    submittedAt: r.submitted_at ?? null,
    approvedAt: r.approved_at ?? null,
    approvalType: r.approval_type ?? null,
    rejectionReason: r.rejection_reason ?? null,
    alumni:
      r.member_type === 'alumni'
        ? {
            graduationYear: r.graduation_year ? Number(r.graduation_year) : null,
            currentStatus: r.current_status ?? null,
            jobTitle: r.job_title ?? null,
            organization: r.organization ?? null,
            industryId: r.industry_id ?? null,
            industryName: r.industry_name ?? null,
            workCity: r.work_city ?? null,
          }
        : null,
  };
}

export function registerAdmin4bRoutes<
  TEnv extends { DATABASE_URL?: string; DATABASE_URL_UNPOOLED?: string },
>(app: Hono<{ Bindings: TEnv }>, deps: Admin4bDeps<TEnv>) {
  // ==========================================================================
  // A. ANTREAN PERSETUJUAN — AKSI MASSAL (Admin Konten & Super Admin)
  // ==========================================================================
  app.post('/admin/approvals/bulk', async (c) => {
    const gate = await deps.contentAdminGate(c);
    if ('response' in gate) return gate.response;

    const body = await c.req.json().catch(() => null);
    const parsed = bulkApprovalInputSchema.safeParse(body);
    if (!parsed.success) {
      return deps.validationError(c, 'Validasi aksi massal gagal', parsed.error.flatten());
    }

    const { ids, action, reason } = parsed.data;
    const sql = neon(deps.getDatabaseUrl(c.env)!);

    let processed = 0;
    let autoPromoted = 0;
    let skipped = 0;

    for (const id of ids) {
      const rows = await sql`
        SELECT id, status, submitted_at
        FROM member_profiles
        WHERE id = ${id} AND deleted_at IS NULL
        LIMIT 1
      `;
      if (rows.length === 0) {
        skipped += 1;
        continue;
      }

      const row = rows[0];
      const eff = getEffectiveStatus({
        status: row.status as 'pending',
        submittedAt: row.submitted_at as string | Date | null,
      });

      if (eff.isAutoPromoted) {
        await sql`
          UPDATE member_profiles
          SET status = 'active', approved_at = NOW(), approval_type = 'auto', updated_at = NOW()
          WHERE id = ${id} AND status = 'pending'
        `;
        await deps.writeAudit(sql, null, 'MEMBER_AUTO_APPROVED', 'member_profiles', id, {
          type: 'auto',
        });
        autoPromoted += 1;
        continue;
      }

      if (eff.status !== 'pending') {
        skipped += 1;
        continue;
      }

      if (action === 'approve') {
        const updated = await sql`
          UPDATE member_profiles
          SET status = 'active', approved_by = ${gate.user.id}, approved_at = NOW(),
              approval_type = 'manual', rejection_reason = NULL, updated_at = NOW()
          WHERE id = ${id} AND status = 'pending'
          RETURNING id
        `;
        if (updated.length > 0) {
          processed += 1;
          await deps.writeAudit(sql, gate.user.id, 'MEMBER_APPROVED', 'member_profiles', id, {
            type: 'manual',
            bulk: true,
          });
        } else {
          skipped += 1;
        }
      } else {
        const updated = await sql`
          UPDATE member_profiles
          SET status = 'rejected', rejection_reason = ${reason!.trim()}, updated_at = NOW()
          WHERE id = ${id} AND status = 'pending'
          RETURNING id
        `;
        if (updated.length > 0) {
          processed += 1;
          await deps.writeAudit(sql, gate.user.id, 'MEMBER_REJECTED', 'member_profiles', id, {
            reasonProvided: true,
            bulk: true,
          });
        } else {
          skipped += 1;
        }
      }
    }

    return c.json({
      data: {
        processed,
        autoPromoted,
        skipped,
        message:
          action === 'approve'
            ? `${processed} pendaftar berhasil disetujui.`
            : `${processed} pendaftar berhasil ditolak.`,
      },
    });
  });

  // ==========================================================================
  // B. MANAJEMEN ANGGOTA (Admin Konten & Super Admin)
  // ==========================================================================
  app.get('/admin/members', async (c) => {
    const gate = await deps.contentAdminGate(c);
    if ('response' in gate) return gate.response;

    const sql = neon(deps.getDatabaseUrl(c.env)!);
    await promoteExpiredPendingMembers(sql, deps.writeAudit);

    const status = c.req.query('status') || 'all';
    const memberType = c.req.query('memberType') || c.req.query('type') || 'all';
    const universityId = c.req.query('universityId') || null;
    const districtId = c.req.query('districtId') || null;
    const cohort = c.req.query('cohort') ? parseInt(c.req.query('cohort')!, 10) || null : null;
    const search = c.req.query('search')?.trim() || '';
    const searchPattern = search ? `%${search}%` : null;
    const page = Math.max(1, parseInt(c.req.query('page') || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(c.req.query('limit') || '20', 10) || 20));
    const offset = (page - 1) * limit;

    const validStatuses = ['pending', 'active', 'rejected', 'suspended', 'incomplete'];
    const statusFilter = validStatuses.includes(status) ? status : null;
    const typeFilter = memberType === 'active' || memberType === 'alumni' ? memberType : null;

    // Alamat detail tidak disertakan pada daftar; hanya dibuka pada endpoint detail dengan audit log.
    const rows = await sql`
      SELECT
        COUNT(*) OVER() AS total_count,
        m.id,
        m.user_id,
        u.role AS user_role,
        u.email,
        m.full_name,
        m.username,
        m.whatsapp,
        m.instagram,
        m.linkedin,
        m.member_type,
        m.cohort_year,
        m.university_id,
        univ.name AS university_name,
        univ.abbreviation AS university_abbr,
        m.university_other,
        m.study_program_id,
        sp.name AS study_program_name,
        sp.degree_level AS study_program_degree,
        m.study_program_other,
        m.district_id,
        dist.name AS district_name,
        m.village_id,
        vil.name AS village_name,
        m.hide_contact,
        m.status,
        m.submitted_at,
        m.approved_at,
        m.approval_type,
        m.rejection_reason,
        al.graduation_year,
        al.current_status,
        al.job_title,
        al.organization,
        al.industry_id,
        ind.name AS industry_name,
        al.work_city
      FROM member_profiles m
      JOIN users u ON m.user_id = u.id
      LEFT JOIN universities univ ON m.university_id = univ.id
      LEFT JOIN study_programs sp ON m.study_program_id = sp.id
      LEFT JOIN districts dist ON m.district_id = dist.id
      LEFT JOIN villages vil ON m.village_id = vil.id
      LEFT JOIN alumni_details al ON m.id = al.member_id
      LEFT JOIN industries ind ON al.industry_id = ind.id
      WHERE m.deleted_at IS NULL
        AND (${statusFilter}::text IS NULL OR m.status = ${statusFilter}::text)
        AND (${typeFilter}::text IS NULL OR m.member_type = ${typeFilter}::text)
        AND (${universityId}::uuid IS NULL OR m.university_id = ${universityId}::uuid)
        AND (${districtId}::text IS NULL OR m.district_id = ${districtId}::text)
        AND (${cohort}::int IS NULL OR m.cohort_year = ${cohort}::int)
        AND (${searchPattern}::text IS NULL OR m.full_name ILIKE ${searchPattern}::text OR m.username ILIKE ${searchPattern}::text OR u.email ILIKE ${searchPattern}::text)
      ORDER BY m.created_at DESC, m.full_name ASC
      LIMIT ${limit} OFFSET ${offset}
    `;

    const data = rows.map((row: Record<string, unknown>) => mapMemberListRow(row));
    return c.json({
      data,
      meta: {
        page,
        limit,
        count: data.length,
        total: Number(rows[0]?.total_count ?? data.length),
      },
    });
  });

  app.get('/admin/members/:id', async (c) => {
    const gate = await deps.contentAdminGate(c);
    if ('response' in gate) return gate.response;

    const id = c.req.param('id');
    const sql = neon(deps.getDatabaseUrl(c.env)!);

    const rows = await sql`
      SELECT
        m.id,
        m.user_id,
        u.role AS user_role,
        u.email,
        m.full_name,
        m.username,
        m.whatsapp,
        m.instagram,
        m.linkedin,
        m.member_type,
        m.cohort_year,
        m.university_id,
        univ.name AS university_name,
        univ.abbreviation AS university_abbr,
        m.university_other,
        m.study_program_id,
        sp.name AS study_program_name,
        sp.degree_level AS study_program_degree,
        m.study_program_other,
        m.district_id,
        dist.name AS district_name,
        m.village_id,
        vil.name AS village_name,
        m.address_detail,
        m.hide_contact,
        m.status,
        m.submitted_at,
        m.approved_at,
        m.approval_type,
        m.rejection_reason,
        al.graduation_year,
        al.current_status,
        al.job_title,
        al.organization,
        al.industry_id,
        ind.name AS industry_name,
        al.work_city
      FROM member_profiles m
      JOIN users u ON m.user_id = u.id
      LEFT JOIN universities univ ON m.university_id = univ.id
      LEFT JOIN study_programs sp ON m.study_program_id = sp.id
      LEFT JOIN districts dist ON m.district_id = dist.id
      LEFT JOIN villages vil ON m.village_id = vil.id
      LEFT JOIN alumni_details al ON m.id = al.member_id
      LEFT JOIN industries ind ON al.industry_id = ind.id
      WHERE m.id = ${id} AND m.deleted_at IS NULL
      LIMIT 1
    `;

    if (rows.length === 0) {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Anggota tidak ditemukan' } }, 404);
    }

    const r = rows[0] as Record<string, unknown>;
    const eff = getEffectiveStatus({
      status: r.status as 'pending',
      submittedAt: r.submitted_at as string | Date | null,
    });
    if (eff.isAutoPromoted && r.status === 'pending') {
      await sql`
        UPDATE member_profiles
        SET status = 'active', approved_at = NOW(), approval_type = 'auto', updated_at = NOW()
        WHERE id = ${id} AND status = 'pending'
      `;
      r.status = 'active';
      r.approval_type = 'auto';
      await deps.writeAudit(sql, null, 'MEMBER_AUTO_APPROVED', 'member_profiles', id, {
        type: 'auto',
      });
    }

    if (r.user_id !== gate.user.id && r.address_detail) {
      await deps.writeAudit(
        sql,
        gate.user.id,
        'ADMIN_VIEWED_ADDRESS_DETAIL',
        'member_profiles',
        id,
        { field: 'address_detail', via: 'admin_panel' }
      );
    }

    return c.json({
      data: {
        ...mapMemberListRow(r),
        addressDetail: r.address_detail ?? null,
        timeRemainingMs: eff.timeRemainingMs,
      },
    });
  });

  app.put('/admin/members/:id', async (c) => {
    const gate = await deps.contentAdminGate(c);
    if ('response' in gate) return gate.response;

    const id = c.req.param('id');
    const body = await c.req.json().catch(() => null);
    const parsed = adminMemberUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return deps.validationError(c, 'Validasi data anggota gagal', parsed.error.flatten());
    }

    const input = parsed.data;
    const sql = neon(deps.getDatabaseUrl(c.env)!);

    const existingRows = await sql`
      SELECT m.*, u.role AS user_role
      FROM member_profiles m
      JOIN users u ON m.user_id = u.id
      WHERE m.id = ${id} AND m.deleted_at IS NULL
      LIMIT 1
    `;
    if (existingRows.length === 0) {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Anggota tidak ditemukan' } }, 404);
    }

    const existing = existingRows[0] as Record<string, unknown>;
    if (existing.user_role === 'super_admin' && gate.user.role !== 'super_admin') {
      return c.json(
        {
          error: {
            code: 'FORBIDDEN',
            message: 'Admin Konten tidak diizinkan menyunting data Super Admin.',
          },
        },
        403
      );
    }

    // Validasi unik username & WhatsApp terhadap anggota lain yang tidak dihapus.
    const dupUsername = await sql`
      SELECT id FROM member_profiles
      WHERE LOWER(username) = LOWER(${input.username}) AND id != ${id} AND deleted_at IS NULL
      LIMIT 1
    `;
    if (dupUsername.length > 0) {
      return c.json(
        { error: { code: 'USERNAME_TAKEN', message: 'Username sudah dipakai anggota lain.' } },
        409
      );
    }

    const dupWa = await sql`
      SELECT id FROM member_profiles
      WHERE whatsapp = ${input.whatsapp} AND id != ${id} AND deleted_at IS NULL
      LIMIT 1
    `;
    if (dupWa.length > 0) {
      return c.json(
        {
          error: {
            code: 'WHATSAPP_TAKEN',
            message: 'Nomor WhatsApp sudah terdaftar pada anggota lain.',
          },
        },
        409
      );
    }

    const changedFields: string[] = [];
    const checks: Array<[string, unknown, unknown]> = [
      ['full_name', existing.full_name, input.fullName],
      ['username', existing.username, input.username],
      ['whatsapp', existing.whatsapp, input.whatsapp],
      ['instagram', existing.instagram ?? null, input.instagram],
      ['linkedin', existing.linkedin ?? null, input.linkedin],
      ['member_type', existing.member_type, input.memberType],
      ['cohort_year', Number(existing.cohort_year), input.cohortYear],
      ['university_id', existing.university_id, input.universityId],
      ['university_other', existing.university_other ?? null, input.universityOther],
      ['study_program_id', existing.study_program_id, input.studyProgramId],
      ['study_program_other', existing.study_program_other ?? null, input.studyProgramOther],
      ['district_id', existing.district_id, input.districtId],
      ['village_id', existing.village_id, input.villageId],
      ['address_detail', existing.address_detail, input.addressDetail],
      ['hide_contact', Boolean(existing.hide_contact), input.hideContact],
    ];
    for (const [field, before, after] of checks) {
      if (before !== after) changedFields.push(field);
    }

    await sql`
      UPDATE member_profiles
      SET
        full_name = ${input.fullName},
        username = ${input.username},
        whatsapp = ${input.whatsapp},
        instagram = ${input.instagram},
        linkedin = ${input.linkedin},
        member_type = ${input.memberType},
        cohort_year = ${input.cohortYear},
        university_id = ${input.universityId},
        university_other = ${input.universityOther},
        study_program_id = ${input.studyProgramId},
        study_program_other = ${input.studyProgramOther},
        district_id = ${input.districtId},
        village_id = ${input.villageId},
        address_detail = ${input.addressDetail},
        hide_contact = ${input.hideContact},
        updated_at = NOW()
      WHERE id = ${id}
    `;

    if (input.memberType === 'alumni' && input.graduationYear && input.currentStatus) {
      await sql`
        INSERT INTO alumni_details (
          member_id, graduation_year, current_status, job_title, organization, industry_id, work_city
        ) VALUES (
          ${id}, ${input.graduationYear}, ${input.currentStatus},
          ${input.jobTitle}, ${input.organization}, ${input.industryId}, ${input.workCity}
        )
        ON CONFLICT (member_id) DO UPDATE SET
          graduation_year = EXCLUDED.graduation_year,
          current_status = EXCLUDED.current_status,
          job_title = EXCLUDED.job_title,
          organization = EXCLUDED.organization,
          industry_id = EXCLUDED.industry_id,
          work_city = EXCLUDED.work_city,
          updated_at = NOW()
      `;
      if (!changedFields.includes('alumni_details')) changedFields.push('alumni_details');
    } else if (input.memberType === 'active' && existing.member_type === 'alumni') {
      await sql`DELETE FROM alumni_details WHERE member_id = ${id}`;
      changedFields.push('alumni_details_removed');
    }

    // Hanya nama kolom yang berubah dicatat; nilai data pribadi tidak pernah masuk audit log.
    await deps.writeAudit(sql, gate.user.id, 'MEMBER_UPDATED', 'member_profiles', id, {
      changedFields,
    });

    return c.json({ data: { message: 'Data anggota berhasil diperbarui.', changedFields } });
  });

  // ==========================================================================
  // C. MANAJEMEN PERAN — DAFTAR PENGGUNA (Khusus Super Admin)
  // ==========================================================================
  app.get('/admin/users', async (c) => {
    const gate = await deps.superAdminGate(c);
    if ('response' in gate) return gate.response;

    const sql = neon(deps.getDatabaseUrl(c.env)!);
    const roleFilter = c.req.query('role') || 'all';
    const search = c.req.query('search')?.trim() || '';
    const searchPattern = search ? `%${search}%` : null;
    const page = Math.max(1, parseInt(c.req.query('page') || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(c.req.query('limit') || '25', 10) || 25));
    const offset = (page - 1) * limit;

    const validRoles = ['member', 'content_admin', 'super_admin'];
    const selectedRole = validRoles.includes(roleFilter) ? roleFilter : null;

    const [rows, superAdminCountRows] = await Promise.all([
      sql`
        SELECT
          COUNT(*) OVER() AS total_count,
          u.id,
          u.email,
          u.role,
          u.created_at,
          m.id AS member_id,
          m.full_name,
          m.username,
          m.status AS member_status,
          m.member_type
        FROM users u
        LEFT JOIN member_profiles m ON m.user_id = u.id AND m.deleted_at IS NULL
        WHERE 1 = 1
          AND (${selectedRole}::text IS NULL OR u.role = ${selectedRole}::text)
          AND (${searchPattern}::text IS NULL OR u.email ILIKE ${searchPattern}::text OR m.full_name ILIKE ${searchPattern}::text OR m.username ILIKE ${searchPattern}::text)
        ORDER BY
          CASE u.role WHEN 'super_admin' THEN 1 WHEN 'content_admin' THEN 2 ELSE 3 END,
          u.created_at ASC
        LIMIT ${limit} OFFSET ${offset}
      `,
      sql`SELECT COUNT(*)::int AS count FROM users WHERE role = 'super_admin'`,
    ]);

    return c.json({
      data: rows.map((r: Record<string, unknown>) => ({
        id: r.id,
        email: r.email,
        role: r.role,
        createdAt: r.created_at,
        memberId: r.member_id ?? null,
        fullName: r.full_name ?? null,
        username: r.username ?? null,
        memberStatus: r.member_status ?? 'incomplete',
        memberType: r.member_type ?? null,
      })),
      meta: {
        page,
        limit,
        count: rows.length,
        total: Number(rows[0]?.total_count ?? rows.length),
        superAdminCount: Number(superAdminCountRows[0]?.count ?? 0),
      },
    });
  });

  // ==========================================================================
  // D. DASHBOARD STATISTIK (Khusus Super Admin — SQL Agregat di Server)
  // ==========================================================================
  app.get('/admin/stats', async (c) => {
    const gate = await deps.superAdminGate(c);
    if ('response' in gate) return gate.response;

    const sql = neon(deps.getDatabaseUrl(c.env)!);
    await promoteExpiredPendingMembers(sql, deps.writeAudit);

    const [totalsRows, byUniversity, byCohort, byDistrict, monthlyRegistrations] = await Promise.all([
      sql`
        SELECT
          COUNT(*) FILTER (WHERE status = 'active' AND member_type = 'active')::int AS active_students,
          COUNT(*) FILTER (WHERE status = 'active' AND member_type = 'alumni')::int AS alumni,
          COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
          COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected,
          COUNT(*) FILTER (WHERE status = 'suspended')::int AS suspended,
          COUNT(*)::int AS total_profiles,
          (SELECT COUNT(*)::int FROM users) AS total_users
        FROM member_profiles
        WHERE deleted_at IS NULL
      `,
      sql`
        SELECT
          u.id,
          u.name,
          u.abbreviation,
          COUNT(m.id)::int AS count
        FROM member_profiles m
        JOIN universities u ON m.university_id = u.id
        WHERE m.deleted_at IS NULL AND m.status = 'active'
        GROUP BY u.id, u.name, u.abbreviation
        ORDER BY count DESC, u.name ASC
        LIMIT 25
      `,
      sql`
        SELECT
          cohort_year AS year,
          COUNT(*)::int AS count,
          COUNT(*) FILTER (WHERE member_type = 'active')::int AS active_count,
          COUNT(*) FILTER (WHERE member_type = 'alumni')::int AS alumni_count
        FROM member_profiles
        WHERE deleted_at IS NULL AND status = 'active'
        GROUP BY cohort_year
        ORDER BY cohort_year DESC
      `,
      sql`
        SELECT
          d.id,
          d.name,
          COUNT(m.id)::int AS count
        FROM districts d
        LEFT JOIN member_profiles m
          ON m.district_id = d.id AND m.deleted_at IS NULL AND m.status = 'active'
        GROUP BY d.id, d.name
        ORDER BY count DESC, d.name ASC
      `,
      sql`
        SELECT
          TO_CHAR(DATE_TRUNC('month', submitted_at), 'YYYY-MM') AS month,
          COUNT(*)::int AS count
        FROM member_profiles
        WHERE deleted_at IS NULL
          AND submitted_at IS NOT NULL
          AND submitted_at >= NOW() - INTERVAL '12 months'
        GROUP BY 1
        ORDER BY 1 ASC
      `,
    ]);

    const t = (totalsRows[0] ?? {}) as Record<string, unknown>;
    return c.json({
      data: {
        totals: {
          activeStudents: Number(t.active_students ?? 0),
          alumni: Number(t.alumni ?? 0),
          pending: Number(t.pending ?? 0),
          rejected: Number(t.rejected ?? 0),
          suspended: Number(t.suspended ?? 0),
          totalProfiles: Number(t.total_profiles ?? 0),
          totalUsers: Number(t.total_users ?? 0),
        },
        byUniversity: byUniversity.map((r: Record<string, unknown>) => ({
          id: r.id,
          name: r.name,
          abbreviation: r.abbreviation,
          count: Number(r.count ?? 0),
        })),
        byCohort: byCohort.map((r: Record<string, unknown>) => ({
          year: Number(r.year),
          count: Number(r.count ?? 0),
          activeCount: Number(r.active_count ?? 0),
          alumniCount: Number(r.alumni_count ?? 0),
        })),
        byDistrict: byDistrict.map((r: Record<string, unknown>) => ({
          id: r.id,
          name: r.name,
          count: Number(r.count ?? 0),
        })),
        monthlyRegistrations: monthlyRegistrations.map((r: Record<string, unknown>) => ({
          month: String(r.month),
          count: Number(r.count ?? 0),
        })),
      },
    });
  });

  // ==========================================================================
  // E. EKSPOR DATA ANGGOTA CSV / XLSX (Khusus Super Admin)
  // ==========================================================================
  app.get('/admin/exports/members', async (c) => {
    const gate = await deps.superAdminGate(c);
    if ('response' in gate) return gate.response;

    const format = (c.req.query('format') || 'csv').toLowerCase();
    if (format !== 'csv' && format !== 'xlsx') {
      return deps.validationError(c, 'Format ekspor harus csv atau xlsx');
    }

    const columnsParam = c.req.query('columns');
    const selectedCols = resolveExportColumns(columnsParam);

    const status = c.req.query('status') || 'all';
    const memberType = c.req.query('memberType') || c.req.query('type') || 'all';
    const universityId = c.req.query('universityId') || null;
    const districtId = c.req.query('districtId') || null;
    const cohort = c.req.query('cohort') ? parseInt(c.req.query('cohort')!, 10) || null : null;
    const search = c.req.query('search')?.trim() || '';
    const searchPattern = search ? `%${search}%` : null;

    const validStatuses = ['pending', 'active', 'rejected', 'suspended'];
    const statusFilter = validStatuses.includes(status) ? status : null;
    const typeFilter = memberType === 'active' || memberType === 'alumni' ? memberType : null;

    const sql = neon(deps.getDatabaseUrl(c.env)!);
    await promoteExpiredPendingMembers(sql, deps.writeAudit);

    const rows = await sql`
      SELECT
        m.full_name,
        m.username,
        u.email,
        m.whatsapp,
        m.instagram,
        m.linkedin,
        m.member_type,
        m.status,
        m.cohort_year,
        COALESCE(univ.name, m.university_other, '') AS university_name,
        COALESCE(
          CASE WHEN sp.name = 'Lainnya' THEN COALESCE(m.study_program_other, 'Lainnya')
               WHEN sp.degree_level IS NOT NULL AND sp.name IS NOT NULL THEN sp.degree_level || ' ' || sp.name
               ELSE sp.name END,
          m.study_program_other,
          ''
        ) AS study_program_name,
        dist.name AS district_name,
        vil.name AS village_name,
        m.address_detail,
        al.graduation_year,
        al.current_status,
        al.job_title,
        al.organization,
        ind.name AS industry_name,
        al.work_city,
        m.submitted_at,
        m.approved_at
      FROM member_profiles m
      JOIN users u ON m.user_id = u.id
      LEFT JOIN universities univ ON m.university_id = univ.id
      LEFT JOIN study_programs sp ON m.study_program_id = sp.id
      LEFT JOIN districts dist ON m.district_id = dist.id
      LEFT JOIN villages vil ON m.village_id = vil.id
      LEFT JOIN alumni_details al ON m.id = al.member_id
      LEFT JOIN industries ind ON al.industry_id = ind.id
      WHERE m.deleted_at IS NULL
        AND (${statusFilter}::text IS NULL OR m.status = ${statusFilter}::text)
        AND (${typeFilter}::text IS NULL OR m.member_type = ${typeFilter}::text)
        AND (${universityId}::uuid IS NULL OR m.university_id = ${universityId}::uuid)
        AND (${districtId}::text IS NULL OR m.district_id = ${districtId}::text)
        AND (${cohort}::int IS NULL OR m.cohort_year = ${cohort}::int)
        AND (${searchPattern}::text IS NULL OR m.full_name ILIKE ${searchPattern}::text OR m.username ILIKE ${searchPattern}::text)
      ORDER BY m.cohort_year DESC, m.full_name ASC
      LIMIT 5000
    `;

    const fieldValue = (row: Record<string, unknown>, key: string): unknown => {
      switch (key) {
        case 'fullName': return row.full_name;
        case 'username': return row.username;
        case 'email': return row.email;
        case 'whatsapp': return row.whatsapp;
        case 'instagram': return row.instagram;
        case 'linkedin': return row.linkedin;
        case 'memberType': return row.member_type === 'alumni' ? 'Alumni' : 'Anggota Aktif';
        case 'status': return row.status;
        case 'cohortYear': return row.cohort_year;
        case 'universityName': return row.university_name;
        case 'studyProgramName': return row.study_program_name;
        case 'districtName': return row.district_name;
        case 'villageName': return row.village_name;
        case 'addressDetail': return row.address_detail;
        case 'graduationYear': return row.graduation_year;
        case 'currentStatus': return row.current_status;
        case 'jobTitle': return row.job_title;
        case 'organization': return row.organization;
        case 'industryName': return row.industry_name;
        case 'workCity': return row.work_city;
        case 'submittedAt': return row.submitted_at ? String(row.submitted_at).slice(0, 10) : '';
        case 'approvedAt': return row.approved_at ? String(row.approved_at).slice(0, 10) : '';
        default: return '';
      }
    };

    const headers = selectedCols.map((col) => col.label);
    const matrix = rows.map((row: Record<string, unknown>) =>
      selectedCols.map((col) => fieldValue(row, col.key))
    );

    await deps.writeAudit(sql, gate.user.id, 'MEMBERS_EXPORTED', 'member_profiles', null, {
      format,
      rowCount: rows.length,
      columns: selectedCols.map((col) => col.key),
      includesSensitiveAddress: selectedCols.some((col) => col.key === 'addressDetail'),
      filters: {
        status: statusFilter ?? 'all',
        memberType: typeFilter ?? 'all',
        hasUniversity: Boolean(universityId),
        hasDistrict: Boolean(districtId),
        cohort: cohort ?? null,
        hasSearch: Boolean(search),
      },
    });

    const dateStamp = new Date().toISOString().slice(0, 10);
    const payload =
      format === 'xlsx'
        ? buildXlsx('Anggota KAPPAMA', headers, matrix)
        : buildCsv(headers, matrix);

    const contentType =
      format === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'text/csv; charset=utf-8';

    return new Response(payload as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="kappama-anggota-${dateStamp}.${format}"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });

  // ==========================================================================
  // F. MASTER DATA (Khusus Super Admin)
  // ==========================================================================
  // 1) Perguruan Tinggi
  app.get('/admin/master-data/universities', async (c) => {
    const gate = await deps.superAdminGate(c);
    if ('response' in gate) return gate.response;
    const sql = neon(deps.getDatabaseUrl(c.env)!);

    const rows = await sql`
      SELECT
        u.id,
        u.name,
        u.abbreviation,
        u.city,
        u.is_active,
        (SELECT COUNT(*)::int FROM study_programs sp WHERE sp.university_id = u.id) AS study_program_count,
        (SELECT COUNT(*)::int FROM member_profiles m WHERE m.university_id = u.id AND m.deleted_at IS NULL) AS member_count,
        (SELECT COUNT(*)::int FROM programs p WHERE p.university_id = u.id AND p.deleted_at IS NULL) AS program_count
      FROM universities u
      ORDER BY CASE WHEN u.name = 'Lainnya' THEN 2 ELSE 1 END, u.name ASC
    `;

    return c.json({
      data: rows.map((r: Record<string, unknown>) => ({
        id: r.id,
        name: r.name,
        abbreviation: r.abbreviation,
        city: r.city,
        isActive: Boolean(r.is_active),
        studyProgramCount: Number(r.study_program_count ?? 0),
        memberCount: Number(r.member_count ?? 0),
        programCount: Number(r.program_count ?? 0),
      })),
    });
  });

  app.post('/admin/master-data/universities', async (c) => {
    const gate = await deps.superAdminGate(c);
    if ('response' in gate) return gate.response;
    const body = await c.req.json().catch(() => null);
    const parsed = universityMasterSchema.safeParse(body);
    if (!parsed.success) return deps.validationError(c, 'Validasi kampus gagal', parsed.error.flatten());

    const input = parsed.data;
    const sql = neon(deps.getDatabaseUrl(c.env)!);

    const dup = await sql`
      SELECT id FROM universities WHERE LOWER(name) = LOWER(${input.name}) LIMIT 1
    `;
    if (dup.length > 0) {
      return c.json({ error: { code: 'CONFLICT', message: 'Nama perguruan tinggi sudah terdaftar.' } }, 409);
    }

    const rows = await sql`
      INSERT INTO universities (name, abbreviation, city, is_active)
      VALUES (${input.name}, ${input.abbreviation}, ${input.city}, ${input.isActive})
      RETURNING id
    `;
    await deps.writeAudit(sql, gate.user.id, 'MASTER_UNIVERSITY_CREATED', 'universities', rows[0].id as string, {
      isActive: input.isActive,
    });
    return c.json({ data: { id: rows[0].id, message: 'Perguruan tinggi ditambahkan.' } }, 201);
  });

  app.put('/admin/master-data/universities/:id', async (c) => {
    const gate = await deps.superAdminGate(c);
    if ('response' in gate) return gate.response;
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => null);
    const parsed = universityMasterSchema.safeParse(body);
    if (!parsed.success) return deps.validationError(c, 'Validasi kampus gagal', parsed.error.flatten());

    const input = parsed.data;
    const sql = neon(deps.getDatabaseUrl(c.env)!);

    const dup = await sql`
      SELECT id FROM universities WHERE LOWER(name) = LOWER(${input.name}) AND id != ${id} LIMIT 1
    `;
    if (dup.length > 0) {
      return c.json({ error: { code: 'CONFLICT', message: 'Nama perguruan tinggi sudah terdaftar.' } }, 409);
    }

    const rows = await sql`
      UPDATE universities
      SET name = ${input.name}, abbreviation = ${input.abbreviation}, city = ${input.city},
          is_active = ${input.isActive}, updated_at = NOW()
      WHERE id = ${id}
      RETURNING id
    `;
    if (rows.length === 0) {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Perguruan tinggi tidak ditemukan.' } }, 404);
    }
    await deps.writeAudit(sql, gate.user.id, 'MASTER_UNIVERSITY_UPDATED', 'universities', id, {
      isActive: input.isActive,
    });
    return c.json({ data: { id, message: 'Perguruan tinggi diperbarui.' } });
  });

  app.delete('/admin/master-data/universities/:id', async (c) => {
    const gate = await deps.superAdminGate(c);
    if ('response' in gate) return gate.response;
    const id = c.req.param('id');
    const sql = neon(deps.getDatabaseUrl(c.env)!);

    const usageRows = await sql`
      SELECT
        (SELECT COUNT(*)::int FROM member_profiles WHERE university_id = ${id}) AS members,
        (SELECT COUNT(*)::int FROM study_programs WHERE university_id = ${id}) AS prodis,
        (SELECT COUNT(*)::int FROM programs WHERE university_id = ${id}) AS programs
    `;
    const u = (usageRows[0] ?? {}) as Record<string, unknown>;
    const inUse = Number(u.members ?? 0) + Number(u.prodis ?? 0) + Number(u.programs ?? 0) > 0;

    if (inUse) {
      const updated = await sql`
        UPDATE universities SET is_active = false, updated_at = NOW()
        WHERE id = ${id} RETURNING id
      `;
      if (updated.length === 0) {
        return c.json({ error: { code: 'NOT_FOUND', message: 'Perguruan tinggi tidak ditemukan.' } }, 404);
      }
      await deps.writeAudit(sql, gate.user.id, 'MASTER_UNIVERSITY_DEACTIVATED', 'universities', id, {
        reason: 'in_use',
      });
      return c.json({
        data: {
          deactivated: true,
          message: 'Kampus sedang dipakai data anggota/prodi/program sehingga dinonaktifkan, bukan dihapus.',
        },
      });
    }

    const deleted = await sql`DELETE FROM universities WHERE id = ${id} RETURNING id`;
    if (deleted.length === 0) {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Perguruan tinggi tidak ditemukan.' } }, 404);
    }
    await deps.writeAudit(sql, gate.user.id, 'MASTER_UNIVERSITY_DELETED', 'universities', id);
    return c.json({ data: { deactivated: false, message: 'Perguruan tinggi dihapus.' } });
  });

  // 2) Program Studi (unik per university_id, name, degree_level)
  app.get('/admin/master-data/study-programs', async (c) => {
    const gate = await deps.superAdminGate(c);
    if ('response' in gate) return gate.response;
    const universityId = c.req.query('universityId') || null;
    const sql = neon(deps.getDatabaseUrl(c.env)!);

    const rows = await sql`
      SELECT
        sp.id,
        sp.university_id,
        u.name AS university_name,
        u.abbreviation AS university_abbr,
        sp.name,
        sp.degree_level,
        sp.is_active,
        (SELECT COUNT(*)::int FROM member_profiles m WHERE m.study_program_id = sp.id AND m.deleted_at IS NULL) AS member_count
      FROM study_programs sp
      JOIN universities u ON sp.university_id = u.id
      WHERE 1 = 1
        AND (${universityId}::uuid IS NULL OR sp.university_id = ${universityId}::uuid)
      ORDER BY u.name ASC, CASE WHEN sp.name = 'Lainnya' THEN 2 ELSE 1 END, sp.name ASC, sp.degree_level ASC
    `;

    return c.json({
      data: rows.map((r: Record<string, unknown>) => ({
        id: r.id,
        universityId: r.university_id,
        universityName: r.university_name,
        universityAbbr: r.university_abbr,
        name: r.name,
        degreeLevel: r.degree_level,
        isActive: Boolean(r.is_active),
        memberCount: Number(r.member_count ?? 0),
      })),
    });
  });

  app.post('/admin/master-data/study-programs', async (c) => {
    const gate = await deps.superAdminGate(c);
    if ('response' in gate) return gate.response;
    const body = await c.req.json().catch(() => null);
    const parsed = studyProgramMasterSchema.safeParse(body);
    if (!parsed.success) return deps.validationError(c, 'Validasi prodi gagal', parsed.error.flatten());

    const input = parsed.data;
    const sql = neon(deps.getDatabaseUrl(c.env)!);

    const dup = await sql`
      SELECT id FROM study_programs
      WHERE university_id = ${input.universityId}
        AND LOWER(name) = LOWER(${input.name})
        AND degree_level = ${input.degreeLevel}
      LIMIT 1
    `;
    if (dup.length > 0) {
      return c.json(
        { error: { code: 'CONFLICT', message: 'Program studi dengan kampus dan jenjang tersebut sudah ada.' } },
        409
      );
    }

    const rows = await sql`
      INSERT INTO study_programs (university_id, name, degree_level, is_active)
      VALUES (${input.universityId}, ${input.name}, ${input.degreeLevel}, ${input.isActive})
      RETURNING id
    `;
    await deps.writeAudit(sql, gate.user.id, 'MASTER_STUDY_PROGRAM_CREATED', 'study_programs', rows[0].id as string, {
      degreeLevel: input.degreeLevel,
      isActive: input.isActive,
    });
    return c.json({ data: { id: rows[0].id, message: 'Program studi ditambahkan.' } }, 201);
  });

  app.put('/admin/master-data/study-programs/:id', async (c) => {
    const gate = await deps.superAdminGate(c);
    if ('response' in gate) return gate.response;
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => null);
    const parsed = studyProgramMasterSchema.safeParse(body);
    if (!parsed.success) return deps.validationError(c, 'Validasi prodi gagal', parsed.error.flatten());

    const input = parsed.data;
    const sql = neon(deps.getDatabaseUrl(c.env)!);

    const dup = await sql`
      SELECT id FROM study_programs
      WHERE university_id = ${input.universityId}
        AND LOWER(name) = LOWER(${input.name})
        AND degree_level = ${input.degreeLevel}
        AND id != ${id}
      LIMIT 1
    `;
    if (dup.length > 0) {
      return c.json(
        { error: { code: 'CONFLICT', message: 'Program studi dengan kampus dan jenjang tersebut sudah ada.' } },
        409
      );
    }

    const rows = await sql`
      UPDATE study_programs
      SET university_id = ${input.universityId}, name = ${input.name},
          degree_level = ${input.degreeLevel}, is_active = ${input.isActive}, updated_at = NOW()
      WHERE id = ${id}
      RETURNING id
    `;
    if (rows.length === 0) {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Program studi tidak ditemukan.' } }, 404);
    }
    await deps.writeAudit(sql, gate.user.id, 'MASTER_STUDY_PROGRAM_UPDATED', 'study_programs', id, {
      degreeLevel: input.degreeLevel,
      isActive: input.isActive,
    });
    return c.json({ data: { id, message: 'Program studi diperbarui.' } });
  });

  app.delete('/admin/master-data/study-programs/:id', async (c) => {
    const gate = await deps.superAdminGate(c);
    if ('response' in gate) return gate.response;
    const id = c.req.param('id');
    const sql = neon(deps.getDatabaseUrl(c.env)!);

    const usageRows = await sql`
      SELECT COUNT(*)::int AS members FROM member_profiles WHERE study_program_id = ${id}
    `;
    if (Number(usageRows[0]?.members ?? 0) > 0) {
      const updated = await sql`
        UPDATE study_programs SET is_active = false, updated_at = NOW()
        WHERE id = ${id} RETURNING id
      `;
      if (updated.length === 0) {
        return c.json({ error: { code: 'NOT_FOUND', message: 'Program studi tidak ditemukan.' } }, 404);
      }
      await deps.writeAudit(sql, gate.user.id, 'MASTER_STUDY_PROGRAM_DEACTIVATED', 'study_programs', id, {
        reason: 'in_use',
      });
      return c.json({
        data: {
          deactivated: true,
          message: 'Program studi sedang dipakai anggota sehingga dinonaktifkan, bukan dihapus.',
        },
      });
    }

    const deleted = await sql`DELETE FROM study_programs WHERE id = ${id} RETURNING id`;
    if (deleted.length === 0) {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Program studi tidak ditemukan.' } }, 404);
    }
    await deps.writeAudit(sql, gate.user.id, 'MASTER_STUDY_PROGRAM_DELETED', 'study_programs', id);
    return c.json({ data: { deactivated: false, message: 'Program studi dihapus.' } });
  });

  // 3) Bidang Industri
  app.get('/admin/master-data/industries', async (c) => {
    const gate = await deps.superAdminGate(c);
    if ('response' in gate) return gate.response;
    const sql = neon(deps.getDatabaseUrl(c.env)!);

    const rows = await sql`
      SELECT
        i.id,
        i.name,
        i.is_active,
        (SELECT COUNT(*)::int FROM alumni_details a WHERE a.industry_id = i.id) AS alumni_count
      FROM industries i
      ORDER BY CASE WHEN i.name = 'Lainnya' THEN 2 ELSE 1 END, i.name ASC
    `;

    return c.json({
      data: rows.map((r: Record<string, unknown>) => ({
        id: r.id,
        name: r.name,
        isActive: Boolean(r.is_active),
        alumniCount: Number(r.alumni_count ?? 0),
      })),
    });
  });

  app.post('/admin/master-data/industries', async (c) => {
    const gate = await deps.superAdminGate(c);
    if ('response' in gate) return gate.response;
    const body = await c.req.json().catch(() => null);
    const parsed = industryMasterSchema.safeParse(body);
    if (!parsed.success) return deps.validationError(c, 'Validasi industri gagal', parsed.error.flatten());

    const input = parsed.data;
    const sql = neon(deps.getDatabaseUrl(c.env)!);

    const dup = await sql`SELECT id FROM industries WHERE LOWER(name) = LOWER(${input.name}) LIMIT 1`;
    if (dup.length > 0) {
      return c.json({ error: { code: 'CONFLICT', message: 'Bidang industri sudah terdaftar.' } }, 409);
    }

    const rows = await sql`
      INSERT INTO industries (name, is_active) VALUES (${input.name}, ${input.isActive}) RETURNING id
    `;
    await deps.writeAudit(sql, gate.user.id, 'MASTER_INDUSTRY_CREATED', 'industries', rows[0].id as string, {
      isActive: input.isActive,
    });
    return c.json({ data: { id: rows[0].id, message: 'Bidang industri ditambahkan.' } }, 201);
  });

  app.put('/admin/master-data/industries/:id', async (c) => {
    const gate = await deps.superAdminGate(c);
    if ('response' in gate) return gate.response;
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => null);
    const parsed = industryMasterSchema.safeParse(body);
    if (!parsed.success) return deps.validationError(c, 'Validasi industri gagal', parsed.error.flatten());

    const input = parsed.data;
    const sql = neon(deps.getDatabaseUrl(c.env)!);

    const dup = await sql`
      SELECT id FROM industries WHERE LOWER(name) = LOWER(${input.name}) AND id != ${id} LIMIT 1
    `;
    if (dup.length > 0) {
      return c.json({ error: { code: 'CONFLICT', message: 'Bidang industri sudah terdaftar.' } }, 409);
    }

    const rows = await sql`
      UPDATE industries SET name = ${input.name}, is_active = ${input.isActive}, updated_at = NOW()
      WHERE id = ${id} RETURNING id
    `;
    if (rows.length === 0) {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Bidang industri tidak ditemukan.' } }, 404);
    }
    await deps.writeAudit(sql, gate.user.id, 'MASTER_INDUSTRY_UPDATED', 'industries', id, {
      isActive: input.isActive,
    });
    return c.json({ data: { id, message: 'Bidang industri diperbarui.' } });
  });

  app.delete('/admin/master-data/industries/:id', async (c) => {
    const gate = await deps.superAdminGate(c);
    if ('response' in gate) return gate.response;
    const id = c.req.param('id');
    const sql = neon(deps.getDatabaseUrl(c.env)!);

    const usageRows = await sql`
      SELECT COUNT(*)::int AS alumni FROM alumni_details WHERE industry_id = ${id}
    `;
    if (Number(usageRows[0]?.alumni ?? 0) > 0) {
      const updated = await sql`
        UPDATE industries SET is_active = false, updated_at = NOW() WHERE id = ${id} RETURNING id
      `;
      if (updated.length === 0) {
        return c.json({ error: { code: 'NOT_FOUND', message: 'Bidang industri tidak ditemukan.' } }, 404);
      }
      await deps.writeAudit(sql, gate.user.id, 'MASTER_INDUSTRY_DEACTIVATED', 'industries', id, {
        reason: 'in_use',
      });
      return c.json({
        data: {
          deactivated: true,
          message: 'Bidang industri sedang dipakai data alumni sehingga dinonaktifkan, bukan dihapus.',
        },
      });
    }

    const deleted = await sql`DELETE FROM industries WHERE id = ${id} RETURNING id`;
    if (deleted.length === 0) {
      return c.json({ error: { code: 'NOT_FOUND', message: 'Bidang industri tidak ditemukan.' } }, 404);
    }
    await deps.writeAudit(sql, gate.user.id, 'MASTER_INDUSTRY_DELETED', 'industries', id);
    return c.json({ data: { deactivated: false, message: 'Bidang industri dihapus.' } });
  });

  // 4) Wilayah Pacitan (Baca-saja)
  app.get('/admin/master-data/regions', async (c) => {
    const gate = await deps.superAdminGate(c);
    if ('response' in gate) return gate.response;
    const districtId = c.req.query('districtId') || null;
    const sql = neon(deps.getDatabaseUrl(c.env)!);

    const [districts, villages] = await Promise.all([
      sql`
        SELECT
          d.id,
          d.name,
          (SELECT COUNT(*)::int FROM villages v WHERE v.district_id = d.id) AS village_count,
          (SELECT COUNT(*)::int FROM member_profiles m WHERE m.district_id = d.id AND m.deleted_at IS NULL) AS member_count
        FROM districts d
        ORDER BY d.id ASC
      `,
      districtId
        ? sql`
            SELECT v.id, v.district_id, v.name, d.name AS district_name
            FROM villages v
            JOIN districts d ON v.district_id = d.id
            WHERE v.district_id = ${districtId}
            ORDER BY v.name ASC
          `
        : sql`
            SELECT v.id, v.district_id, v.name, d.name AS district_name
            FROM villages v
            JOIN districts d ON v.district_id = d.id
            ORDER BY d.name ASC, v.name ASC
          `,
    ]);

    return c.json({
      data: {
        districts: districts.map((d: Record<string, unknown>) => ({
          id: d.id,
          name: d.name,
          villageCount: Number(d.village_count ?? 0),
          memberCount: Number(d.member_count ?? 0),
        })),
        villages: villages.map((v: Record<string, unknown>) => ({
          id: v.id,
          districtId: v.district_id,
          districtName: v.district_name,
          name: v.name,
        })),
      },
    });
  });

  // ==========================================================================
  // G. AUDIT LOG (Khusus Super Admin, Baca-Saja)
  // ==========================================================================
  app.get('/admin/audit-logs', async (c) => {
    const gate = await deps.superAdminGate(c);
    if ('response' in gate) return gate.response;

    const sql = neon(deps.getDatabaseUrl(c.env)!);
    const actorIdRaw = c.req.query('actorId')?.trim() || '';
    const actorId = UUID_REGEX.test(actorIdRaw) ? actorIdRaw : null;
    const action = c.req.query('action')?.trim() || null;
    const entity = c.req.query('entity')?.trim() || null;
    const dateFromRaw = c.req.query('dateFrom')?.trim() || '';
    const dateToRaw = c.req.query('dateTo')?.trim() || '';
    const dateFrom = ISO_DATE_REGEX.test(dateFromRaw) ? dateFromRaw : null;
    const dateTo = ISO_DATE_REGEX.test(dateToRaw) ? dateToRaw : null;
    const page = Math.max(1, parseInt(c.req.query('page') || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(c.req.query('limit') || '25', 10) || 25));
    const offset = (page - 1) * limit;

    const [rows, actionRows, actorRows] = await Promise.all([
      sql`
        SELECT
          COUNT(*) OVER() AS total_count,
          a.id,
          a.actor_id,
          u.role AS actor_role,
          COALESCE(m.full_name, u.role, 'Sistem') AS actor_label,
          m.username AS actor_username,
          a.action,
          a.entity,
          a.entity_id,
          a.metadata,
          a.created_at
        FROM audit_logs a
        LEFT JOIN users u ON a.actor_id = u.id
        LEFT JOIN member_profiles m ON m.user_id = u.id AND m.deleted_at IS NULL
        WHERE 1 = 1
          AND (${actorId}::uuid IS NULL OR a.actor_id = ${actorId}::uuid)
          AND (${action}::text IS NULL OR a.action = ${action}::text)
          AND (${entity}::text IS NULL OR a.entity = ${entity}::text)
          AND (${dateFrom}::date IS NULL OR a.created_at >= (${dateFrom}::date)::timestamptz)
          AND (${dateTo}::date IS NULL OR a.created_at < ((${dateTo}::date + INTERVAL '1 day'))::timestamptz)
        ORDER BY a.created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `,
      sql`SELECT DISTINCT action FROM audit_logs ORDER BY action ASC`,
      sql`
        SELECT DISTINCT
          u.id,
          u.role,
          COALESCE(m.full_name, u.role) AS label
        FROM audit_logs a
        JOIN users u ON a.actor_id = u.id
        LEFT JOIN member_profiles m ON m.user_id = u.id AND m.deleted_at IS NULL
        ORDER BY label ASC
      `,
    ]);

    return c.json({
      data: rows.map((r: Record<string, unknown>) => ({
        id: r.id,
        actorId: r.actor_id ?? null,
        actorRole: r.actor_role ?? 'system',
        actorLabel: r.actor_label ?? 'Sistem',
        actorUsername: r.actor_username ?? null,
        action: r.action,
        entity: r.entity,
        entityId: r.entity_id ?? null,
        metadata: r.metadata ?? {},
        createdAt: r.created_at,
      })),
      meta: {
        page,
        limit,
        count: rows.length,
        total: Number(rows[0]?.total_count ?? rows.length),
      },
      filters: {
        actions: actionRows.map((r: Record<string, unknown>) => String(r.action)),
        actors: actorRows.map((r: Record<string, unknown>) => ({
          id: String(r.id),
          label: String(r.label),
          role: String(r.role),
        })),
      },
    });
  });
}
