import { z } from 'zod';
import { usernameRegex, whatsappRegex } from './member-schema';
import { stripHtmlTags } from './content-schema';

const plainRequired = (min: number, max: number, label: string) =>
  z
    .string()
    .transform((v) => stripHtmlTags(v))
    .pipe(
      z
        .string()
        .min(min, `${label} minimal ${min} karakter`)
        .max(max, `${label} maksimal ${max} karakter`)
    );

const plainOptional = (max: number) =>
  z
    .string()
    .transform((v) => stripHtmlTags(v))
    .pipe(z.string().max(max, `Maksimal ${max} karakter`))
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null));

export const normalizeWhatsapp = (val: string) => {
  let cleaned = val.replace(/[\s-]/g, '');
  if (cleaned.startsWith('0')) {
    cleaned = '+62' + cleaned.slice(1);
  } else if (cleaned.startsWith('62')) {
    cleaned = '+' + cleaned;
  }
  return cleaned;
};

export const bulkApprovalInputSchema = z
  .object({
    ids: z
      .array(z.string().uuid('ID pendaftar tidak valid'))
      .min(1, 'Pilih minimal satu pendaftar')
      .max(50, 'Maksimal 50 pendaftar per aksi massal'),
    action: z.enum(['approve', 'reject']),
    reason: z
      .string()
      .transform((v) => stripHtmlTags(v))
      .optional()
      .nullable(),
  })
  .superRefine((val, ctx) => {
    if (val.action === 'reject' && (!val.reason || val.reason.trim().length < 3)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Alasan penolakan wajib diisi minimal 3 karakter',
        path: ['reason'],
      });
    }
  });

export const memberStatusReasonSchema = z.object({
  reason: plainRequired(3, 500, 'Alasan'),
});

export const adminMemberUpdateSchema = z
  .object({
    fullName: plainRequired(2, 150, 'Nama lengkap'),
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(usernameRegex, 'Username harus 3–20 karakter (huruf kecil, angka, garis bawah)'),
    whatsapp: z
      .string()
      .trim()
      .regex(whatsappRegex, 'Nomor WhatsApp tidak valid (format: 08xxx atau +628xxx)')
      .transform(normalizeWhatsapp),
    instagram: plainOptional(50).transform((v) => (v ? v.replace(/^@/, '') : null)),
    linkedin: z
      .union([z.string().trim().url('URL LinkedIn tidak valid').max(255), z.literal(''), z.null()])
      .optional()
      .transform((v) => (v ? v : null)),
    memberType: z.enum(['active', 'alumni']),
    cohortYear: z.coerce.number().int().min(1990, 'Angkatan minimal 1990').max(2035, 'Angkatan maksimal 2035'),
    universityId: z.string().uuid('Universitas tidak valid'),
    universityOther: plainOptional(150),
    studyProgramId: z.string().uuid('Program studi tidak valid'),
    studyProgramOther: plainOptional(150),
    districtId: z.string().trim().min(1, 'Kecamatan wajib dipilih').max(20),
    villageId: z.string().trim().min(1, 'Desa/kelurahan wajib dipilih').max(20),
    addressDetail: plainRequired(5, 255, 'Alamat detail'),
    hideContact: z.boolean().default(false),
    graduationYear: z.coerce.number().int().min(1990).max(2035).optional().nullable(),
    currentStatus: z
      .enum(['working', 'entrepreneur', 'studying', 'job_seeking', 'other'])
      .optional()
      .nullable(),
    jobTitle: plainOptional(150),
    organization: plainOptional(150),
    industryId: z
      .union([z.string().uuid('Bidang industri tidak valid'), z.literal(''), z.null()])
      .optional()
      .transform((v) => (v ? v : null)),
    workCity: plainOptional(100),
  })
  .superRefine((val, ctx) => {
    if (val.memberType === 'alumni') {
      if (!val.graduationYear) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Tahun lulus wajib diisi untuk alumni',
          path: ['graduationYear'],
        });
      }
      if (!val.currentStatus) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Status saat ini wajib dipilih untuk alumni',
          path: ['currentStatus'],
        });
      }
    }
  });

export const degreeLevelSchema = z.enum(['D1', 'D2', 'D3', 'D4', 'S1', 'Profesi', 'S2', 'S3']);

export const universityMasterSchema = z.object({
  name: plainRequired(2, 150, 'Nama perguruan tinggi'),
  abbreviation: plainOptional(50),
  city: plainOptional(100).transform((v) => v ?? 'Kota Malang'),
  isActive: z.boolean().optional().default(true),
});

export const studyProgramMasterSchema = z.object({
  universityId: z.string().uuid('Perguruan tinggi tidak valid'),
  name: plainRequired(2, 150, 'Nama program studi'),
  degreeLevel: degreeLevelSchema,
  isActive: z.boolean().optional().default(true),
});

export const industryMasterSchema = z.object({
  name: plainRequired(2, 100, 'Nama bidang industri'),
  isActive: z.boolean().optional().default(true),
});

export type BulkApprovalInput = z.infer<typeof bulkApprovalInputSchema>;
export type AdminMemberUpdateInput = z.infer<typeof adminMemberUpdateSchema>;
export type UniversityMasterInput = z.infer<typeof universityMasterSchema>;
export type StudyProgramMasterInput = z.infer<typeof studyProgramMasterSchema>;
export type IndustryMasterInput = z.infer<typeof industryMasterSchema>;
