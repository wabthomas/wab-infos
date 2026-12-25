import { redirect } from 'next/navigation';
import { RhAccountPage } from '@/components/redaction/rh/rh-account-page';
import { adminRoleBadge, buildAccountSettingsGroups, buildAdminAccountGroups } from '@/lib/redaction/rh/account-menu';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { resolveChatIdentity } from '@/lib/redaction/rh/chat-identity';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { getMyCollaborator } from '@/lib/redaction/rh/database';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { buildRhAccountProfile, loadInitialSecuritySummary, loadRhProfileDetails } from '@/lib/redaction/rh/settings-server';
import { isRhOnlyUser } from '@/lib/redaction/editorial-access';
import { requireRedactionUser, isRedactionSuperAdmin } from '@/lib/redaction/strapi-editor';

type SearchParams = Promise<{ tab?: string }>;

/** Onglet « Vous » de la gestion RH : profil, paramètres (par défaut) et outils RH par onglets. */
export default async function RhAccountMenuPage({ searchParams }: { searchParams?: SearchParams }) {
  const params = searchParams ? await searchParams : {};
  let capabilities;
  let user;
  try {
    user = await requireRedactionUser();
    capabilities = await getRhCapabilities();
  } catch {
    redirect('/');
  }
  const [flags, rhOnly, person, security] = await Promise.all([
    getRhFlags(),
    isRhOnlyUser(user),
    requireRhPrincipal().then((principal) => getMyCollaborator(principal)).catch(() => null),
    loadInitialSecuritySummary(),
  ]);
  const name = person ? `${person.lastName.toLocaleUpperCase('fr')} ${person.firstName}` : user.username;
  const badge = adminRoleBadge(capabilities);
  const profile = buildRhAccountProfile({ user, person, capabilities });
  const profileDetails = await loadRhProfileDetails({ user, person, capabilities });

  const isSuperAdmin = isRedactionSuperAdmin(user);
  const chatIdentity = isSuperAdmin && flags.chatEnabled ? await resolveChatIdentity().catch(() => null) : null;
  const chatSwitch = chatIdentity?.superAdmin && chatIdentity.targets.length > 0
    ? { own: chatIdentity.own, actingAs: chatIdentity.actingAs, targets: chatIdentity.targets }
    : undefined;

  const groups = buildAdminAccountGroups({ flags, capabilities, rhOnly, hasPerson: !!person, isSuperAdmin });
  const settingsGroups = buildAccountSettingsGroups({
    current: 'rh',
    flags,
    rhOnly,
    hasPerson: !!person,
    canManage: true,
    security: {
      timezone: security.timezone,
      pinEnabled: security.pinEnabled,
      totpEnabled: security.totpEnabled,
      passkeysCount: security.passkeys.length,
      biometricFingerprint: security.biometricFingerprint,
      biometricFaceId: security.biometricFaceId,
    },
  });

  return (
    <RhAccountPage
      name={name}
      email={user.email}
      badge={badge}
      profileHref={person ? '/mon-rh/fiche' : rhOnly ? null : '/profil'}
      photoEnabled={!!person}
      profile={profile}
      profileDetails={profileDetails}
      groups={groups}
      settingsGroups={settingsGroups}
      defaultTab={params.tab === 'tools' ? 'tools' : 'settings'}
      chatSwitch={chatSwitch}
      canManageGlobalDefault={isSuperAdmin || capabilities.accessManage}
    />
  );
}
