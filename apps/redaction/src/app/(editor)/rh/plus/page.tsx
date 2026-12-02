import { redirect } from 'next/navigation';
import { RhAccountPage, type AccountGroup, type AccountItem } from '@/components/redaction/rh/rh-account-page';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { getMyCollaborator } from '@/lib/redaction/rh/database';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { isRhOnlyUser } from '@/lib/redaction/editorial-access';
import { requireRedactionUser } from '@/lib/redaction/strapi-editor';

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
  const badge = capabilities.accessManage ? 'Administrateur' : capabilities.hrManage ? 'Gestionnaire RH' : capabilities.financeManage ? 'Gestionnaire finances' : 'Consultation RH';
  const hr = capabilities.hrManage && flags.rhEnabled;
  const finance = capabilities.financeRead && flags.financeEnabled;
  const admin = capabilities.accessManage;
  const when = (condition: boolean, item: AccountItem): AccountItem[] => (condition ? [item] : []);

  const groups: AccountGroup[] = [
    { title: 'Mon compte', items: [
      ...when(!!person, { href: '/mon-rh', label: 'Mon espace RH', text: 'Présence, congés, fiche et paiements', icon: 'user', tone: 'violet' }),
      ...when(!rhOnly, { href: '/profil', label: 'Mon profil', text: 'Nom, e-mail, photo et mot de passe', icon: 'pen', tone: 'blue' }),
      ...when(!rhOnly, { href: '/', label: 'Retour à la rédaction', text: 'Articles, commentaires et statistiques', icon: 'news', tone: 'slate' }),
    ] },
    { title: 'Équipe et suivi', items: [
      { href: '/rh', label: 'Vue d’ensemble', text: 'Indicateurs RH du jour', icon: 'dashboard', tone: 'blue' },
      ...when(capabilities.teamRead && flags.rhEnabled, { href: '/rh/equipe', label: 'Collaborateurs', text: 'Dossiers et comptes liés', icon: 'users', tone: 'violet' }),
      ...when(hr, { href: '/rh/prestations', label: 'Prestations', text: 'Déclarations et journées', icon: 'clipboard', tone: 'sky' }),
      ...when(hr, { href: '/rh/presence', label: 'Présence', text: 'Pointages signés par l’équipe', icon: 'check', tone: 'green' }),
      ...when(hr, { href: '/rh/conges', label: 'Congés', text: 'Demandes et validations', icon: 'calendar', tone: 'amber' }),
    ] },
    { title: 'Finances', items: [
      ...when(finance, { href: '/rh/remunerations', label: 'Rémunérations', text: 'Montants mensuels', icon: 'wallet', tone: 'green' }),
      ...when(finance, { href: '/rh/retraits', label: 'Retraits', text: 'Soldes et paiements', icon: 'arrows', tone: 'sky' }),
      ...when(finance, { href: '/rh/paiements-anciens', label: 'Paiements historiques', text: 'Rattrapage et bilan', icon: 'history', tone: 'orange' }),
    ] },
    { title: 'Administration', items: [
      ...when(hr, { href: '/rh/rapports', label: 'Rapports', text: admin ? 'Rapport mensuel IA et exports' : 'Exports journalisés', icon: 'sparkles', tone: 'violet' }),
      ...when(admin && flags.contractsEnabled, { href: '/rh/contrats', label: 'Contrats CDD / CDI', text: 'Préparer et approuver les contrats', icon: 'lock', tone: 'blue' }),
      ...when(admin && flags.documentsEnabled, { href: '/rh/documents', label: 'Documents', text: 'Contrats et attestations', icon: 'sheet', tone: 'teal' }),
      ...when(admin, { href: '/rh/correspondance', label: 'Correspondance RH', text: 'Lettres et communiqués officiels', icon: 'mail', tone: 'amber' }),
      ...when(admin && flags.disputesEnabled, { href: '/rh/contestations', label: 'Contestations', text: 'Recours des collaborateurs', icon: 'message', tone: 'rose' }),
      ...when(admin, { href: '/rh/medias', label: 'Bibliothèque des médias', text: 'Visuels partagés', icon: 'image', tone: 'orange' }),
      ...when(hr, { href: '/rh/audit', label: 'Journal', text: 'Historique des actions RH', icon: 'book', tone: 'slate' }),
      ...when(admin, { href: '/rh/parametres', label: 'Paramètres RH', text: 'Entreprise, documents et accès', icon: 'settings', tone: 'slate' }),
    ] },
  ];

  return <RhAccountPage name={name} email={user.email} badge={badge} profileHref={person ? '/mon-rh/fiche' : rhOnly ? null : '/profil'} photoEnabled={!!person} groups={groups} />;
}
