import type { RhFeatureKey } from './flags';
import type { RhCapabilities } from './permissions';

/** Menu de l’onglet « Vous » (espaces RH). Les icônes et teintes sont des clés : rendu côté client. */
export type AccountIcon = 'arrows' | 'badge' | 'bell' | 'book' | 'calendar' | 'camera' | 'clipboard' | 'lock' | 'sheet' | 'history' | 'home'
  | 'image' | 'dashboard' | 'mail' | 'chat' | 'message' | 'news' | 'pen' | 'settings' | 'sparkles' | 'check' | 'user' | 'users' | 'wallet';
export type AccountTone = 'blue' | 'violet' | 'green' | 'rose' | 'slate' | 'amber' | 'orange' | 'teal' | 'sky';
export interface AccountItem { href: string; label: string; text?: string; icon: AccountIcon; tone: AccountTone }
export interface AccountGroup { title: string; items: AccountItem[] }
export type RhFlags = Record<RhFeatureKey, boolean>;

const when = (condition: boolean, item: AccountItem): AccountItem[] => (condition ? [item] : []);

/** Espace RH personnel (/mon-rh/plus). */
export function buildMyAccountGroups({ flags, rhOnly }: { flags: RhFlags; rhOnly: boolean }): AccountGroup[] {
  return [
    { title: 'Mon profil', items: [
      { href: '/mon-rh/fiche?edit=1', label: 'Photo et informations', text: 'Changer la photo, téléphone, adresse', icon: 'camera', tone: 'blue' },
      { href: '/mon-rh/fiche', label: 'Ma fiche', text: 'Fiche d’identification', icon: 'user', tone: 'violet' },
      ...when(flags.serviceCardsEnabled, { href: '/mon-rh/carte-service', label: 'Carte de service', text: 'Carte professionnelle recto-verso', icon: 'badge', tone: 'green' }),
      ...when(!rhOnly, { href: '/profil', label: 'Profil rédaction', text: 'Compte auteur et mot de passe', icon: 'pen', tone: 'rose' }),
      { href: '/mon-rh/parametres', label: 'Préférences', text: 'Apparence, notifications, sécurité', icon: 'settings', tone: 'slate' },
    ] },
    { title: 'Mon travail', items: [
      { href: '/mon-rh/presence', label: 'Ma présence', text: 'Signer l’arrivée et la sortie', icon: 'check', tone: 'green' },
      { href: '/mon-rh/prestations', label: 'Mes prestations', text: 'Déclarer une journée', icon: 'clipboard', tone: 'blue' },
      { href: '/mon-rh/conges', label: 'Mes congés', text: 'Demander une absence', icon: 'calendar', tone: 'amber' },
      ...when(flags.chatEnabled, { href: '/mon-rh/chat', label: 'Chat RH', text: 'Groupe et discussions privées', icon: 'chat', tone: 'teal' }),
    ] },
    { title: 'Finances', items: [
      ...when(flags.financeEnabled, { href: '/mon-rh/remunerations', label: 'Mes rémunérations', text: 'Montants validés', icon: 'wallet', tone: 'green' }),
      ...when(flags.financeEnabled && flags.withdrawalsEnabled, { href: '/mon-rh/retraits', label: 'Mes retraits', text: 'Soldes et demandes', icon: 'arrows', tone: 'sky' }),
      { href: '/mon-rh/paiements-anciens', label: 'Anciens paiements', text: 'Reconstituer vos paiements reçus', icon: 'history', tone: 'orange' },
    ] },
    { title: 'Documents et suivi', items: [
      ...when(flags.contractsEnabled, { href: '/mon-rh/contrats', label: 'Mes contrats', text: 'Lire et accepter mes contrats CDD/CDI', icon: 'lock', tone: 'violet' }),
      ...when(flags.documentsEnabled, { href: '/mon-rh/documents', label: 'Mes documents', text: 'Contrats et attestations', icon: 'sheet', tone: 'blue' }),
      ...when(flags.notificationsEnabled, { href: '/mon-rh/notifications', label: 'Mes notifications', text: 'Événements RH', icon: 'bell', tone: 'green' }),
      ...when(flags.disputesEnabled, { href: '/mon-rh/contestations', label: 'Mes contestations', text: 'Signaler un désaccord', icon: 'message', tone: 'rose' }),
    ] },
  ];
}

/** Gestion RH (/rh/plus) : rubriques filtrées par droits et drapeaux. */
export function buildAdminAccountGroups({ flags, capabilities, rhOnly, hasPerson }: { flags: RhFlags; capabilities: RhCapabilities; rhOnly: boolean; hasPerson: boolean }): AccountGroup[] {
  const hr = capabilities.hrManage && flags.rhEnabled;
  const finance = capabilities.financeRead && flags.financeEnabled;
  const admin = capabilities.accessManage;

  return [
    { title: 'Mon compte', items: [
      ...when(hasPerson, { href: '/mon-rh', label: 'Mon espace RH', text: 'Présence, congés, fiche et paiements', icon: 'user', tone: 'violet' }),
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
}

/** Badge de rôle affiché sous le nom (gestion RH). */
export function adminRoleBadge(capabilities: RhCapabilities): string {
  return capabilities.accessManage ? 'Administrateur' : capabilities.hrManage ? 'Gestionnaire RH' : capabilities.financeManage ? 'Gestionnaire finances' : 'Consultation RH';
}
