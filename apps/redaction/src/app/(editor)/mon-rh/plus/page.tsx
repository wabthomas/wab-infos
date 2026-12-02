import { RhAccountPage, type AccountGroup } from '@/components/redaction/rh/rh-account-page';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { getMyCollaborator } from '@/lib/redaction/rh/database';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { isRhOnlyUser } from '@/lib/redaction/editorial-access';
import { requireRedactionUser } from '@/lib/redaction/strapi-editor';

/** Onglet « Vous » de l’espace RH personnel : profil et toutes les rubriques, comme un écran « Mon compte ». */
export default async function MyRhAccountPage() {
  const user = await requireRedactionUser();
  const [rhOnly, flags, person] = await Promise.all([
    isRhOnlyUser(user),
    getRhFlags(),
    requireRhPrincipal().then((principal) => getMyCollaborator(principal)).catch(() => null),
  ]);
  const name = person ? `${person.lastName.toLocaleUpperCase('fr')} ${person.firstName}` : user.username;
  const badge = person?.jobTitle || 'Collaborateur';

  const groups: AccountGroup[] = [
    { title: 'Mon profil', items: [
      { href: '/mon-rh/fiche?edit=1', label: 'Photo et informations', text: 'Changer la photo, téléphone, adresse', icon: 'camera', tone: 'blue' },
      { href: '/mon-rh/fiche', label: 'Ma fiche', text: 'Fiche d’identification', icon: 'user', tone: 'violet' },
      ...(flags.serviceCardsEnabled ? [{ href: '/mon-rh/carte-service', label: 'Carte de service', text: 'Carte professionnelle recto-verso', icon: 'badge', tone: 'green' } as const] : []),
      ...(!rhOnly ? [{ href: '/profil', label: 'Profil rédaction', text: 'Compte auteur et mot de passe', icon: 'pen', tone: 'rose' } as const] : []),
      { href: '/mon-rh/parametres', label: 'Préférences', text: 'Apparence, notifications, sécurité', icon: 'settings', tone: 'slate' },
    ] },
    { title: 'Mon travail', items: [
      { href: '/mon-rh/presence', label: 'Ma présence', text: 'Signer l’arrivée et la sortie', icon: 'check', tone: 'green' },
      { href: '/mon-rh/prestations', label: 'Mes prestations', text: 'Déclarer une journée', icon: 'clipboard', tone: 'blue' },
      { href: '/mon-rh/conges', label: 'Mes congés', text: 'Demander une absence', icon: 'calendar', tone: 'amber' },
      ...(flags.chatEnabled ? [{ href: '/mon-rh/chat', label: 'Chat RH', text: 'Groupe et discussions privées', icon: 'chat', tone: 'teal' } as const] : []),
    ] },
    { title: 'Finances', items: [
      ...(flags.financeEnabled ? [{ href: '/mon-rh/remunerations', label: 'Mes rémunérations', text: 'Montants validés', icon: 'wallet', tone: 'green' } as const] : []),
      ...(flags.financeEnabled && flags.withdrawalsEnabled ? [{ href: '/mon-rh/retraits', label: 'Mes retraits', text: 'Soldes et demandes', icon: 'arrows', tone: 'sky' } as const] : []),
      { href: '/mon-rh/paiements-anciens', label: 'Anciens paiements', text: 'Reconstituer vos paiements reçus', icon: 'history', tone: 'orange' },
    ] },
    { title: 'Documents et suivi', items: [
      ...(flags.contractsEnabled ? [{ href: '/mon-rh/contrats', label: 'Mes contrats', text: 'Lire et accepter mes contrats CDD/CDI', icon: 'lock', tone: 'violet' } as const] : []),
      ...(flags.documentsEnabled ? [{ href: '/mon-rh/documents', label: 'Mes documents', text: 'Contrats et attestations', icon: 'sheet', tone: 'blue' } as const] : []),
      ...(flags.notificationsEnabled ? [{ href: '/mon-rh/notifications', label: 'Mes notifications', text: 'Événements RH', icon: 'bell', tone: 'green' } as const] : []),
      ...(flags.disputesEnabled ? [{ href: '/mon-rh/contestations', label: 'Mes contestations', text: 'Signaler un désaccord', icon: 'message', tone: 'rose' } as const] : []),
    ] },
  ];

  return <RhAccountPage name={name} email={user.email} badge={badge} profileHref="/mon-rh/fiche" photoEnabled={!!person} groups={groups} />;
}
