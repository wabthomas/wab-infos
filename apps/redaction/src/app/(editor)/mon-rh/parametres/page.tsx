import { MySettings, type MySettingsProfile } from '@/components/redaction/rh/my-settings';
import { adminRoleBadge } from '@/lib/redaction/rh/account-menu';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { getMyCollaborator } from '@/lib/redaction/rh/database';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { loadInitialSecuritySummary } from '@/lib/redaction/rh/settings-server';
import { isRedactionSuperAdmin, requireRedactionUser } from '@/lib/redaction/strapi-editor';

export const dynamic = 'force-dynamic';

export default async function MySettingsPage() {
  const [user, capabilities, person, security] = await Promise.all([
    requireRedactionUser().catch(() => null),
    getRhCapabilities().catch(() => null),
    requireRhPrincipal()
      .then((principal) => getMyCollaborator(principal))
      .catch(() => null),
    loadInitialSecuritySummary(),
  ]);

  const fullName = person
    ? `${person.firstName} ${person.lastName}`.trim()
    : user?.username || user?.email?.split('@')[0] || 'Collaborateur';

  const clientId = person
    ? person.employeeNumber?.trim() || `WAB-${person.id.slice(0, 8).toUpperCase()}`
    : user
      ? `WAB-${String(user.id).padStart(4, '0')}`
      : 'WAB-0000';

  const isAdmin = Boolean(
    user && isRedactionSuperAdmin(user),
  ) || Boolean(capabilities && (capabilities.hrManage || capabilities.financeManage || capabilities.accessManage));

  const accountType = isAdmin && capabilities
    ? adminRoleBadge(capabilities)
    : person?.contractType?.trim() || person?.contractStatus?.trim() || 'Collaborateur';

  const memberDate = person?.startDate || person?.createdAt || '';
  const parsedYear = memberDate.slice(0, 4);
  const memberSinceYear = /^\d{4}$/.test(parsedYear) ? parsedYear : String(new Date().getFullYear());

  const profile: MySettingsProfile = {
    fullName,
    email: user?.email || '',
    clientId,
    accountType,
    memberSinceYear,
    hasPhoto: Boolean(person?.hasPhoto),
    canEditPhoto: Boolean(person),
  };

  return <MySettings profile={profile} security={security} />;
}
