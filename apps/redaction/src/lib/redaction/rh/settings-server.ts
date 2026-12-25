import { adminRoleBadge, type RhAccountProfile } from '@/lib/redaction/rh/account-menu';
import { db } from '@/lib/redaction/rh/database';
import type { RhCapabilities } from '@/lib/redaction/rh/permissions';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getProfileExtras, type RhProfileDetails } from '@/lib/redaction/rh/profile-extras-db';
import { getUserSecuritySummary, type UserSecuritySummary } from '@/lib/redaction/rh/user-security-db';
import { getEditorProfile, isRedactionSuperAdmin } from '@/lib/redaction/strapi-editor';

export type { RhAccountProfile };

export function buildRhAccountProfile({
  user,
  person,
  capabilities,
}: {
  user: { id: number; username?: string | null; email?: string | null; roles?: string[] | null; role?: unknown } | null;
  person: {
    id: string;
    firstName: string;
    lastName: string;
    employeeNumber?: string | null;
    contractType?: string | null;
    contractStatus?: string | null;
    startDate?: string | null;
    createdAt?: string | null;
    hasPhoto?: boolean;
  } | null;
  capabilities: RhCapabilities | null | undefined;
}): RhAccountProfile {
  const fullName = person
    ? `${person.firstName} ${person.lastName}`.trim()
    : user?.username || user?.email?.split('@')[0] || 'Collaborateur';

  const clientId = person
    ? person.employeeNumber?.trim() || `WAB-${person.id.slice(0, 8).toUpperCase()}`
    : user
      ? `WAB-${String(user.id).padStart(4, '0')}`
      : 'WAB-0000';

  const isAdmin =
    Boolean(user && isRedactionSuperAdmin(user as Parameters<typeof isRedactionSuperAdmin>[0])) ||
    Boolean(capabilities && (capabilities.hrManage || capabilities.financeManage || capabilities.accessManage));

  const accountType =
    isAdmin && capabilities
      ? adminRoleBadge(capabilities)
      : person?.contractType?.trim() || person?.contractStatus?.trim() || 'Collaborateur';

  const memberDate = person?.startDate || person?.createdAt || '';
  const parsedYear = memberDate.slice(0, 4);
  const memberSinceYear = /^\d{4}$/.test(parsedYear) ? parsedYear : String(new Date().getFullYear());

  return {
    fullName,
    email: user?.email || '',
    clientId,
    accountType,
    memberSinceYear,
    hasPhoto: Boolean(person?.hasPhoto),
    canEditPhoto: true,
  };
}

export async function loadRhProfileDetails({
  user,
  person,
  capabilities,
}: {
  user: Parameters<typeof getEditorProfile>[0] | null;
  person:
    | (NonNullable<Parameters<typeof buildRhAccountProfile>[0]['person']> & {
        jobTitle?: string | null;
        team?: string | null;
      })
    | null;
  capabilities: RhCapabilities | null | undefined;
}): Promise<RhProfileDetails> {
  const base = buildRhAccountProfile({ user, person, capabilities });

  const [principal, editor, empRow] = await Promise.all([
    requireRhPrincipal().catch(() => null),
    user ? getEditorProfile(user).catch(() => null) : Promise.resolve(null),
    person?.id
      ? db()
          .query(
            `SELECT phone, work_email AS "workEmail", city, country, languages, specialty
               FROM redaction_rh.employee_profiles
              WHERE collaborator_id=$1`,
            [person.id],
          )
          .then((res) => res.rows[0] ?? null)
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  const fallbackUsername =
    editor?.author?.slug || user?.username || (user?.email ? user.email.split('@')[0] : '') || 'collaborateur';
  const fallbackBio =
    editor?.author?.bio ||
    [person?.jobTitle, person?.team].filter(Boolean).join(' · ') ||
    'Membre de l’équipe WAB-INFOS';
  const fallbackPhone = empRow?.phone || '';

  const extras = principal
    ? await getProfileExtras(principal, {
        displayName: base.fullName,
        username: fallbackUsername,
        bioInfo: fallbackBio,
        phone: fallbackPhone,
        twitter: editor?.author?.twitter,
      }).catch(() => null)
    : null;

  const location = [empRow?.city, empRow?.country].filter(Boolean).join(', ');
  const resolvedName = extras?.displayName?.trim() || base.fullName;

  return {
    ...base,
    fullName: resolvedName,
    hasPhoto: Boolean(base.hasPhoto || extras?.hasAvatar),
    canEditPhoto: true,
    username: extras?.username || fallbackUsername.replace(/^@+/, ''),
    bioInfo: extras?.bioInfo || fallbackBio,
    phone: extras?.phone || fallbackPhone,
    workEmail: empRow?.workEmail || '',
    jobTitle: person?.jobTitle || '',
    team: person?.team || '',
    location,
    languages: empRow?.languages || '',
    specialty: empRow?.specialty || '',
    coverPreset: extras?.coverPreset || 'wab',
    coverDataUrl: extras?.coverDataUrl ?? null,
    socialLinks: extras?.socialLinks ?? {
      whatsapp: '',
      linkedin: '',
      twitter: editor?.author?.twitter ? `https://x.com/${editor.author.twitter.replace(/^@+/, '')}` : '',
      facebook: '',
      instagram: '',
      website: '',
    },
  };
}

export async function loadInitialSecuritySummary(): Promise<UserSecuritySummary> {
  try {
    const principal = await requireRhPrincipal();
    return await getUserSecuritySummary(principal);
  } catch {
    return {
      timezone: 'Africa/Kinshasa',
      pinEnabled: false,
      pinProtectSensitive: false,
      pinUpdatedAt: null,
      totpEnabled: false,
      totpPendingSecret: null,
      totpQrDataUrl: null,
      totpEnabledAt: null,
      recoveryCodesRemaining: 0,
      biometricFingerprint: false,
      biometricFaceId: false,
      biometricProtectSensitive: false,
      passkeys: [],
    };
  }
}
