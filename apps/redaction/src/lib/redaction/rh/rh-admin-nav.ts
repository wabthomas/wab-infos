import type { RhFeatureKey } from './flags';
import type { RhCapabilities } from './permissions';

export type AdminRhIconKey =
  | 'dashboard'
  | 'users'
  | 'clipboard'
  | 'check'
  | 'calendar'
  | 'book'
  | 'wallet'
  | 'arrows'
  | 'history'
  | 'file'
  | 'spreadsheet'
  | 'lock'
  | 'image'
  | 'chat'
  | 'message'
  | 'settings'
  | 'user'
  | 'calculator'
  | 'scale'
  | 'briefcase';

export interface AdminRhSubItem {
  href: string;
  label: string;
  icon: AdminRhIconKey;
  exact?: boolean;
}

export interface AdminRhGroup {
  id: string;
  label: string;
  icon: AdminRhIconKey;
  items: AdminRhSubItem[];
}

export interface AdminRhNavStructure {
  overview: AdminRhSubItem;
  groups: AdminRhGroup[];
  account: AdminRhSubItem;
}

export type RhFlagsMap = Record<RhFeatureKey, boolean>;

export function isRhAdminNavActive(pathname: string, href: string, exact?: boolean): boolean {
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function buildAdminRhNavStructure({
  capabilities,
  flags,
  isSuperAdmin = false,
}: {
  capabilities?: RhCapabilities | null;
  flags?: Partial<RhFlagsMap> | null;
  isSuperAdmin?: boolean;
}): AdminRhNavStructure {
  const rhOn = flags?.rhEnabled !== false;
  const financeOn = flags?.financeEnabled !== false;
  const docsOn = Boolean(flags?.documentsEnabled);
  const contractsOn = Boolean(flags?.contractsEnabled);
  const disputesOn = Boolean(flags?.disputesEnabled);
  const chatOn = Boolean(flags?.chatEnabled);
  const cvOn = flags?.cvEnabled !== false;

  const groups: AdminRhGroup[] = [];

  if (capabilities?.teamRead && rhOn) {
    const items: AdminRhSubItem[] = [
      { href: '/rh/equipe', label: 'Collaborateurs', icon: 'users' },
    ];
    if (capabilities.hrManage) {
      items.push(
        { href: '/rh/prestations', label: 'Prestations', icon: 'clipboard' },
        { href: '/rh/presence', label: 'Présence', icon: 'check' },
        { href: '/rh/conges', label: 'Congés', icon: 'calendar' },
      );
      if (cvOn) items.push({ href: '/rh/cv', label: 'CV collaborateurs', icon: 'book' });
    }
    groups.push({ id: 'equipe', label: 'Équipe & suivi', icon: 'users', items });
  }

  if (capabilities?.hrManage && rhOn) {
    groups.push({
      id: 'emploi',
      label: 'Recrutement & Emploi',
      icon: 'briefcase',
      items: [
        { href: '/rh/emploi', label: 'Offres d’emploi', icon: 'briefcase', exact: true },
        { href: '/rh/emploi/candidatures', label: 'Candidatures', icon: 'clipboard' },
        { href: '/rh/emploi/entreprises', label: 'Entreprises', icon: 'users' },
        { href: '/rh/emploi/alertes', label: 'Alertes & signalements', icon: 'settings' },
      ],
    });
  }

  if (capabilities?.financeRead && financeOn) {
    groups.push({
      id: 'finances',
      label: 'Finances & trésorerie',
      icon: 'wallet',
      items: [
        { href: '/rh/remunerations', label: 'Rémunérations', icon: 'wallet' },
        { href: '/rh/retraits', label: 'Retraits', icon: 'arrows' },
        { href: '/rh/mouvements', label: 'Mouvements & relevés', icon: 'spreadsheet' },
        { href: '/rh/releves', label: 'Relevés de compte', icon: 'file' },
        { href: '/rh/paiements-anciens', label: 'Paiements historiques', icon: 'history' },
        { href: '/compta', label: 'Comptabilité', icon: 'calculator', exact: true },
        { href: '/compta/ecritures', label: 'Écritures comptables', icon: 'book' },
        { href: '/compta/rapports/balance', label: 'Balance & grand livre', icon: 'scale' },
        { href: '/compta/rh', label: 'Rapprochement paie', icon: 'users' },
        { href: '/compta/parametres', label: 'Paramètres comptables', icon: 'settings' },
      ],
    });
  }

  if (capabilities?.accessManage) {
    const items: AdminRhSubItem[] = [];
    if (docsOn) items.push({ href: '/rh/documents', label: 'Documents', icon: 'lock' });
    if (contractsOn) items.push({ href: '/rh/contrats', label: 'Contrats CDD / CDI', icon: 'lock' });
    items.push(
      { href: '/rh/correspondance', label: 'Correspondance', icon: 'spreadsheet' },
      { href: '/rh/medias', label: 'Bibliothèque des médias', icon: 'image' },
    );
    groups.push({ id: 'documents', label: 'Documents & dossiers', icon: 'lock', items });
  }

  const commItems: AdminRhSubItem[] = [];
  if ((capabilities?.teamRead || isSuperAdmin) && chatOn) {
    commItems.push({ href: '/rh/chat', label: 'Messages au RH', icon: 'chat' });
  }
  if (capabilities?.accessManage && disputesOn) {
    commItems.push({ href: '/rh/contestations', label: 'Contestations', icon: 'message' });
  }
  if (commItems.length > 0) {
    groups.push({ id: 'communication', label: 'Communication', icon: 'chat', items: commItems });
  }

  const adminItems: AdminRhSubItem[] = [];
  if (capabilities?.hrManage && rhOn) {
    adminItems.push(
      { href: '/rh/rapports', label: 'Rapports', icon: 'spreadsheet' },
      { href: '/rh/audit', label: 'Journal d’audit', icon: 'history' },
    );
  }
  if (capabilities?.accessManage) {
    adminItems.push({ href: '/rh/parametres', label: 'Paramètres RH', icon: 'settings' });
  }
  if (adminItems.length > 0) {
    groups.push({ id: 'administration', label: 'Administration', icon: 'settings', items: adminItems });
  }

  return {
    overview: { href: '/rh', label: 'Vue d’ensemble', icon: 'dashboard', exact: true },
    groups,
    account: { href: '/rh/plus', label: 'Mon compte', icon: 'user' },
  };
}
