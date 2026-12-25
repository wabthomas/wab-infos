import { RhAccountPage } from '@/components/redaction/rh/rh-account-page';
import { buildAccountSettingsGroups, buildMyAccountGroups, canOpenRhManagement } from '@/lib/redaction/rh/account-menu';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { resolveChatIdentity } from '@/lib/redaction/rh/chat-identity';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { getMyCollaborator } from '@/lib/redaction/rh/database';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { buildRhAccountProfile, loadInitialSecuritySummary, loadRhProfileDetails } from '@/lib/redaction/rh/settings-server';
import { isRhOnlyUser } from '@/lib/redaction/editorial-access';
import { isRedactionSuperAdmin, requireRedactionUser } from '@/lib/redaction/strapi-editor';

type SearchParams = Promise<{ tab?: string }>;

/** Onglet « Vous » de l’espace RH personnel : profil, paramètres (par défaut) et outils RH par onglets. */
export default async function MyRhAccountPage({ searchParams }: { searchParams?: SearchParams }) {
  const params = searchParams ? await searchParams : {};
  const user = await requireRedactionUser();
  const [rhOnly, flags, person, capabilities, security] = await Promise.all([
    isRhOnlyUser(user),
    getRhFlags(),
    requireRhPrincipal().then((principal) => getMyCollaborator(principal)).catch(() => null),
    getRhCapabilities().catch(() => null),
    loadInitialSecuritySummary(),
  ]);
  const name = person ? `${person.lastName.toLocaleUpperCase('fr')} ${person.firstName}` : user.username;
  const badge = person ? [person.jobTitle, person.team].filter(Boolean).join(' · ') || 'Collaborateur' : 'Collaborateur';
  const profile = buildRhAccountProfile({ user, person, capabilities });
  const profileDetails = await loadRhProfileDetails({ user, person, capabilities });

  const isSuperAdmin = isRedactionSuperAdmin(user);
  const chatIdentity = isSuperAdmin && flags.chatEnabled ? await resolveChatIdentity().catch(() => null) : null;
  const chatSwitch = chatIdentity?.superAdmin && chatIdentity.targets.length > 0
    ? { own: chatIdentity.own, actingAs: chatIdentity.actingAs, targets: chatIdentity.targets }
    : undefined;

  const canManage = canOpenRhManagement(capabilities);
  const groups = buildMyAccountGroups({ flags, rhOnly, hasPerson: !!person, canManage });
  const settingsGroups = buildAccountSettingsGroups({
    current: 'mon-rh',
    flags,
    rhOnly,
    hasPerson: !!person,
    canManage,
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
      profileHref="/mon-rh/fiche"
      photoEnabled={!!person}
      profile={profile}
      profileDetails={profileDetails}
      groups={groups}
      settingsGroups={settingsGroups}
      defaultTab={params.tab === 'tools' ? 'tools' : 'settings'}
      chatSwitch={chatSwitch}
      canManageGlobalDefault={Boolean(isSuperAdmin || capabilities?.accessManage)}
    />
  );
}
