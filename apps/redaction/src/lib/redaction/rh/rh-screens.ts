/**
 * Table unique des écrans RH : titre (mobile et ordinateur), page parente pour la flèche retour,
 * et visibilité de la barre basse mobile. Module pur (aucune dépendance) : partagé par le shell,
 * le menu latéral, la navigation retour et les tests.
 */

export interface RhScreen { title: string; eyebrow: string }

export const RH_SCREENS: Record<string, RhScreen> = {
  '/rh': { eyebrow: 'ESPACE DE TRAVAIL', title: 'Ressources humaines' },
  '/rh/equipe': { eyebrow: 'ÉQUIPE', title: 'Collaborateurs' },
  '/rh/prestations': { eyebrow: 'SUIVI QUOTIDIEN', title: 'Prestations' },
  '/rh/presence': { eyebrow: 'TEMPS DE TRAVAIL', title: 'Présence' },
  '/rh/conges': { eyebrow: 'TEMPS & DISPONIBILITÉ', title: 'Congés et absences' },
  '/rh/remunerations': { eyebrow: 'SUIVI FINANCIER', title: 'Rémunérations' },
  '/rh/paiements-anciens': { eyebrow: 'RECONSTITUTION', title: 'Paiements historiques' },
  '/rh/retraits': { eyebrow: 'SUIVI FINANCIER', title: 'Retraits' },
  '/rh/mouvements': { eyebrow: 'SUIVI FINANCIER', title: 'Mouvements & Relevés' },
  '/rh/releves': { eyebrow: 'SUIVI FINANCIER', title: 'Relevés de compte' },
  '/rh/documents': { eyebrow: 'ESPACE CONFIDENTIEL', title: 'Documents' },
  '/rh/medias': { eyebrow: 'VISUELS PARTAGÉS', title: 'Bibliothèque des médias' },
  '/rh/contrats': { eyebrow: 'GESTION CONTRACTUELLE', title: 'Contrats CDD / CDI' },
  '/rh/correspondance': { eyebrow: 'RÉDACTION OFFICIELLE', title: 'Correspondance RH' },
  '/rh/contestations': { eyebrow: 'ÉCOUTE & RECOURS', title: 'Contestations' },
  '/rh/cv': { eyebrow: 'ÉQUIPE', title: 'CV des collaborateurs' },
  '/rh/rapports': { eyebrow: 'SUIVI RH', title: 'Rapports' },
  '/rh/chat': { eyebrow: 'MESSAGES REÇUS', title: 'Messages au RH' },
  '/rh/audit': { eyebrow: 'TRAÇABILITÉ', title: 'Journal' },
  '/rh/acces': { eyebrow: 'ADMINISTRATION', title: 'Accès RH' },
  '/rh/parametres': { eyebrow: 'ADMINISTRATION', title: 'Paramètres RH' },
  '/rh/emploi': { eyebrow: 'RECRUTEMENT & EMPLOI', title: 'Offres d’emploi' },
  '/rh/emploi/candidatures': { eyebrow: 'RECRUTEMENT & EMPLOI', title: 'Candidatures reçues' },
  '/rh/emploi/entreprises': { eyebrow: 'RECRUTEMENT & EMPLOI', title: 'Entreprises partenaires' },
  '/rh/emploi/alertes': { eyebrow: 'RECRUTEMENT & EMPLOI', title: 'Alertes & signalements' },
  '/rh/plus': { eyebrow: 'MON COMPTE', title: 'Mon compte' },
  '/mon-rh': { eyebrow: 'MON ESPACE', title: 'Mon espace RH' },
  '/mon-rh/conges': { eyebrow: 'TEMPS & DISPONIBILITÉ', title: 'Mes congés' },
  '/mon-rh/prestations': { eyebrow: 'SUIVI QUOTIDIEN', title: 'Mes prestations' },
  '/mon-rh/presence': { eyebrow: 'TEMPS DE TRAVAIL', title: 'Ma présence' },
  '/mon-rh/fiche': { eyebrow: 'IDENTIFICATION', title: 'Ma fiche' },
  '/mon-rh/carte-service': { eyebrow: 'IDENTIFICATION', title: 'Ma carte de service' },
  '/mon-rh/chat': { eyebrow: 'ÉQUIPE', title: 'Chat RH' },
  '/mon-rh/remunerations': { eyebrow: 'SUIVI FINANCIER', title: 'Mes rémunérations' },
  '/mon-rh/paiements-anciens': { eyebrow: 'RECONSTITUTION', title: 'Anciens paiements' },
  '/mon-rh/retraits': { eyebrow: 'SUIVI FINANCIER', title: 'Mes retraits' },
  '/mon-rh/contrats': { eyebrow: 'ACCORD PERSONNEL', title: 'Mes contrats' },
  '/mon-rh/cv': { eyebrow: 'IDENTIFICATION', title: 'Mon CV' },
  '/mon-rh/rapports': { eyebrow: 'SUIVI MENSUEL', title: 'Mes rapports d’activité' },
  '/mon-rh/documents': { eyebrow: 'ESPACE CONFIDENTIEL', title: 'Mes documents' },
  '/mon-rh/contestations': { eyebrow: 'ÉCOUTE & RECOURS', title: 'Mes contestations' },
  '/mon-rh/notifications': { eyebrow: 'SUIVI', title: 'Mes notifications' },
  '/mon-rh/youtube': { eyebrow: 'PERFORMANCES NUMÉRIQUES', title: 'Mes vidéos YouTube' },
  '/mon-rh/parametres': { eyebrow: 'MON COMPTE', title: 'Préférences' },
  '/mon-rh/parametres/fuseau-horaire': { eyebrow: 'PARAMÈTRES', title: 'Fuseau horaire' },
  '/mon-rh/parametres/cache': { eyebrow: 'PARAMÈTRES', title: 'Purger le cache' },
  '/mon-rh/parametres/pin': { eyebrow: 'SÉCURITÉ', title: 'Code PIN' },
  '/mon-rh/parametres/mot-de-passe': { eyebrow: 'SÉCURITÉ', title: 'Mot de passe' },
  '/mon-rh/parametres/2fa': { eyebrow: 'SÉCURITÉ', title: 'Authentification 2FA' },
  '/mon-rh/parametres/passkeys': { eyebrow: 'SÉCURITÉ', title: 'Passkeys' },
  '/mon-rh/parametres/biometrie': { eyebrow: 'SÉCURITÉ', title: 'Empreinte & Face ID' },
  '/mon-rh/plus': { eyebrow: 'MON COMPTE', title: 'Mon compte' },
};

/** Écrans à identifiant : titre propre et parent logique. */
const DYNAMIC: Array<{ pattern: RegExp; screen: RhScreen; parent: string }> = [
  { pattern: /^\/rh\/equipe\/[^/]+\/fiche$/, screen: { eyebrow: 'ÉQUIPE', title: 'Fiche collaborateur' }, parent: '/rh/equipe' },
  { pattern: /^\/rh\/equipe\/[^/]+\/carte$/, screen: { eyebrow: 'ÉQUIPE', title: 'Carte de service' }, parent: '/rh/equipe' },
  { pattern: /^\/rh\/equipe\/[^/]+\/cv$/, screen: { eyebrow: 'ÉQUIPE', title: 'CV du collaborateur' }, parent: '/rh/equipe' },
  { pattern: /^\/rh\/equipe\/[^/]+\/cv\/[^/]+$/, screen: { eyebrow: 'ÉQUIPE', title: 'Version du CV' }, parent: '/rh/equipe' },
  { pattern: /^\/mon-rh\/cv\/version\/[^/]+$/, screen: { eyebrow: 'IDENTIFICATION', title: 'Version du CV' }, parent: '/mon-rh/cv' },
  { pattern: /^\/mon-rh\/cv\/[^/]+$/, screen: { eyebrow: 'IDENTIFICATION', title: 'Mon CV' }, parent: '/mon-rh/cv' },
  { pattern: /^\/mon-rh\/recu\/[^/]+$/, screen: { eyebrow: 'SUIVI FINANCIER', title: 'Reçu de paiement' }, parent: '/mon-rh/remunerations' },
  { pattern: /^\/mon-rh\/releve$/, screen: { eyebrow: 'SUIVI FINANCIER', title: 'Relevé de compte' }, parent: '/mon-rh/remunerations' },
];

/** Parents explicites (sinon : accueil de l’espace). */
const PARENTS: Record<string, string> = {
  '/mon-rh/parametres': '/mon-rh/plus',
  '/mon-rh/parametres/fuseau-horaire': '/mon-rh/plus',
  '/mon-rh/parametres/cache': '/mon-rh/plus',
  '/mon-rh/parametres/pin': '/mon-rh/plus',
  '/mon-rh/parametres/mot-de-passe': '/mon-rh/plus',
  '/mon-rh/parametres/2fa': '/mon-rh/plus',
  '/mon-rh/parametres/passkeys': '/mon-rh/plus',
  '/mon-rh/parametres/biometrie': '/mon-rh/plus',
  '/rh/emploi/candidatures': '/rh/emploi',
  '/rh/emploi/entreprises': '/rh/emploi',
  '/rh/emploi/alertes': '/rh/emploi',
};

/** Destinations de la barre basse : elles gardent la barre en plus de la flèche (décision n° 6). */
export const RH_BAR_SCREENS: readonly string[] = [
  '/rh', '/rh/equipe', '/rh/presence', '/rh/remunerations', '/rh/plus',
  '/mon-rh', '/mon-rh/presence', '/mon-rh/prestations', '/mon-rh/remunerations', '/mon-rh/plus',
];

/** Écrans titrés : la flèche de retour reste disponible y compris sur « Mon compte ». */
export const RH_NO_BACK_SCREENS: readonly string[] = [];

/** Écrans avec leur propre bouton d’action fixé en bas : pas de bouton flottant par-dessus. */
/** Révision 5 : écrans admin avec bouton d’action fixé en bas (« Enregistrer une demande », « Déclarer… »). */
/** Révision 5b : Présence (« Correction directe » au-dessus de la barre). */
export const RH_NO_FAB_SCREENS: readonly string[] = [
  '/mon-rh/parametres',
  '/mon-rh/contestations',
  '/rh/conges',
  '/rh/prestations',
  '/rh/presence',
  '/rh/contestations',
  '/rh/chat',
];

export type RhSpace = 'rh' | 'mon-rh';

export interface RhScreenInfo {
  space: RhSpace;
  title: string;
  eyebrow: string;
  /** Accueil de l’espace : pas de flèche. */
  home: boolean;
  /** Page parente logique (null sur l’accueil). */
  parent: string | null;
  showBack: boolean;
  showBar: boolean;
  /** Boutons flottants (Chat RH, paramètres du site) autorisés sur cet écran. */
  showFab: boolean;
}

function normalize(pathname: string): string {
  const clean = pathname.split(/[?#]/)[0] || '/';
  return clean.length > 1 ? clean.replace(/\/+$/, '') : clean;
}

export function rhSpaceOf(pathname: string): RhSpace | null {
  const path = normalize(pathname);
  if (path === '/mon-rh' || path.startsWith('/mon-rh/')) return 'mon-rh';
  if (path === '/rh' || path.startsWith('/rh/')) return 'rh';
  return null;
}

/** Informations d’un écran RH ; null hors des espaces RH. */
export function rhScreenInfo(pathname: string): RhScreenInfo | null {
  const path = normalize(pathname);
  const space = rhSpaceOf(path);
  if (!space) return null;
  const root = `/${space}`;
  const home = path === root;
  const dynamic = DYNAMIC.find((entry) => entry.pattern.test(path));
  // Écran inconnu : titre de la rubrique parente la plus proche, sinon de l’espace.
  const section = path.split('/').slice(0, 3).join('/');
  const screen = RH_SCREENS[path] ?? dynamic?.screen ?? RH_SCREENS[section] ?? RH_SCREENS[root];
  const parent = home ? null : PARENTS[path] ?? dynamic?.parent ?? (RH_SCREENS[path] || section === path ? root : RH_SCREENS[section] ? section : root);
  return {
    space,
    title: screen.title,
    eyebrow: screen.eyebrow,
    home,
    parent,
    showBack: !home && !RH_NO_BACK_SCREENS.includes(path),
    showBar: RH_BAR_SCREENS.includes(path),
    showFab: !RH_NO_FAB_SCREENS.includes(path),
  };
}
