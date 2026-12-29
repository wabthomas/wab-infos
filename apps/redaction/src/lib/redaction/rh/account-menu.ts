import type { RhFeatureKey } from './flags';
import type { RhCapabilities } from './permissions';

/** Menu de l’onglet « Vous » (espaces RH). Les icônes et teintes sont des clés : rendu côté client. */
export type AccountIcon =
  | 'arrows' | 'badge' | 'bell' | 'book' | 'briefcase' | 'calendar' | 'camera' | 'clipboard' | 'clock' | 'database' | 'lock' | 'lockKey' | 'sheet'
  | 'history' | 'home' | 'image' | 'dashboard' | 'mail' | 'chat' | 'message' | 'news' | 'pen' | 'settings' | 'sparkles' | 'check'
  | 'user' | 'users' | 'wallet' | 'phone' | 'palette' | 'key' | 'document' | 'shield' | 'scanFace' | 'globe';
export type AccountTone = 'blue' | 'violet' | 'green' | 'rose' | 'slate' | 'amber' | 'orange' | 'teal' | 'sky';
export interface AccountItem {
  href: string; label: string; text?: string; icon: AccountIcon; tone: AccountTone;
  /** Compteur affiché en pastille rouge, chargé côté client. */
  counter?: 'rh-notifications';
  /** Contrôle intégré à la ligne à la place d’un lien (href ignoré). */
  control?: 'theme' | 'app-theme' | 'language';
}
export const COVER_PRESETS = ['wab', 'ocean', 'emerald', 'sunset', 'slate'] as const;
export type CoverPreset = (typeof COVER_PRESETS)[number];

export interface ProfileSocialLinks {
  whatsapp: string;
  linkedin: string;
  twitter: string;
  facebook: string;
  instagram: string;
  website: string;
}

export interface RhAccountProfile {
  fullName: string;
  email: string;
  clientId: string;
  accountType: string;
  memberSinceYear: string;
  hasPhoto: boolean;
  canEditPhoto: boolean;
}

export interface RhProfileDetails extends RhAccountProfile {
  username: string;
  bioInfo: string;
  phone: string;
  workEmail: string;
  jobTitle: string;
  team: string;
  location: string;
  languages: string;
  specialty: string;
  coverPreset: CoverPreset;
  coverDataUrl: string | null;
  socialLinks: ProfileSocialLinks;
}

export interface AccountGroup { title: string; items: AccountItem[] }
export type RhFlags = Record<RhFeatureKey, boolean>;
export interface AccountSecurityMeta {
  timezone?: string;
  pinEnabled?: boolean;
  totpEnabled?: boolean;
  passkeysCount?: number;
  biometricFingerprint?: boolean;
  biometricFaceId?: boolean;
}

const when = (condition: boolean, item: AccountItem): AccountItem[] => (condition ? [item] : []);
const whenGroup = (condition: boolean, group: AccountGroup): AccountGroup[] => (condition ? [group] : []);

export const PREFERENCES_GROUP_TITLE = 'Notifications et préférences';

/**
 * Groupe Notifications & Préférences (onglet Paramètres du compte). Sans fiche RH liée, les réglages
 * personnels passent par le profil rédaction (/profil), qui contient aussi le réglage push.
 */
export function buildPreferencesGroup({ flags, hasPerson }: { flags: RhFlags; hasPerson: boolean }): AccountGroup {
  const settings = hasPerson ? '/mon-rh/parametres' : '/profil';
  return { title: PREFERENCES_GROUP_TITLE, items: [
    ...when(flags.notificationsEnabled && hasPerson, { href: '/mon-rh/notifications', label: 'Notifications', text: 'Alertes RH et messages non lus', icon: 'bell', tone: 'rose', counter: 'rh-notifications' }),
    { href: `${settings}#notifications`, label: 'Notifications push', text: 'Recevoir les alertes sur cet appareil', icon: 'phone', tone: 'sky' },
    { href: settings, label: 'Préférences des alertes', text: 'WhatsApp et catégories de notifications', icon: 'settings', tone: 'slate' },
  ] };
}

export const SPACE_GROUP_TITLE = 'Changer d’espace';

/** Accès à la Gestion RH : même règle que la mise en page /rh (au moins un droit RH). */
export function canOpenRhManagement(capabilities: RhCapabilities | null | undefined): boolean {
  return !!capabilities && (capabilities.teamRead || capabilities.financeRead || capabilities.hrManage || capabilities.financeManage || capabilities.accessManage);
}

/**
 * Bascule d’espace (révision 4, E) : uniquement les espaces autorisés, jamais l’espace courant.
 */
export function buildSpaceGroup({ current, rhOnly, hasPerson, canManage }: { current: 'rh' | 'mon-rh'; rhOnly: boolean; hasPerson: boolean; canManage: boolean }): AccountGroup {
  return { title: SPACE_GROUP_TITLE, items: [
    ...when(!rhOnly, { href: '/', label: 'Rédaction', text: 'Articles, commentaires et statistiques', icon: 'news', tone: 'rose' }),
    ...when(current !== 'mon-rh' && hasPerson, { href: '/mon-rh', label: 'Mon espace RH', text: 'Présence, congés, fiche et paiements', icon: 'user', tone: 'violet' }),
    ...when(current !== 'rh' && canManage, { href: '/rh', label: 'Gestion RH', text: 'Équipe, validations et finances', icon: 'dashboard', tone: 'blue' }),
  ] };
}

/** Onglet « Paramètres » (affiché par défaut sur /mon-rh/plus et /rh/plus) : sections organisées. */
export function buildAccountSettingsGroups({
  current,
  flags,
  rhOnly,
  hasPerson,
  canManage,
  security,
}: {
  current: 'rh' | 'mon-rh';
  flags: RhFlags;
  rhOnly: boolean;
  hasPerson: boolean;
  canManage: boolean;
  security?: AccountSecurityMeta;
}): AccountGroup[] {
  const passkeysCount = security?.passkeysCount ?? 0;
  const biometricText = security
    ? [security.biometricFingerprint && 'Empreinte', security.biometricFaceId && 'Face ID'].filter(Boolean).join(' · ') || 'Empreinte digitale & Face ID'
    : 'Empreinte digitale & Face ID';

  return [
    buildSpaceGroup({ current, rhOnly, hasPerson, canManage }),
    {
      title: 'Sécurité et connexion',
      items: [
        { href: '/mon-rh/parametres/pin', label: 'Code PIN', text: security?.pinEnabled ? 'Configuré (4–6 chiffres)' : 'Non configuré', icon: 'lockKey', tone: 'amber' },
        { href: '/mon-rh/parametres/mot-de-passe', label: 'Changer le mot de passe', text: '8 caractères minimum', icon: 'key', tone: 'blue' },
        { href: '/mon-rh/parametres/2fa', label: 'Double authentification (2FA)', text: security?.totpEnabled ? 'Activée (TOTP)' : 'Non activée', icon: 'shield', tone: 'green' },
        { href: '/mon-rh/parametres/passkeys', label: 'Passkeys', text: passkeysCount ? `${passkeysCount} clé${passkeysCount > 1 ? 's' : ''} enregistrée${passkeysCount > 1 ? 's' : ''}` : 'Ajouter une clé d’accès', icon: 'phone', tone: 'violet' },
        { href: '/mon-rh/parametres/biometrie', label: 'Authentification biométrique', text: biometricText, icon: 'scanFace', tone: 'teal' },
      ],
    },
    buildPreferencesGroup({ flags, hasPerson }),
    {
      title: 'Système, affichage et langue',
      items: [
        { href: '/mon-rh/parametres/fuseau-horaire', label: 'Fuseau horaire', text: security?.timezone || 'Africa/Kinshasa', icon: 'clock', tone: 'sky' },
        { href: '/mon-rh/parametres/cache', label: 'Purger le cache', text: 'Nettoyer les ressources hors-ligne', icon: 'database', tone: 'orange' },
        { href: '#apparence', label: 'Apparence', text: 'Clair, sombre ou selon le téléphone', icon: 'palette', tone: 'violet', control: 'theme' },
        { href: '#theme-app', label: 'Thème de l’application', text: '5 thèmes visuels WAB (style WhatsApp)', icon: 'sparkles', tone: 'rose', control: 'app-theme' },
        { href: '#langue', label: 'Langue', text: 'Français', icon: 'globe', tone: 'slate', control: 'language' },
      ],
    },
  ];
}

/** Onglet « Outils RH » (espace RH personnel /mon-rh/plus). */
export function buildMyAccountGroups({ flags, rhOnly, hasPerson = true }: { flags: RhFlags; rhOnly: boolean; hasPerson?: boolean; canManage?: boolean }): AccountGroup[] {
  return [
    { title: 'Mon profil', items: [
      { href: '/mon-rh/fiche?edit=1', label: 'Photo et informations', text: 'Changer la photo, téléphone, adresse', icon: 'camera', tone: 'blue' },
      { href: '/mon-rh/fiche', label: 'Ma fiche', text: 'Fiche d’identification', icon: 'user', tone: 'violet' },
      ...when(flags.serviceCardsEnabled, { href: '/mon-rh/carte-service', label: 'Carte de service', text: 'Carte professionnelle recto-verso', icon: 'badge', tone: 'green' }),
      ...when(flags.cvEnabled, { href: '/mon-rh/cv', label: 'Mon CV', text: 'CV administratif signé, exports PDF et PNG', icon: 'book', tone: 'sky' }),
      ...when(!rhOnly && hasPerson, { href: '/profil', label: 'Profil rédaction', text: 'Compte auteur, nom et photo d’auteur', icon: 'pen', tone: 'rose' }),
    ] },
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

/** Onglet « Outils RH » (Gestion RH /rh/plus) : rubriques filtrées par droits et drapeaux. */
export function buildAdminAccountGroups({ flags, capabilities, rhOnly, hasPerson, isSuperAdmin = false }: { flags: RhFlags; capabilities: RhCapabilities; rhOnly: boolean; hasPerson: boolean; isSuperAdmin?: boolean }): AccountGroup[] {
  const hr = capabilities.hrManage && flags.rhEnabled;
  const finance = capabilities.financeRead && flags.financeEnabled;
  const admin = capabilities.accessManage;

  return [
    { title: 'Mon compte', items: [
      ...when(!rhOnly && hasPerson, { href: '/profil', label: 'Profil rédaction', text: 'Nom, e-mail et photo d’auteur', icon: 'pen', tone: 'blue' }),
      ...when(hr && flags.cvEnabled, { href: '/rh/cv', label: 'CV des collaborateurs', text: 'Demandes, validation et suivi des CV', icon: 'book', tone: 'sky' }),
    ] },
    { title: 'Équipe et suivi', items: [
      ...when(flags.chatEnabled && isSuperAdmin, { href: '/mon-rh/chat?from=rh', label: 'Chat RH', icon: 'chat', tone: 'rose' }),
      { href: '/rh', label: 'Vue d’ensemble', text: 'Indicateurs RH du jour', icon: 'dashboard', tone: 'blue' },
      ...when(capabilities.teamRead && flags.rhEnabled, { href: '/rh/equipe', label: 'Collaborateurs', text: 'Dossiers et comptes liés', icon: 'users', tone: 'violet' }),
      ...when(hr, { href: '/rh/prestations', label: 'Prestations', text: 'Déclarations et journées', icon: 'clipboard', tone: 'sky' }),
      ...when(hr, { href: '/rh/presence', label: 'Présence', text: 'Pointages signés par l’équipe', icon: 'check', tone: 'green' }),
      ...when(hr, { href: '/rh/conges', label: 'Congés', text: 'Demandes et validations', icon: 'calendar', tone: 'amber' }),
    ] },
    ...whenGroup(hr, {
      title: 'Recrutement & Emploi',
      items: [
        { href: '/rh/emploi', label: 'Offres d’emploi', text: 'Publier, modifier et importer des offres', icon: 'briefcase', tone: 'blue' },
        { href: '/rh/emploi/candidatures', label: 'Candidatures reçues', text: 'Consulter les CV et mettre à jour le suivi', icon: 'clipboard', tone: 'green' },
        { href: '/rh/emploi/entreprises', label: 'Entreprises partenaires', text: 'Organisations et recruteurs vérifiés', icon: 'users', tone: 'violet' },
        { href: '/rh/emploi/alertes', label: 'Alertes & signalements', text: 'Abonnés aux alertes et modération', icon: 'bell', tone: 'amber' },
      ],
    }),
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
