import type { RhFeatureKey } from './flags';
import type { RhCapabilities } from './permissions';

/** Menu de l’onglet « Vous » (espaces RH). Les icônes et teintes sont des clés : rendu côté client. */
export type AccountIcon = 'arrows' | 'badge' | 'bell' | 'book' | 'calendar' | 'camera' | 'clipboard' | 'lock' | 'sheet' | 'history' | 'home'
  | 'image' | 'dashboard' | 'mail' | 'chat' | 'message' | 'news' | 'pen' | 'settings' | 'sparkles' | 'check' | 'user' | 'users' | 'wallet'
  | 'phone' | 'palette' | 'key' | 'document';
export type AccountTone = 'blue' | 'violet' | 'green' | 'rose' | 'slate' | 'amber' | 'orange' | 'teal' | 'sky';
export interface AccountItem {
  href: string; label: string; text?: string; icon: AccountIcon; tone: AccountTone;
  /** Compteur affiché en pastille rouge, chargé côté client. */
  counter?: 'rh-notifications';
  /** Contrôle intégré à la ligne à la place d’un lien (href ignoré). */
  control?: 'theme';
}
export interface AccountGroup { title: string; items: AccountItem[] }
export type RhFlags = Record<RhFeatureKey, boolean>;

const when = (condition: boolean, item: AccountItem): AccountItem[] => (condition ? [item] : []);

export const PREFERENCES_GROUP_TITLE = 'Notifications et préférences';

/**
 * Groupe commun aux deux espaces, placé juste sous la carte profil. Sans fiche RH liée, les réglages
 * personnels passent par le profil rédaction (/profil), qui contient aussi le réglage push.
 */
export function buildPreferencesGroup({ flags, hasPerson }: { flags: RhFlags; hasPerson: boolean }): AccountGroup {
  const settings = hasPerson ? '/mon-rh/parametres' : '/profil';
  return { title: PREFERENCES_GROUP_TITLE, items: [
    ...when(flags.notificationsEnabled && hasPerson, { href: '/mon-rh/notifications', label: 'Notifications', text: 'Alertes RH et messages non lus', icon: 'bell', tone: 'rose', counter: 'rh-notifications' }),
    { href: `${hasPerson ? '/mon-rh/parametres' : '/profil'}#notifications`, label: 'Notifications push', text: 'Recevoir les alertes sur cet appareil', icon: 'phone', tone: 'sky' },
    { href: '#apparence', label: 'Apparence', text: 'Clair, sombre ou selon le téléphone', icon: 'palette', tone: 'violet', control: 'theme' },
    { href: settings, label: 'Préférences du compte', text: 'Mot de passe et sécurité', icon: 'key', tone: 'slate' },
  ] };
}

export const SPACE_GROUP_TITLE = 'Changer d’espace';

/** Accès à la Gestion RH : même règle que la mise en page /rh (au moins un droit RH). */
export function canOpenRhManagement(capabilities: RhCapabilities | null | undefined): boolean {
  return !!capabilities && (capabilities.teamRead || capabilities.financeRead || capabilities.hrManage || capabilities.financeManage || capabilities.accessManage);
}

/**
 * Bascule d’espace (révision 4, E), en tête de « Mon compte » : uniquement les espaces autorisés,
 * jamais l’espace courant. Rédaction masquée pour les comptes RH uniquement.
 */
export function buildSpaceGroup({ current, rhOnly, hasPerson, canManage }: { current: 'rh' | 'mon-rh'; rhOnly: boolean; hasPerson: boolean; canManage: boolean }): AccountGroup {
  return { title: SPACE_GROUP_TITLE, items: [
    ...when(!rhOnly, { href: '/', label: 'Rédaction', text: 'Articles, commentaires et statistiques', icon: 'news', tone: 'rose' }),
    ...when(current !== 'mon-rh' && hasPerson, { href: '/mon-rh', label: 'Mon espace RH', text: 'Présence, congés, fiche et paiements', icon: 'user', tone: 'violet' }),
    ...when(current !== 'rh' && canManage, { href: '/rh', label: 'Gestion RH', text: 'Équipe, validations et finances', icon: 'dashboard', tone: 'blue' }),
  ] };
}

/** Espace RH personnel (/mon-rh/plus). */
export function buildMyAccountGroups({ flags, rhOnly, hasPerson = true, canManage = false }: { flags: RhFlags; rhOnly: boolean; hasPerson?: boolean; canManage?: boolean }): AccountGroup[] {
  return [
    buildSpaceGroup({ current: 'mon-rh', rhOnly, hasPerson, canManage }),
    { title: 'Mon profil', items: [
      { href: '/mon-rh/fiche?edit=1', label: 'Photo et informations', text: 'Changer la photo, téléphone, adresse', icon: 'camera', tone: 'blue' },
      { href: '/mon-rh/fiche', label: 'Ma fiche', text: 'Fiche d’identification', icon: 'user', tone: 'violet' },
      ...when(flags.serviceCardsEnabled, { href: '/mon-rh/carte-service', label: 'Carte de service', text: 'Carte professionnelle recto-verso', icon: 'badge', tone: 'green' }),
      ...when(flags.cvEnabled, { href: '/mon-rh/cv', label: 'Mon CV', text: 'CV administratif signé, exports PDF et PNG', icon: 'book', tone: 'sky' }),
      ...when(!rhOnly && hasPerson, { href: '/profil', label: 'Profil rédaction', text: 'Compte auteur, nom et photo d’auteur', icon: 'pen', tone: 'rose' }),
    ] },
    buildPreferencesGroup({ flags, hasPerson }),
    { title: 'Mon travail', items: [
      { href: '/mon-rh/presence', label: 'Ma présence', text: 'Signer l’arrivée et la sortie', icon: 'check', tone: 'green' },
      { href: '/mon-rh/prestations', label: 'Mes prestations', text: 'Déclarer une journée', icon: 'clipboard', tone: 'blue' },
      { href: '/mon-rh/conges', label: 'Mes congés', text: 'Demander une absence', icon: 'calendar', tone: 'amber' },
      ...when(flags.chatEnabled, { href: '/mon-rh/chat', label: 'Chat RH', text: 'Groupe et discussions privées', icon: 'chat', tone: 'rose' }),
    ] },
    { title: 'Finances', items: [
      ...when(flags.financeEnabled, { href: '/mon-rh/remunerations', label: 'Mes rémunérations', text: 'Montants validés', icon: 'wallet', tone: 'green' }),
      ...when(flags.financeEnabled && flags.withdrawalsEnabled, { href: '/mon-rh/releve', label: 'Relevé de compte', text: 'À imprimer en PDF', icon: 'document', tone: 'blue' }),
      ...when(flags.financeEnabled && flags.withdrawalsEnabled, { href: '/mon-rh/retraits', label: 'Mes retraits', text: 'Soldes et demandes', icon: 'arrows', tone: 'sky' }),
      { href: '/mon-rh/paiements-anciens', label: 'Anciens paiements', text: 'Reconstituer vos paiements reçus', icon: 'history', tone: 'orange' },
    ] },
    { title: 'Documents et suivi', items: [
      ...when(flags.contractsEnabled, { href: '/mon-rh/contrats', label: 'Mes contrats', text: 'Lire et accepter mes contrats CDD/CDI', icon: 'lock', tone: 'violet' }),
      ...when(flags.documentsEnabled, { href: '/mon-rh/rapports', label: 'Mes rapports', text: 'Rapports mensuels validés', icon: 'sheet', tone: 'green' }),
      ...when(flags.documentsEnabled, { href: '/mon-rh/documents', label: 'Mes documents', text: 'Contrats et attestations', icon: 'sheet', tone: 'blue' }),
      ...when(flags.disputesEnabled, { href: '/mon-rh/contestations', label: 'Mes contestations', text: 'Signaler un désaccord', icon: 'message', tone: 'rose' }),
    ] },
  ];
}

/** Gestion RH (/rh/plus) : rubriques filtrées par droits et drapeaux. */
export function buildAdminAccountGroups({ flags, capabilities, rhOnly, hasPerson, isSuperAdmin = false }: { flags: RhFlags; capabilities: RhCapabilities; rhOnly: boolean; hasPerson: boolean; isSuperAdmin?: boolean }): AccountGroup[] {
  const hr = capabilities.hrManage && flags.rhEnabled;
  const finance = capabilities.financeRead && flags.financeEnabled;
  const admin = capabilities.accessManage;

  return [
    // « Mon espace RH » et « Retour à la rédaction » sont dans « Changer d’espace » (pas de doublon).
    buildSpaceGroup({ current: 'rh', rhOnly, hasPerson, canManage: true }),
    { title: 'Mon compte', items: [
      // Sans fiche RH, /profil est déjà la ligne « Préférences du compte » : pas de doublon.
      ...when(!rhOnly && hasPerson, { href: '/profil', label: 'Profil rédaction', text: 'Nom, e-mail et photo d’auteur', icon: 'pen', tone: 'blue' }),
      ...when(hr && flags.cvEnabled, { href: '/rh/cv', label: 'CV des collaborateurs', text: 'Demandes, validation et suivi des CV', icon: 'book', tone: 'sky' }),
    ] },
    buildPreferencesGroup({ flags, hasPerson }),
    { title: 'Équipe et suivi', items: [
      ...when(flags.chatEnabled && isSuperAdmin, { href: '/mon-rh/chat?from=rh', label: 'Chat RH', icon: 'chat', tone: 'rose' }),
      { href: '/rh', label: 'Vue d’ensemble', text: 'Indicateurs RH du jour', icon: 'dashboard', tone: 'blue' },
      ...when(capabilities.teamRead && flags.rhEnabled, { href: '/rh/equipe', label: 'Collaborateurs', text: 'Dossiers et comptes liés', icon: 'users', tone: 'violet' }),
      ...when(hr, { href: '/rh/prestations', label: 'Prestations', text: 'Déclarations et journées', icon: 'clipboard', tone: 'sky' }),
      ...when(hr, { href: '/rh/presence', label: 'Présence', text: 'Pointages signés par l’équipe', icon: 'check', tone: 'green' }),
      ...when(hr, { href: '/rh/conges', label: 'Congés', text: 'Demandes et validations', icon: 'calendar', tone: 'amber' }),
    ] },
    { title: 'Finances', items: [
      ...when(finance, { href: '/rh/remunerations', label: 'Rémunérations', text: 'Montants mensuels', icon: 'wallet', tone: 'green' }),
      ...when(finance, { href: '/rh/retraits', label: 'Retraits', text: 'Soldes et paiements', icon: 'arrows', tone: 'sky' }),
      ...when(finance, { href: '/rh/mouvements', label: 'Mouvements & Relevés', text: 'Dépôts, retraits, trésorerie et PDF', icon: 'document', tone: 'teal' }),
      ...when(finance, { href: '/rh/paiements-anciens', label: 'Paiements historiques', text: 'Rattrapage et bilan', icon: 'history', tone: 'orange' }),
      ...when(finance, { href: '/compta', label: 'Comptabilité', text: 'Journaux, écritures, balance & paie', icon: 'sheet', tone: 'blue' }),
      ...when(finance, { href: '/compta/rh', label: 'Rapprochement paie / compta', text: 'Lots de paie et écarts comptables', icon: 'wallet', tone: 'violet' }),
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
