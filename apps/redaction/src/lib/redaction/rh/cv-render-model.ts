import type { CvIdentityView, CvVersionRow, CvDocumentRow } from './cv-db';
import { validateCvSettings } from './cv';
import { formatCvDate } from './cv';
import type { CvRenderModel } from './cv-file-names';

/**
 * Construction du modèle de rendu commun (aperçu, PNG, PDF) à partir des lignes base.
 * Utilisée par les pages serveur : collaborateur (mon CV), version soumise et validation RH.
 */
export function buildCvRenderModel(input: {
  identity: CvIdentityView;
  content: NonNullable<CvDocumentRow['content']> | NonNullable<CvVersionRow['content']>;
  settings: NonNullable<CvDocumentRow['settings']> | NonNullable<CvVersionRow['settings']>;
  language: 'fr' | 'en';
  kind: 'administratif' | 'libre';
  /** Signature figée de la version (mode + PNG + lieu + date), ou la signature courante du dossier. */
  signature: { mode: 'dessin' | 'import' | 'texte'; image: string | null; text: string; place: string; date: string | null } | null;
  footer: CvRenderModel['footer'];
  organization?: string;
  declarationText?: string | null;
}): CvRenderModel {
  const { identity } = input;
  const signatureRaw = input.signature;
  const signature = signatureRaw ? {
    place: signatureRaw.place,
    dateLabel: signatureRaw.date ? formatCvDate(signatureRaw.date, { dateFormat: 'fr' }, input.language, '') : '',
    mode: signatureRaw.mode,
    image: signatureRaw.image,
    text: signatureRaw.text,
    name: `${identity.firstName} ${identity.lastName}`.trim(),
  } : null;
  return {
    identity: {
      firstName: identity.firstName,
      lastName: identity.lastName,
      jobTitle: identity.jobTitle ?? '',
      email: identity.email ?? '',
      phone: identity.phone ?? '',
      city: identity.city ?? '',
      website: '',
      photo: identity.photo ?? null,
    },
    content: input.content,
    settings: validateCvSettings(input.settings),
    language: input.language,
    declarationText: input.declarationText ?? null,
    signature,
    footer: input.footer,
    organization: input.organization ?? 'WAB Infos',
  };
}

/** Pied de page : références et date pour un CV administratif validé, mention « non validé » pour un document libre. */
export function buildCvFooter(input: {
  kind: 'administratif' | 'libre';
  reference?: string | null;
  status: import('./cv').CvFooterStatus;
  validatedAt?: string | null;
  qrDataUrl?: string | null;
}): CvRenderModel['footer'] {
  return {
    kind: input.kind,
    status: input.status,
    reference: input.reference ?? null,
    validatedLabel: input.validatedAt ? formatCvDate(input.validatedAt, { dateFormat: 'long' }, 'fr', '') : null,
    qr: input.qrDataUrl ?? null,
  };
}