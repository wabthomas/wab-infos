export type AuditCategory =
  | 'equipe'
  | 'presence'
  | 'prestations'
  | 'conges'
  | 'finance'
  | 'documents'
  | 'messagerie'
  | 'systeme';

export interface AuditCategoryMeta {
  value: AuditCategory;
  label: string;
  shortLabel: string;
  badgeClass: string;
  dotClass: string;
}

export const AUDIT_CATEGORIES: AuditCategoryMeta[] = [
  {
    value: 'equipe',
    label: 'Équipe & profils',
    shortLabel: 'Équipe',
    badgeClass: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/20',
    dotClass: 'bg-sky-500',
  },
  {
    value: 'presence',
    label: 'Présence & pointage',
    shortLabel: 'Présence',
    badgeClass: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/20',
    dotClass: 'bg-indigo-500',
  },
  {
    value: 'prestations',
    label: 'Prestations & activités',
    shortLabel: 'Prestations',
    badgeClass: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
    dotClass: 'bg-emerald-500',
  },
  {
    value: 'conges',
    label: 'Congés & absences',
    shortLabel: 'Congés',
    badgeClass: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/20',
    dotClass: 'bg-amber-500',
  },
  {
    value: 'finance',
    label: 'Finance & retraits',
    shortLabel: 'Finance',
    badgeClass: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/20',
    dotClass: 'bg-rose-500',
  },
  {
    value: 'documents',
    label: 'Documents, cartes & CV',
    shortLabel: 'Documents',
    badgeClass: 'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/20',
    dotClass: 'bg-violet-500',
  },
  {
    value: 'messagerie',
    label: 'Contestations & WhatsApp',
    shortLabel: 'Messagerie',
    badgeClass: 'bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 border-cyan-500/20',
    dotClass: 'bg-cyan-500',
  },
  {
    value: 'systeme',
    label: 'Paramètres & système',
    shortLabel: 'Système',
    badgeClass: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-500/20',
    dotClass: 'bg-slate-500',
  },
];

const CATEGORY_MAP = new Map(AUDIT_CATEGORIES.map((item) => [item.value, item]));

export interface AuditActionDefinition {
  label: string;
  category: AuditCategory;
  tone?: 'neutral' | 'positive' | 'warning' | 'danger';
}

const EXACT_ACTIONS: Record<string, AuditActionDefinition> = {
  create: { label: 'Création fiche collaborateur', category: 'equipe', tone: 'positive' },
  update: { label: 'Mise à jour fiche collaborateur', category: 'equipe' },
  archive: { label: 'Archivage fiche collaborateur', category: 'equipe', tone: 'warning' },
  account_link: { label: 'Liaison compte utilisateur', category: 'equipe', tone: 'positive' },
  account_unlink: { label: 'Dissociation compte utilisateur', category: 'equipe', tone: 'warning' },
  profile_self_update: { label: 'Mise à jour profil par le collaborateur', category: 'equipe' },
  profile_admin_update: { label: 'Mise à jour profil par l’administration', category: 'equipe' },
  profile_photo_update: { label: 'Modification photo de profil', category: 'equipe' },
  profile_photo_admin_update: { label: 'Modification photo (administration)', category: 'equipe' },
  role_update: { label: 'Attribution de rôle RH', category: 'systeme', tone: 'warning' },
  attendance_in: { label: 'Pointage d’entrée enregistré', category: 'presence', tone: 'positive' },
  attendance_out: { label: 'Pointage de sortie enregistré', category: 'presence', tone: 'positive' },
  attendance_correction_request: { label: 'Demande de rectification de présence', category: 'presence', tone: 'warning' },
  attendance_correction_decision: { label: 'Décision sur rectification de présence', category: 'presence' },
  attendance_correction_admin: { label: 'Correction manuelle de présence (admin)', category: 'presence' },
  activity_create: { label: 'Création d’un relevé journalier', category: 'prestations', tone: 'positive' },
  activity_update: { label: 'Modification d’un relevé journalier', category: 'prestations' },
  submission_create: { label: 'Déclaration de prestation soumise', category: 'prestations', tone: 'positive' },
  submission_admin_create: { label: 'Déclaration de prestation ajoutée (admin)', category: 'prestations', tone: 'positive' },
  submission_cancel: { label: 'Annulation d’une déclaration', category: 'prestations', tone: 'warning' },
  submission_approve: { label: 'Validation d’une déclaration', category: 'prestations', tone: 'positive' },
  submission_reject: { label: 'Rejet d’une déclaration', category: 'prestations', tone: 'danger' },
  absence_create: { label: 'Demande de congé ou absence créée', category: 'conges' },
  absence_approve: { label: 'Demande d’absence approuvée', category: 'conges', tone: 'positive' },
  absence_reject: { label: 'Demande d’absence refusée', category: 'conges', tone: 'danger' },
  absence_self_cancel: { label: 'Demande d’absence annulée par le collaborateur', category: 'conges', tone: 'warning' },
  withdrawal_request: { label: 'Demande de retrait soumise', category: 'finance' },
  withdrawal_approve: { label: 'Retrait approuvé', category: 'finance', tone: 'positive' },
  withdrawal_reject: { label: 'Retrait refusé', category: 'finance', tone: 'danger' },
  withdrawal_cancel: { label: 'Retrait annulé', category: 'finance', tone: 'warning' },
  withdrawal_pay: { label: 'Paiement de retrait effectué', category: 'finance', tone: 'positive' },
  withdrawal_payout_initiated: { label: 'Paiement Mobile Money initié', category: 'finance' },
  withdrawal_payout_success: { label: 'Paiement Mobile Money confirmé', category: 'finance', tone: 'positive' },
  withdrawal_payout_failed: { label: 'Échec du paiement Mobile Money', category: 'finance', tone: 'danger' },
  remuneration_create: { label: 'Rémunération enregistrée', category: 'finance', tone: 'positive' },
  remuneration_approve: { label: 'Rémunération validée', category: 'finance', tone: 'positive' },
  remuneration_reject: { label: 'Rémunération rejetée', category: 'finance', tone: 'danger' },
  adjustment_create: { label: 'Ajustement de solde proposé', category: 'finance' },
  adjustment_approve: { label: 'Ajustement de solde validé', category: 'finance', tone: 'positive' },
  adjustment_reject: { label: 'Ajustement de solde rejeté', category: 'finance', tone: 'danger' },
  opening_balance_create: { label: 'Solde initial établi', category: 'finance', tone: 'positive' },
  opening_balance_update: { label: 'Solde initial modifié', category: 'finance' },
  service_card_issue: { label: 'Émission d’une carte de service', category: 'documents', tone: 'positive' },
  service_card_revoke: { label: 'Révocation d’une carte de service', category: 'documents', tone: 'warning' },
  document_create: { label: 'Document RH généré', category: 'documents', tone: 'positive' },
  document_send: { label: 'Document RH envoyé', category: 'documents', tone: 'positive' },
  monthly_report_generate: { label: 'Rapport mensuel généré', category: 'documents', tone: 'positive' },
  monthly_report_send: { label: 'Rapport mensuel envoyé au collaborateur', category: 'documents', tone: 'positive' },
  cv_submit: { label: 'CV administratif soumis', category: 'documents' },
  cv_approve: { label: 'CV administratif validé', category: 'documents', tone: 'positive' },
  cv_reject: { label: 'CV administratif renvoyé pour correction', category: 'documents', tone: 'danger' },
  dispute_open: { label: 'Nouvelle contestation ouverte', category: 'messagerie', tone: 'warning' },
  dispute_reply: { label: 'Réponse sur dossier de contestation', category: 'messagerie' },
  dispute_close: { label: 'Dossier de contestation clôturé', category: 'messagerie', tone: 'positive' },
  dispute_reopen: { label: 'Dossier de contestation rouvert', category: 'messagerie', tone: 'warning' },
  whatsapp_consent_given: { label: 'Consentement WhatsApp activé', category: 'messagerie', tone: 'positive' },
  whatsapp_consent_withdrawn: { label: 'Consentement WhatsApp retiré', category: 'messagerie', tone: 'warning' },
  whatsapp_settings_update: { label: 'Paramètres WhatsApp modifiés', category: 'systeme' },
  notification_prefs_update: { label: 'Préférences de notification modifiées', category: 'systeme' },
  signatory_create: { label: 'Signataire officiel ajouté', category: 'systeme', tone: 'positive' },
  signatory_update: { label: 'Signataire officiel modifié', category: 'systeme' },
  saspay_settings_update: { label: 'Configuration SasPay mise à jour', category: 'systeme' },
  pawapay_settings_update: { label: 'Configuration pawaPay mise à jour', category: 'systeme' },
  maishapay_settings_update: { label: 'Configuration MaishaPay mise à jour', category: 'systeme' },
  cryptomus_settings_update: { label: 'Configuration Cryptomus mise à jour', category: 'systeme' },
  kotanipay_settings_update: { label: 'Configuration Kotani Pay mise à jour', category: 'systeme' },
  withdrawal_cm_init: { label: 'Paiement Crypto Cryptomus initié', category: 'finance' },
  withdrawal_cm_auto_init: { label: 'Paiement Crypto automatique Cryptomus initié', category: 'finance' },
  withdrawal_cm_paid: { label: 'Paiement Crypto Cryptomus confirmé', category: 'finance', tone: 'positive' },
  withdrawal_cm_pend: { label: 'Retrait Crypto Cryptomus remis en attente', category: 'finance', tone: 'warning' },
  withdrawal_cm_reject: { label: 'Échec paiement Crypto Cryptomus', category: 'finance', tone: 'danger' },
  withdrawal_kp_init: { label: 'Paiement Mobile Money Kotani Pay initié', category: 'finance' },
  withdrawal_kp_auto_init: { label: 'Paiement Mobile Money automatique Kotani Pay initié', category: 'finance' },
  withdrawal_kp_paid: { label: 'Paiement Mobile Money Kotani Pay confirmé', category: 'finance', tone: 'positive' },
  withdrawal_kp_pend: { label: 'Retrait Mobile Money Kotani Pay remis en attente', category: 'finance', tone: 'warning' },
  withdrawal_kp_reject: { label: 'Échec paiement Mobile Money Kotani Pay', category: 'finance', tone: 'danger' },
};

const CATEGORY_PATTERNS: Record<AuditCategory, { exact: string[]; prefixes: string[] }> = {
  equipe: {
    exact: ['create', 'update', 'archive', 'account_link', 'account_unlink'],
    prefixes: ['profile_', 'collaborator_', 'account_'],
  },
  presence: {
    exact: [],
    prefixes: ['attendance_'],
  },
  prestations: {
    exact: [],
    prefixes: ['activity_', 'submission_', 'youtube_'],
  },
  conges: {
    exact: [],
    prefixes: ['absence_'],
  },
  finance: {
    exact: [],
    prefixes: ['withdrawal_', 'remuneration_', 'adjustment_', 'opening_balance', 'saspay_', 'pawapay_', 'maishapay_', 'cryptomus_', 'kotanipay_', 'payout_'],
  },
  documents: {
    exact: [],
    prefixes: ['service_card_', 'document_', 'monthly_report', 'cv_', 'contract_'],
  },
  messagerie: {
    exact: [],
    prefixes: ['dispute_', 'whatsapp_consent', 'whatsapp_send', 'whatsapp_message'],
  },
  systeme: {
    exact: [],
    prefixes: ['role_', 'notification_', 'signatory_', 'settings_', 'whatsapp_settings', 'flag_'],
  },
};

export interface DescribedAuditAction {
  code: string;
  label: string;
  category: AuditCategory;
  categoryLabel: string;
  badgeClass: string;
  dotClass: string;
  tone: 'neutral' | 'positive' | 'warning' | 'danger';
}

function inferCategoryFromPrefix(action: string): AuditCategory {
  const normalized = action.toLowerCase();
  for (const [category, spec] of Object.entries(CATEGORY_PATTERNS) as [AuditCategory, { exact: string[]; prefixes: string[] }][]) {
    if (spec.exact.includes(normalized)) return category;
    if (spec.prefixes.some((prefix) => normalized.startsWith(prefix))) return category;
  }
  return 'systeme';
}

function humanizeActionCode(action: string): string {
  const cleaned = action.replace(/[_-]+/g, ' ').trim();
  if (!cleaned) return 'Opération RH';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function describeAuditAction(action: string): DescribedAuditAction {
  const normalized = action.trim().toLowerCase();
  const known = EXACT_ACTIONS[normalized];
  const category = known?.category ?? inferCategoryFromPrefix(normalized);
  const categoryMeta = CATEGORY_MAP.get(category) ?? AUDIT_CATEGORIES[AUDIT_CATEGORIES.length - 1];
  return {
    code: action,
    label: known?.label ?? humanizeActionCode(action),
    category,
    categoryLabel: categoryMeta.shortLabel,
    badgeClass: categoryMeta.badgeClass,
    dotClass: categoryMeta.dotClass,
    tone: known?.tone ?? 'neutral',
  };
}

export function isAuditCategory(value: string | null): value is AuditCategory {
  return value !== null && CATEGORY_MAP.has(value as AuditCategory);
}

/** Returns known action codes whose French label or category matches the query. */
export function matchingActionsForSearch(query: string): string[] {
  const needle = query
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!needle) return [];
  const matched: string[] = [];
  for (const [code, def] of Object.entries(EXACT_ACTIONS)) {
    const labelNorm = def.label
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const catNorm = (CATEGORY_MAP.get(def.category)?.label ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (labelNorm.includes(needle) || catNorm.includes(needle) || code.includes(needle)) {
      matched.push(code);
    }
  }
  return matched;
}

/** Builds a parameterized SQL condition matching all actions in a category. */
export function buildAuditCategoryCondition(category: AuditCategory, nextParamIndex: number): {
  clause: string;
  values: unknown[];
} {
  if (category === 'systeme') {
    const otherCategories = AUDIT_CATEGORIES.filter((item) => item.value !== 'systeme');
    const excludedExact = otherCategories.flatMap((item) => CATEGORY_PATTERNS[item.value].exact);
    const excludedPatterns = otherCategories.flatMap((item) => CATEGORY_PATTERNS[item.value].prefixes.map((prefix) => `${prefix}%`));
    const p1 = nextParamIndex;
    const p2 = nextParamIndex + 1;
    return {
      clause: `(NOT (LOWER(a.action) = ANY($${p1}::text[])) AND NOT (LOWER(a.action) LIKE ANY($${p2}::text[])))`,
      values: [excludedExact, excludedPatterns],
    };
  }
  const spec = CATEGORY_PATTERNS[category];
  const parts: string[] = [];
  const values: unknown[] = [];
  let cursor = nextParamIndex;
  if (spec.exact.length > 0) {
    parts.push(`LOWER(a.action) = ANY($${cursor}::text[])`);
    values.push(spec.exact);
    cursor += 1;
  }
  if (spec.prefixes.length > 0) {
    parts.push(`LOWER(a.action) LIKE ANY($${cursor}::text[])`);
    values.push(spec.prefixes.map((prefix) => `${prefix}%`));
  }
  return {
    clause: parts.length > 1 ? `(${parts.join(' OR ')})` : parts[0] ?? 'TRUE',
    values,
  };
}
