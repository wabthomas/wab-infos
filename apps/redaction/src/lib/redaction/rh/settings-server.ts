import { adminRoleBadge, type RhAccountProfile } from '@/lib/redaction/rh/account-menu';
import type { RhCapabilities } from '@/lib/redaction/rh/permissions';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getUserSecuritySummary, type UserSecuritySummary } from '@/lib/redaction/rh/user-security-db';
import { isRedactionSuperAdmin } from '@/lib/redaction/strapi-editor';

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
    canEditPhoto: Boolean(person),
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
