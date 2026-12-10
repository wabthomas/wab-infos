import { redirect } from 'next/navigation';
import { RhAccountPage } from '@/components/redaction/rh/rh-account-page';
import { adminRoleBadge, buildAdminAccountGroups } from '@/lib/redaction/rh/account-menu';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { getMyCollaborator } from '@/lib/redaction/rh/database';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { isRhOnlyUser } from '@/lib/redaction/editorial-access';
import { requireRedactionUser, isRedactionSuperAdmin } from '@/lib/redaction/strapi-editor';

/** Onglet « Vous » de la gestion RH : compte de l’utilisateur et toutes les rubriques auxquelles il a accès. */
export default async function RhAccountMenuPage() {
  let capabilities;
  let user;
  try {
    user = await requireRedactionUser();
    capabilities = await getRhCapabilities();
  } catch {
    redirect('/');
  }
  const [flags, rhOnly, person] = await Promise.all([
    getRhFlags(),
    isRhOnlyUser(user),
    requireRhPrincipal().then((principal) => getMyCollaborator(principal)).catch(() => null),
  ]);
  const name = person ? `${person.lastName.toLocaleUpperCase('fr')} ${person.firstName}` : user.username;
  const badge = adminRoleBadge(capabilities);

  const groups = buildAdminAccountGroups({ flags, capabilities, rhOnly, hasPerson: !!person, isSuperAdmin: isRedactionSuperAdmin(user) });

  return <RhAccountPage name={name} email={user.email} badge={badge} profileHref={person ? '/mon-rh/fiche' : rhOnly ? null : '/profil'} photoEnabled={!!person} groups={groups} />;
}
