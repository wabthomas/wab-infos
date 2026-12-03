import { RhAccountPage } from '@/components/redaction/rh/rh-account-page';
import { buildMyAccountGroups, canOpenRhManagement } from '@/lib/redaction/rh/account-menu';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { getMyCollaborator } from '@/lib/redaction/rh/database';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { isRhOnlyUser } from '@/lib/redaction/editorial-access';
import { requireRedactionUser } from '@/lib/redaction/strapi-editor';

/** Onglet « Vous » de l’espace RH personnel : profil et toutes les rubriques, comme un écran « Mon compte ». */
export default async function MyRhAccountPage() {
  const user = await requireRedactionUser();
  const [rhOnly, flags, person, capabilities] = await Promise.all([
    isRhOnlyUser(user),
    getRhFlags(),
    requireRhPrincipal().then((principal) => getMyCollaborator(principal)).catch(() => null),
    getRhCapabilities().catch(() => null),
  ]);
  const name = person ? `${person.lastName.toLocaleUpperCase('fr')} ${person.firstName}` : user.username;
  // Même règle que la carte profil du tableau de bord : poste · équipe, sinon « Collaborateur ».
  const badge = person ? [person.jobTitle, person.team].filter(Boolean).join(' · ') || 'Collaborateur' : 'Collaborateur';

  const groups = buildMyAccountGroups({ flags, rhOnly, hasPerson: !!person, canManage: canOpenRhManagement(capabilities) });

  return <RhAccountPage name={name} email={user.email} badge={badge} profileHref="/mon-rh/fiche" photoEnabled={!!person} groups={groups} />;
}
