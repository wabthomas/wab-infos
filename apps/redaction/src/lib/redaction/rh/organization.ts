export const ORGANIZATION_SETTING_LABELS = {
  companyName: 'Nom de l’entreprise',
  companyAddress: 'Adresse du siège',
  companyPhone: 'Téléphone principal',
  companyEmail: 'Adresse e-mail officielle',
  companyWebsite: 'Site web',
  companyTaxId: 'N° fiscal / ID.NAT',
  companyRegistration: 'RCCM / référence d’enregistrement',
  directorName: 'Nom du Directeur général',
  directorTitle: 'Titre du signataire',
  directorSignatureWidth: 'Largeur de la signature image (px)',
  directorSignatureHeight: 'Hauteur de la signature image (px)',
  attendanceEndTime: 'Heure limite de signature de sortie (HH:MM)',
  signatureColor: 'Couleur de la signature (hex)',
  documentHeader: 'Entête des documents',
  documentFooter: 'Pied de page des documents',
  communiqueReferenceMode: 'Attribution du numéro du communiqué',
  communiqueReferenceFormat: 'Format de référence du communiqué',
  disputeMaxChars: 'Limite de caractères des Contestations',
  chatMaxChars: 'Limite de caractères du Chat RH',
} as const;

export type OrganizationSettingKey = keyof typeof ORGANIZATION_SETTING_LABELS;
export type OrganizationSettings = Record<OrganizationSettingKey, string>;

export const DEFAULT_ORGANIZATION_SETTINGS: OrganizationSettings = {
  companyName: 'Wab-infos',
  companyAddress: '',
  companyPhone: '',
  companyEmail: '',
  companyWebsite: '',
  companyTaxId: '',
  companyRegistration: '',
  directorName: '',
  directorTitle: 'Directeur général',
  directorSignatureWidth: '220',
  directorSignatureHeight: '110',
  attendanceEndTime: '18:00',
  signatureColor: '#1a3faa',
  documentHeader: '',
  documentFooter: 'Document interne — émis par Wab-infos.',
  communiqueReferenceMode: 'automatic',
  communiqueReferenceFormat: 'COM-RH-{AAAA}-{SEQ:6}',
  disputeMaxChars: '5000',
  chatMaxChars: '5000',
};

export const ORGANIZATION_ASSETS = {
  companyLogo: { key: 'company-logo', label: 'Logo de l’entreprise', hint: 'Logo affiché sur les documents.' },
  directorSignature: { key: 'director-signature', label: 'Signature du Directeur général', hint: 'Image transparente recommandée.' },
  companySeal: { key: 'company-seal', label: 'Sceau de l’entreprise', hint: 'Sceau institutionnel officiel.' },
  rhSeal: { key: 'rh-seal', label: 'Sceau RH', hint: 'Sceau utilisé sur les fiches RH.' },
  documentHeader: { key: 'document-header', label: 'Visuel d’entête', hint: 'Optionnel ; l’entête texte reste disponible ci-dessus.' },
  documentFooter: { key: 'document-footer', label: 'Visuel de pied de page', hint: 'Optionnel ; le pied de page texte reste disponible ci-dessus.' },
  airtelMoney: { key: 'payout-logo-airtel', label: 'Logo Airtel Money', hint: 'Icône affichée sur les moyens de retrait.' },
  mpesaMoney: { key: 'payout-logo-mpesa', label: 'Logo M-Pesa', hint: 'Icône affichée sur les moyens de retrait.' },
  orangeMoney: { key: 'payout-logo-orange', label: 'Logo Orange Money', hint: 'Icône affichée sur les moyens de retrait.' },
  africellMoney: { key: 'payout-logo-africell', label: 'Logo Africell Money', hint: 'Icône affichée sur les moyens de retrait.' },
  otherMoney: { key: 'payout-logo-autre', label: 'Logo Mobile Money (autre)', hint: 'Icône affichée sur les moyens de retrait.' },
  rawbankLogo: { key: 'payout-logo-bank-rawbank', label: 'Logo Rawbank', hint: 'Icône affichée sur les moyens de retrait.' },
  equityLogo: { key: 'payout-logo-bank-equity', label: 'Logo Equity BCDC', hint: 'Icône affichée sur les moyens de retrait.' },
  tmbLogo: { key: 'payout-logo-bank-tmb', label: 'Logo TMB', hint: 'Icône affichée sur les moyens de retrait.' },
  fbnLogo: { key: 'payout-logo-bank-fbn', label: 'Logo FBNBank', hint: 'Icône affichée sur les moyens de retrait.' },
  accessLogo: { key: 'payout-logo-bank-access', label: 'Logo Access Bank', hint: 'Icône affichée sur les moyens de retrait.' },
  standardLogo: { key: 'payout-logo-bank-standard', label: 'Logo Standard Bank', hint: 'Icône affichée sur les moyens de retrait.' },
  otherBankLogo: { key: 'payout-logo-bank-autre', label: 'Logo Banque (autre)', hint: 'Icône affichée sur les moyens de retrait.' },
} as const;

export type OrganizationAssetKey = typeof ORGANIZATION_ASSETS[keyof typeof ORGANIZATION_ASSETS]['key'];
export const ORGANIZATION_ASSET_KEYS = Object.values(ORGANIZATION_ASSETS).map((asset) => asset.key) as OrganizationAssetKey[];
