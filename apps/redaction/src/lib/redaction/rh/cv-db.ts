/**
 * Module CV — accès base de données serveur (uniquement côté serveur).
 * Le CV est une pièce administrative : la RH ne modifie jamais le contenu, seul le collaborateur
 * écrit, signe et certifie. Toute décision est humaine ; rien n'est inventé ni supprimé silencieusement.
 */
import 'server-only';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import QRCode from 'qrcode';
import { db, getMyCollaborator, queueManagementEvent, queueRhNotification } from './database';
import type { RhPrincipal } from './principal';
import {
  MAX_CV_CORRECTION_REASON, MAX_CV_REQUEST_MESSAGE, MAX_CV_SIGNATURE_BYTES, canonicalCvJson,
  cvCompleteness, cvReference, defaultCvContent, validateCvContent, validateCvSettings,
  type CvContent, type CvSettings, type CvVersionStatus,
} from './cv';
import { documentFileType } from './documents';

export interface CvDocumentRow {
  id: string; kind: 'administratif' | 'libre'; language: 'fr' | 'en';
  status: 'brouillon' | 'soumis'; version: number; content: CvContent; settings: CvSettings; updatedAt: string;
}
export interface CvRequestRow {
  id: string; dueDate: string | null; message: string; status: 'ouverte' | 'repondue' | 'annulee';
  createdAt: string; requestedBy: string;
}
export interface CvVersionRow {
  id: string; documentId: string; language: 'fr' | 'en'; status: CvVersionStatus;
  reference: string | null; contentHash: string; createdAt: string;
  submittedAt: string | null; validatedAt: string | null; validatedBy: string | null;
  correctionReason: string | null; hasQr: boolean; certified: boolean;
  signatureMode: 'dessin' | 'import' | 'texte' | null; signaturePlace: string; signatureDate: string | null;
  content?: CvContent; settings?: CvSettings; qrDataUrl?: string | null; signatureDataUrl?: string | null;
}
export interface CvAttachmentRow {
  id: string; title: string; kind: 'diplome' | 'attestation' | 'autre'; sectionTitle: string; entryTitle: string;
  fileType: 'pdf' | 'jpeg' | 'png'; size: number; seen: boolean; seenAt: string | null; createdAt: string;
}
export interface CvSignatureState { mode: 'dessin' | 'import' | 'texte'; dataUrl: string | null; text: string; updatedAt: string }
export interface CvIdentityView {
  firstName: string; lastName: string; jobTitle: string; team: string | null; startDate: string | null;
  email: string; phone: string; city: string; languages: string; photo: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);
const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest();

async function myPersonId(principal: RhPrincipal): Promise<string | null> {
  const person = await getMyCollaborator(principal);
  return person?.id ?? null;
}

type Queryable = Pool | PoolClient;

async function audit(client: Queryable, actorEmail: string, action: string, collaboratorId: string | null, ids?: { documentId?: string | null; versionId?: string | null }) {
  if (!collaboratorId) return;
  await client.query(
    `INSERT INTO redaction_rh.audit_log(actor_email,action,collaborator_id,cv_document_id,cv_version_id) VALUES($1,$2,$3,$4,$5)`,
    [actorEmail, action, collaboratorId, ids?.documentId ?? null, ids?.versionId ?? null],
  );
}

/** Alerte best-effort aux gestionnaires RH après soumission (cloche, push et e-mail, catégorie « demandes »). */
async function pushCvManagers(): Promise<void> {
  if (process.env.REDACTION_RH_MANAGEMENT_NOTIFICATIONS_ENABLED !== 'true') return;
  try {
    const rows = await db().query(`SELECT DISTINCT l.account_email AS email FROM redaction_rh.role_grants g
      JOIN redaction_rh.account_links l ON l.collaborator_id=g.collaborator_id
      WHERE g.role='rh_manager' AND l.account_email IS NOT NULL`);
    if (!rows.rowCount) return;
    const [{ rhManagerPush }, { notifyCollaboratorByEmail }, { sendRhNotificationEmail }, { categoryForManagerEvent }, { filterAllowedEmails }] = await Promise.all([
      import('./notifications'), import('../web-push'), import('./notification-email'), import('./notification-preferences'), import('./notification-preferences-db'),
    ]);
    const message = rhManagerPush('cv');
    const recipients = await filterAllowedEmails(rows.rows.map((row) => row.email as string), categoryForManagerEvent('cv'));
    await Promise.all(recipients.flatMap((email) => [notifyCollaboratorByEmail(email, message), sendRhNotificationEmail(email, message)]));
  } catch (error) {
    console.warn(`[rh] push cv: ${error instanceof Error ? error.message : 'erreur inconnue'}`);
  }
}

const documentColumns = `d.id,d.kind,d.language,d.status,d.version,d.content,d.settings,d.updated_at AS "updatedAt"`;
const versionColumns = `v.id,v.document_id AS "documentId",v.language,v.status,v.reference,encode(v.content_hash,'hex') AS "contentHash",
  v.created_at AS "createdAt",v.submitted_at AS "submittedAt",v.validated_at AS "validatedAt",v.validated_by AS "validatedBy",
  v.correction_reason AS "correctionReason",(v.qr_png IS NOT NULL) AS "hasQr",v.certified,v.signature_mode AS "signatureMode",
  v.signature_place AS "signaturePlace",to_char(v.signature_date,'YYYY-MM-DD') AS "signatureDate"`;

export interface CvOverview {
  personId: string;
  documents: CvDocumentRow[];
  openRequests: CvRequestRow[];
  corrections: Array<{ versionId: string; language: 'fr' | 'en'; reason: string; documentId: string }>;
  referenceVersions: Array<{ versionId: string; language: 'fr' | 'en'; reference: string | null; validatedAt: string | null }>;
  signature: CvSignatureState | null;
  identity: CvIdentityView;
}

/** Vue d'ensemble du collaborateur : accueil « Mon CV », bannière d'accueil et file des retraits. */
export async function getMyCvOverview(principal: RhPrincipal): Promise<CvOverview | null> {
  const person = await getMyCollaborator(principal);
  if (!person) return null;
  const [documents, requests, corrections, references, signature, profile] = await Promise.all([
    db().query(`SELECT ${documentColumns} FROM redaction_rh.cv_documents d WHERE d.collaborator_id=$1 ORDER BY d.kind,d.language LIMIT 20`, [person.id]),
    db().query(`SELECT id,due_date AS "dueDate",message,status,created_at AS "createdAt",requested_by AS "requestedBy"
      FROM redaction_rh.cv_requests WHERE collaborator_id=$1 AND status='ouverte' ORDER BY created_at DESC LIMIT 20`, [person.id]),
    db().query(`SELECT v.id,v.language,v.correction_reason AS reason,v.document_id AS "documentId"
      FROM redaction_rh.cv_versions v WHERE v.collaborator_id=$1 AND v.status='a_corriger' ORDER BY v.created_at DESC LIMIT 10`, [person.id]),
    db().query(`SELECT DISTINCT ON (v.language) v.id,v.language,v.reference,to_char(v.validated_at,'YYYY-MM-DD') AS "validatedAt"
      FROM redaction_rh.cv_versions v WHERE v.collaborator_id=$1 AND v.status='validee' ORDER BY v.language,v.validated_at DESC`, [person.id]),
    db().query(`SELECT cv_signature_mode AS mode,cv_signature_text AS text,cv_signature_updated_at AS "updatedAt",encode(cv_signature,'base64') AS photo
      FROM redaction_rh.employee_profiles WHERE collaborator_id=$1`, [person.id]),
    db().query(`SELECT p.work_email AS email,p.phone,p.city,p.languages,p.photo_mime AS mime,encode(p.photo_bytes,'base64') AS photo
      FROM redaction_rh.employee_profiles p WHERE p.collaborator_id=$1`, [person.id]),
  ]);
  const profileRow = profile.rows[0];
  const signatureRow = signature.rows[0];
  const signatureState: CvSignatureState | null = signatureRow?.mode
    ? { mode: signatureRow.mode, text: signatureRow.text ?? '', dataUrl: signatureRow.photo ? `data:image/png;base64,${signatureRow.photo}` : null, updatedAt: String(signatureRow.updatedAt ?? '') }
    : null;
  return {
    personId: person.id,
    documents: documents.rows.map((row) => ({ ...row, kind: row.kind, language: row.language, status: row.status })),
    openRequests: requests.rows,
    corrections: corrections.rows,
    referenceVersions: references.rows,
    signature: signatureState,
    identity: {
      firstName: person.firstName, lastName: person.lastName, jobTitle: person.jobTitle ?? '', team: person.team, startDate: person.startDate,
      email: profileRow?.email ?? '', phone: profileRow?.phone ?? '', city: profileRow?.city ?? '', languages: profileRow?.languages ?? '',
      photo: profileRow?.photo && profileRow.mime ? `data:${profileRow.mime};base64,${profileRow.photo}` : null,
    },
  };
}

export interface CvWorkspace {
  document: CvDocumentRow;
  requests: CvRequestRow[];
  versions: CvVersionRow[];
  attachments: CvAttachmentRow[];
  signature: CvSignatureState | null;
  identity: CvIdentityView;
  completeness: { percent: number; items: Array<{ key: string; label: string; done: boolean }>; missing: string[] };
}

/** Espace d'édition complet d'un CV du collaborateur (contenu brouillon compris). */
export async function getCvWorkspace(principal: RhPrincipal, documentId: string, overview?: CvOverview): Promise<CvWorkspace | null> {
  if (!isUuid(documentId)) return null;
  const state = overview ?? await getMyCvOverview(principal);
  if (!state) return null;
  const document = state.documents.find((item) => item.id === documentId);
  if (!document) return null;
  const [versions, attachments] = await Promise.all([
    db().query(`SELECT ${versionColumns},v.content,v.settings,encode(v.qr_png,'base64') AS "qrB64",encode(v.signature_png,'base64') AS "signatureB64"
      FROM redaction_rh.cv_versions v WHERE v.document_id=$1 ORDER BY v.created_at DESC LIMIT 50`, [documentId]),
    db().query(`SELECT id,title,kind,section_title AS "sectionTitle",entry_title AS "entryTitle",file_type AS "fileType",
      octet_length(file_bytes)::int AS size,seen,seen_at AS "seenAt",created_at AS "createdAt"
      FROM redaction_rh.cv_attachments WHERE document_id=$1 ORDER BY created_at DESC LIMIT 50`, [documentId]),
  ]);
  return {
    document,
    requests: state.openRequests,
    versions: versions.rows.map((row) => ({
      ...row,
      qrDataUrl: row.qrB64 ? `data:image/png;base64,${row.qrB64}` : null,
      signatureDataUrl: row.signatureB64 ? `data:image/png;base64,${row.signatureB64}` : null,
    })),
    attachments: attachments.rows,
    signature: state.signature,
    identity: state.identity,
    completeness: cvCompleteness({
      content: document.content,
      identity: { firstName: state.identity.firstName, lastName: state.identity.lastName, email: state.identity.email, phone: state.identity.phone },
      signed: Boolean(state.signature),
    }),
  };
}

/** Création d'un CV : administratif (un par langue) ou libre (4 au maximum, contrôlé ici). */
export async function createCvDocument(principal: RhPrincipal, kind: 'administratif' | 'libre', language: 'fr' | 'en'): Promise<{ id: string } | { error: string }> {
  const personId = await myPersonId(principal);
  if (!personId) return { error: 'Aucune fiche RH liée à ce compte.' };
  if (kind === 'libre') {
    const count = await db().query(`SELECT COUNT(*)::int AS total FROM redaction_rh.cv_documents WHERE collaborator_id=$1 AND kind='libre'`, [personId]);
    if ((count.rows[0]?.total ?? 0) >= 4) return { error: 'Quatre CV libres au maximum.' };
  }
  const content = defaultCvContent(() => randomUUID(), language);
  const settings = validateCvSettings(null);
  try {
    // La garde « déjà existant » ne vise que le CV administratif (unique par langue) ;
    // les CV libres sont simplement bornés à quatre par l'application.
    const guard = kind === 'administratif'
      ? `WHERE NOT EXISTS (SELECT 1 FROM redaction_rh.cv_documents WHERE collaborator_id=$2 AND kind='administratif' AND language=$4)`
      : '';
    const result = await db().query(
      `INSERT INTO redaction_rh.cv_documents(id,collaborator_id,kind,language,content,settings)
       SELECT $1::uuid,$2::uuid,$3::varchar(13),$4::varchar(2),$5::jsonb,$6::jsonb
       ${guard}
       RETURNING id`,
      [randomUUID(), personId, kind, language, JSON.stringify(content), JSON.stringify(settings)],
    );
    if (result.rowCount) return { id: result.rows[0].id };
    if (kind !== 'administratif') return { error: 'CV introuvable : vérifiez que la migration rh-cv.sql est appliquée.' };
    // Administratif déjà existant : on rouvre le brouillon (idempotent).
    const existing = await db().query(`SELECT id FROM redaction_rh.cv_documents WHERE collaborator_id=$1 AND kind='administratif' AND language=$2`, [personId, language]);
    if (existing.rows[0]) return { id: existing.rows[0].id };
    return { error: 'CV introuvable : vérifiez que la migration rh-cv.sql est appliquée.' };
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === '23505') return { error: 'Un CV administratif existe déjà dans cette langue.' };
    throw error;
  }
}

export type CvSaveResult = { ok: true; version: number } | { ok: false; error: string };

/** Enregistrement automatique du brouillon, avec contrôle de version (deux onglets ouverts : le second échoue proprement). */
export async function saveCvDraft(principal: RhPrincipal, documentId: string, rawContent: unknown, rawSettings: unknown, expectedVersion: number): Promise<CvSaveResult> {
  const personId = await myPersonId(principal);
  if (!personId) return { ok: false, error: 'Aucune fiche RH liée à ce compte.' };
  const content = validateCvContent(rawContent);
  if (!content) return { ok: false, error: 'Contenu du CV invalide : rubriques, longueurs, dates ou liens à vérifier.' };
  const settings = validateCvSettings(rawSettings);
  const result = await db().query(
    `UPDATE redaction_rh.cv_documents SET content=$3::jsonb,settings=$4::jsonb,version=version+1,updated_at=now()
     WHERE id=$1 AND collaborator_id=$2 AND status='brouillon' AND version=$5 RETURNING version`,
    [documentId, personId, JSON.stringify(content), JSON.stringify(settings), expectedVersion],
  );
  if (!result.rowCount) return { ok: false, error: 'Brouillon modifié depuis (autre appareil ?) ou CV déjà soumis.' };
  return { ok: true, version: result.rows[0].version };
}

export interface CvSubmitPayload {
  certify: boolean;
  place: string;
  date: string;
  signature: { mode: 'dessin' | 'import' | 'texte'; image?: string | null; text?: string | null };
}

function parseSignaturePng(dataUrl: unknown): Buffer | null {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const bytes = Buffer.from(match[1], 'base64');
  if (bytes.length === 0 || bytes.length > MAX_CV_SIGNATURE_BYTES) return null;
  if (!(bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b))) return null;
  return bytes;
}

/** Soumission signée et certifiée : le contenu est figé (copie + empreinte SHA-256), la signature gelée. */
export async function submitCv(principal: RhPrincipal, documentId: string, expectedVersion: number, payload: CvSubmitPayload): Promise<{ ok: true; versionId: string } | { ok: false; error: string }> {
  const personId = await myPersonId(principal);
  if (!personId) return { ok: false, error: 'Aucune fiche RH liée à ce compte.' };
  if (payload.certify !== true) return { ok: false, error: 'La certification de l’exactitude des informations est requise.' };
  const place = typeof payload.place === 'string' ? payload.place.trim() : '';
  if (!place || place.length > 120 || /[\u0000-\u001f\u007f]/.test(place)) return { ok: false, error: 'Indiquez le lieu de signature.' };
  if (typeof payload.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(payload.date)) return { ok: false, error: 'Date de signature invalide.' };
  const mode = payload.signature?.mode;
  if (mode !== 'dessin' && mode !== 'import' && mode !== 'texte') return { ok: false, error: 'Mode de signature invalide.' };
  let signatureBytes: Buffer | null = null;
  let signatureText: string | null = null;
  if (mode === 'texte') {
    signatureText = typeof payload.signature.text === 'string' ? payload.signature.text.trim() : '';
    if (!signatureText || signatureText.length > 120) return { ok: false, error: 'Saisissez votre nom tel que vous le signez.' };
  } else {
    signatureBytes = parseSignaturePng(payload.signature?.image);
    if (!signatureBytes) return { ok: false, error: 'Signature illisible : dessin ou image PNG (400 Ko maximum).' };
  }
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const locked = await client.query(
      `SELECT d.kind,d.status,d.version,d.language,d.content,d.settings,c.first_name,c.last_name FROM redaction_rh.cv_documents d
       JOIN redaction_rh.collaborators c ON c.id=d.collaborator_id WHERE d.id=$1 AND d.collaborator_id=$2 FOR UPDATE OF d`,
      [documentId, personId],
    );
    const row = locked.rows[0];
    if (!row) { await client.query('ROLLBACK'); return { ok: false, error: 'CV introuvable.' }; }
    if (row.status !== 'brouillon') { await client.query('ROLLBACK'); return { ok: false, error: 'Ce CV est déjà soumis : décision RH en attente.' }; }
    if (row.version !== expectedVersion) { await client.query('ROLLBACK'); return { ok: false, error: 'Brouillon modifié depuis : rechargez la page avant de soumettre.' }; }
    if (row.kind !== 'administratif') { await client.query('ROLLBACK'); return { ok: false, error: 'Les CV libres n’ont pas de circuit de validation.' }; }
    const content = validateCvContent(row.content);
    const settings = validateCvSettings(row.settings);
    if (!content || !settings) { await client.query('ROLLBACK'); return { ok: false, error: 'Contenu du CV invalide.' }; }
    const hash = sha256(canonicalCvJson(content, settings));
    const versionId = randomUUID();
    await client.query(
      `INSERT INTO redaction_rh.cv_versions(id,document_id,collaborator_id,language,content,settings,content_hash,status,certified,
        signature_place,signature_date,signature_png,signature_mode,signature_text,submitted_at,submitted_account_id,submitted_account_email)
       VALUES($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,'soumise',true,$8,$9,$10,$11,$12,now(),$13,$14)`,
      [versionId, documentId, personId, row.language ?? 'fr', JSON.stringify(content), JSON.stringify(settings), hash,
      place, payload.date, signatureBytes, mode, signatureText, principal.id, principal.email],
    );
    await client.query(`UPDATE redaction_rh.cv_documents SET status='soumis',version=version+1,updated_at=now() WHERE id=$1`, [documentId]);
    // La signature validée rejoint le dossier personnel : réutilisable d'un CV à l'autre.
    await client.query(
      `INSERT INTO redaction_rh.employee_profiles(collaborator_id,cv_signature,cv_signature_mode,cv_signature_text,cv_signature_updated_at)
       VALUES($1,$2,$3,$4,now())
       ON CONFLICT (collaborator_id) DO UPDATE SET cv_signature=EXCLUDED.cv_signature,cv_signature_mode=EXCLUDED.cv_signature_mode,
         cv_signature_text=EXCLUDED.cv_signature_text,cv_signature_updated_at=now()`,
      [personId, signatureBytes, mode, signatureText],
    );
    await client.query(`UPDATE redaction_rh.cv_requests SET status='repondue',responded_at=now() WHERE collaborator_id=$1 AND status='ouverte'`, [personId]);
    if (process.env.REDACTION_RH_MANAGEMENT_NOTIFICATIONS_ENABLED === 'true') {
      await client.query(`INSERT INTO redaction_rh.management_events(id,event_type,source_id) VALUES($1,'cv',$2) ON CONFLICT (event_type,source_id) DO NOTHING`, [randomUUID(), versionId]);
    }
    await audit(client, principal.email, 'cv_soumission', personId, { documentId, versionId });
    await client.query('COMMIT');
    void pushCvManagers();
    return { ok: true, versionId };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export interface CvRequestInput {
  target: { type: 'person' | 'team' | 'all'; id?: string };
  dueDate: string | null;
  message: string;
}

/** Demande de CV par la RH : une personne, une équipe ou tous ; notification in-app, push et e-mail. */
export async function requestCv(actor: { id: number; email: string }, input: CvRequestInput): Promise<{ ok: true; created: number } | { ok: false; error: string }> {
  const message = input.message.trim();
  if (message.length > MAX_CV_REQUEST_MESSAGE || /[\u0000-\u001f\u007f]/.test(message)) return { ok: false, error: 'Message trop long (500 caractères maximum).' };
  if (input.dueDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate)) return { ok: false, error: 'Date limite invalide.' };
  if (input.target.type === 'person' && !isUuid(input.target.id)) return { ok: false, error: 'Collaborateur invalide.' };
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const targets = input.target.type === 'person'
      ? await client.query(`SELECT id FROM redaction_rh.collaborators WHERE id=$1 AND NOT archived`, [input.target.id])
      : input.target.type === 'team'
        // Le sélecteur d'équipe envoie le nom d'équipe (colonne texte), pas un identifiant.
        ? await client.query(`SELECT id FROM redaction_rh.collaborators WHERE team=$1 AND NOT archived ORDER BY last_name LIMIT 200`, [input.target.id ?? ''])
        : await client.query(`SELECT id FROM redaction_rh.collaborators WHERE NOT archived ORDER BY last_name LIMIT 200`);
    if (!targets.rowCount) { await client.query('ROLLBACK'); return { ok: false, error: 'Aucun collaborateur destinataire.' }; }
    let created = 0;
    for (const row of targets.rows) {
      const requestId = randomUUID();
      await client.query(
        `INSERT INTO redaction_rh.cv_requests(id,collaborator_id,due_date,message,requested_by) VALUES($1,$2,$3,$4,$5)`,
        [requestId, row.id, input.dueDate, message, actor.email],
      );
      await queueRhNotification(client, row.id, 'cv_demande', requestId, 1);
      await audit(client, actor.email, 'cv_demande', row.id);
      created += 1;
    }
    await client.query('COMMIT');
    return { ok: true, created };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Relance manuelle (« Relancer ») : notification seulement, jamais de sanction. */
export async function remindCvRequest(actor: { email: string }, requestId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isUuid(requestId)) return { ok: false, error: 'Demande invalide.' };
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const request = await client.query(`SELECT collaborator_id,status FROM redaction_rh.cv_requests WHERE id=$1 FOR UPDATE`, [requestId]);
    const row = request.rows[0];
    if (!row || row.status !== 'ouverte') { await client.query('ROLLBACK'); return { ok: false, error: 'Demande déjà traitée ou annulée.' }; }
    const counted = await client.query(`SELECT COUNT(*)::int AS total FROM redaction_rh.notifications WHERE event_type='cv_relance' AND source_id=$1`, [requestId]);
    await queueRhNotification(client, row.collaborator_id, 'cv_relance', requestId, (counted.rows[0]?.total ?? 0) + 1);
    await audit(client, actor.email, 'cv_relance', row.collaborator_id);
    await client.query('COMMIT');
    return { ok: true };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** File « À valider » des gestionnaires : soumissions les plus anciennes d'abord (100 maximum). */
export async function listCvQueue(): Promise<Array<{
  versionId: string; documentId: string; collaboratorId: string; firstName: string; lastName: string; team: string | null; hasPhoto: boolean;
  language: 'fr' | 'en'; submittedAt: string; contentHash: string; dueDate: string | null; requestMessage: string;
}>> {
  const result = await db().query(
    `SELECT v.id AS "versionId",v.document_id AS "documentId",c.id AS "collaboratorId",c.first_name AS "firstName",c.last_name AS "lastName",c.team,
      EXISTS(SELECT 1 FROM redaction_rh.employee_profiles p WHERE p.collaborator_id=c.id AND p.photo_bytes IS NOT NULL) AS "hasPhoto",
      v.language,to_char(v.submitted_at,'YYYY-MM-DD') AS "submittedAt",encode(v.content_hash,'hex') AS "contentHash",
      r.due_date AS "dueDate",r.message AS "requestMessage"
     FROM redaction_rh.cv_versions v
     JOIN redaction_rh.collaborators c ON c.id=v.collaborator_id
     LEFT JOIN LATERAL (SELECT due_date,message FROM redaction_rh.cv_requests WHERE collaborator_id=c.id ORDER BY created_at DESC LIMIT 1) r ON true
     WHERE v.status='soumise' AND NOT c.archived
     ORDER BY v.submitted_at ASC,v.id LIMIT 100`);
  return result.rows;
}

export interface CvTrackingRow {
  collaboratorId: string; firstName: string; lastName: string; team: string | null; hasPhoto: boolean;
  requestStatus: 'ouverte' | 'repondue' | 'annulee' | null; dueDate: string | null; requestedAt: string | null;
  draftStatus: 'brouillon' | 'soumis' | null; reference: string | null; referenceStatus: CvVersionStatus | null;
  validatedAt: string | null; submittedAt: string | null; language: 'fr' | 'en';
}

/** Suivi de campagne : un état par collaborateur (demande, brouillon, soumission, référence). */
export async function listCvTracking(): Promise<CvTrackingRow[]> {
  const result = await db().query(
    `SELECT c.id AS "collaboratorId",c.first_name AS "firstName",c.last_name AS "lastName",c.team,
      EXISTS(SELECT 1 FROM redaction_rh.employee_profiles p WHERE p.collaborator_id=c.id AND p.photo_bytes IS NOT NULL) AS "hasPhoto",
      r.status AS "requestStatus",to_char(r.due_date,'YYYY-MM-DD') AS "dueDate",to_char(r.created_at,'YYYY-MM-DD') AS "requestedAt",
      d.status AS "draftStatus",d.language,
      v.reference,v.status AS "referenceStatus",to_char(v.validated_at,'YYYY-MM-DD') AS "validatedAt",to_char(v.submitted_at,'YYYY-MM-DD') AS "submittedAt"
     FROM redaction_rh.collaborators c
     LEFT JOIN LATERAL (SELECT status,due_date,created_at FROM redaction_rh.cv_requests WHERE collaborator_id=c.id ORDER BY created_at DESC LIMIT 1) r ON true
     LEFT JOIN LATERAL (SELECT status,language FROM redaction_rh.cv_documents WHERE collaborator_id=c.id AND kind='administratif' AND language='fr' ORDER BY updated_at DESC LIMIT 1) d ON true
     LEFT JOIN LATERAL (SELECT reference,status,validated_at,submitted_at FROM redaction_rh.cv_versions WHERE collaborator_id=c.id AND language='fr' AND status IN ('validee','soumise','a_corriger') ORDER BY created_at DESC LIMIT 1) v ON true
     WHERE NOT c.archived ORDER BY c.last_name,c.first_name LIMIT 500`);
  return result.rows;
}

export type CvDecisionResult = { ok: true; reference?: string; verificationUrl?: string } | { ok: false; error: string };

/**
 * Décision RH sur une version soumise : validation (référence, jeton, QR) ou renvoi avec motif obligatoire.
 * La RH ne modifie jamais le contenu ; le renvoi retire la signature, il faut re-signer avant de re-soumettre.
 */
export async function decideCvVersion(
  actor: { email: string }, versionId: string, decision: 'valider' | 'renvoi', reason?: string, baseUrl?: string,
): Promise<CvDecisionResult> {
  if (!isUuid(versionId)) return { ok: false, error: 'Version invalide.' };
  let motif: string | null = null;
  if (decision === 'renvoi') {
    motif = typeof reason === 'string' ? reason.trim() : '';
    if (motif.length < 10 || motif.length > MAX_CV_CORRECTION_REASON || /[\u0000-\u001f\u007f]/.test(motif)) {
      return { ok: false, error: 'Motif obligatoire (10 à 500 caractères) : le collaborateur doit savoir quoi corriger.' };
    }
  }
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const locked = await client.query(
      `SELECT v.id,v.document_id,v.collaborator_id,v.language,v.status FROM redaction_rh.cv_versions v WHERE v.id=$1 FOR UPDATE`, [versionId]);
    const row = locked.rows[0];
    if (!row || row.status !== 'soumise') { await client.query('ROLLBACK'); return { ok: false, error: 'Version déjà traitée ou introuvable.' }; }
    if (decision === 'valider') {
      // Référence CV-AAAA-NNNN : séquence par année, avec reprise en cas de concurrence (contrainte UNIQUE).
      const year = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Kinshasa' }).slice(0, 4);
      let reference: string | null = null;
      let token = '';
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const counted = await client.query(`SELECT COUNT(*)::int AS total FROM redaction_rh.cv_versions WHERE reference LIKE $1`, [`CV-${year}-%`]);
        const candidate = cvReference(Number(year), (counted.rows[0]?.total ?? 0) + 1 + attempt);
        token = randomBytes(24).toString('base64url');
        try {
          const qr = await QRCode.toBuffer(`${verificationBase(baseUrl)}/verification/rh/cv/${token}`, { errorCorrectionLevel: 'M', margin: 2, width: 512 });
          await client.query(
            `UPDATE redaction_rh.cv_versions SET status='validee',reference=$2,token_hash=$3,qr_png=$4,validated_at=now(),validated_by=$5 WHERE id=$1 AND status='soumise'`,
            [versionId, candidate, sha256(token), qr, actor.email],
          );
          reference = candidate;
          break;
        } catch (error) {
          if ((error as { code?: string }).code !== '23505' || attempt === 4) throw error;
        }
      }
      if (!reference) { await client.query('ROLLBACK'); return { ok: false, error: 'Référence indisponible : réessayez.' }; }
      // La version précédente passe à « Remplacé » : l'historique des CV validés n'est jamais écrasé.
      await client.query(
        `UPDATE redaction_rh.cv_versions SET status='remplacee',replaced_at=now()
         WHERE collaborator_id=$1 AND language=$2 AND status='validee' AND id<>$3`,
        [row.collaborator_id, row.language, versionId],
      );
      await client.query(`UPDATE redaction_rh.cv_documents SET status='brouillon',updated_at=now() WHERE id=$1`, [row.document_id]);
      await queueRhNotification(client, row.collaborator_id, 'cv_valide', versionId, 1);
      await queueManagementEvent(client, 'cv', versionId);
      await audit(client, actor.email, 'cv_validation', row.collaborator_id, { documentId: row.document_id, versionId });
      await client.query('COMMIT');
      return { ok: true, reference, verificationUrl: `${verificationBase(baseUrl)}/verification/rh/cv/${token}` };
    }
    // Renvoi pour correction : motif obligatoire, signature retirée (il faudra re-signer).
    await client.query(
      `UPDATE redaction_rh.cv_versions SET status='a_corriger',correction_reason=$2,signature_png=NULL,signature_mode=NULL,signature_text=NULL WHERE id=$1`,
      [versionId, motif],
    );
    await client.query(`UPDATE redaction_rh.cv_documents SET status='brouillon',updated_at=now() WHERE id=$1`, [row.document_id]);
    await queueRhNotification(client, row.collaborator_id, 'cv_a_corriger', versionId, 1);
    await queueManagementEvent(client, 'cv', versionId);
    await audit(client, actor.email, 'cv_renvoi', row.collaborator_id, { documentId: row.document_id, versionId });
    await client.query('COMMIT');
    return { ok: true };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Base publique du QR : URL configurée de l'application, sinon l'origine de la requête. */
export function verificationBase(baseUrl?: string): string {
  const configured = (process.env.NEXT_PUBLIC_REDACTION_URL || process.env.REDACTION_APP_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  return (baseUrl ?? '').replace(/\/+$/, '');
}

/** Dossier CV vu par la RH : versions (contenu figé), demandes et pièces. Le brouillon n'est jamais montré. */
export async function getCollaboratorCvDossier(actor: { email: string }, collaboratorId: string): Promise<{
  versions: CvVersionRow[]; requests: CvRequestRow[]; attachments: CvAttachmentRow[];
} | null> {
  if (!isUuid(collaboratorId)) return null;
  const person = await db().query(`SELECT id FROM redaction_rh.collaborators WHERE id=$1 AND NOT archived`, [collaboratorId]);
  if (!person.rowCount) return null;
  const client = await db().connect();
  try {
    const [versions, requests, attachments] = await Promise.all([
      client.query(`SELECT ${versionColumns},v.content,v.settings,encode(v.signature_png,'base64') AS "signatureB64"
        FROM redaction_rh.cv_versions v WHERE v.collaborator_id=$1 ORDER BY v.created_at DESC LIMIT 50`, [collaboratorId]),
      client.query(`SELECT id,due_date AS "dueDate",message,status,created_at AS "createdAt",requested_by AS "requestedBy"
        FROM redaction_rh.cv_requests WHERE collaborator_id=$1 ORDER BY created_at DESC LIMIT 20`, [collaboratorId]),
      client.query(`SELECT id,title,kind,section_title AS "sectionTitle",entry_title AS "entryTitle",file_type AS "fileType",
        octet_length(file_bytes)::int AS size,seen,seen_at AS "seenAt",created_at AS "createdAt"
        FROM redaction_rh.cv_attachments WHERE collaborator_id=$1 ORDER BY created_at DESC LIMIT 100`, [collaboratorId]),
    ]);
    await audit(client, actor.email, 'cv_consultation', collaboratorId);
    return {
      versions: versions.rows.map((row) => ({
        ...row,
        qrDataUrl: row.qrDataUrl ?? null,
        signatureDataUrl: row.signatureB64 ? `data:image/png;base64,${row.signatureB64}` : null,
      })),
      requests: requests.rows,
      attachments: attachments.rows,
    };
  } finally {
    client.release();
  }
}

/** Téléchargement et consultation côté RH : journalisés (audit), sans exposer le brouillon. */
export async function logCvVersionAction(actor: { email: string }, versionId: string, action: 'cv_consultation' | 'cv_telechargement'): Promise<void> {
  if (!isUuid(versionId)) return;
  const result = await db().query(`SELECT collaborator_id,document_id FROM redaction_rh.cv_versions WHERE id=$1`, [versionId]);
  const row = result.rows[0];
  if (!row) return;
  await audit(db(), actor.email, action, row.collaborator_id, { documentId: row.document_id, versionId });
}

/** Toutes les demandes CV (onglet « Demandes » de la Gestion RH), 200 plus récentes. */
export async function listCvRequests(): Promise<Array<{
  id: string; collaboratorId: string; firstName: string; lastName: string; team: string | null;
  status: 'ouverte' | 'repondue' | 'annulee'; dueDate: string | null; message: string;
  createdAt: string; requestedBy: string; respondedAt: string | null;
}>> {
  const result = await db().query(
    `SELECT r.id,r.collaborator_id AS "collaboratorId",c.first_name AS "firstName",c.last_name AS "lastName",c.team,
      r.status,to_char(r.due_date,'YYYY-MM-DD') AS "dueDate",r.message,to_char(r.created_at,'YYYY-MM-DD') AS "createdAt",
      r.requested_by AS "requestedBy",to_char(r.responded_at,'YYYY-MM-DD') AS "respondedAt"
     FROM redaction_rh.cv_requests r JOIN redaction_rh.collaborators c ON c.id=r.collaborator_id
     ORDER BY r.created_at DESC LIMIT 200`);
  return result.rows;
}

/** Pièces justificatives d'un CV du collaborateur (métadonnées seulement). */
export async function listCvAttachmentsForOwner(principal: RhPrincipal, documentId: string): Promise<CvAttachmentRow[]> {
  if (!isUuid(documentId)) return [];
  const personId = await myPersonId(principal);
  if (!personId) return [];
  const result = await db().query(
    `SELECT id,title,kind,section_title AS "sectionTitle",entry_title AS "entryTitle",file_type AS "fileType",
      octet_length(file_bytes)::int AS size,seen,seen_at AS "seenAt",created_at AS "createdAt"
     FROM redaction_rh.cv_attachments WHERE document_id=$1 AND collaborator_id=$2 ORDER BY created_at DESC LIMIT 100`,
    [documentId, personId]);
  return result.rows;
}

/** Une version du collaborateur lui-même (tous statuts), avec contenu, signature et QR figés. */
export async function getVersionForOwner(principal: RhPrincipal, versionId: string): Promise<CvVersionRow | null> {
  if (!isUuid(versionId)) return null;
  const personId = await myPersonId(principal);
  if (!personId) return null;
  const result = await db().query(
    `SELECT ${versionColumns},v.content,v.settings,encode(v.qr_png,'base64') AS "qrB64",encode(v.signature_png,'base64') AS "signatureB64"
     FROM redaction_rh.cv_versions v WHERE v.id=$1 AND v.collaborator_id=$2 LIMIT 1`,
    [versionId, personId]);
  const row = result.rows[0];
  if (!row) return null;
  return {
    ...row,
    qrDataUrl: row.qrB64 ? `data:image/png;base64,${row.qrB64}` : null,
    signatureDataUrl: row.signatureB64 ? `data:image/png;base64,${row.signatureB64}` : null,
  };
}

/** Une version pour la RH (lecture seule), avec contenu figé ; la consultation est journalisée. */
export async function getVersionForManager(actor: { email: string }, versionId: string): Promise<(CvVersionRow & { collaboratorId: string }) | null> {
  if (!isUuid(versionId)) return null;
  const result = await db().query(
    `SELECT ${versionColumns},v.collaborator_id AS "collaboratorId",v.content,v.settings,
      encode(v.qr_png,'base64') AS "qrB64",encode(v.signature_png,'base64') AS "signatureB64"
     FROM redaction_rh.cv_versions v WHERE v.id=$1 LIMIT 1`,
    [versionId]);
  const row = result.rows[0];
  if (!row) return null;
  await audit(db(), actor.email, 'cv_consultation', row.collaboratorId, { documentId: row.documentId, versionId });
  return {
    ...row,
    qrDataUrl: row.qrB64 ? `data:image/png;base64,${row.qrB64}` : null,
    signatureDataUrl: row.signatureB64 ? `data:image/png;base64,${row.signatureB64}` : null,
  };
}

// ---------------------------------------------------------------- Pièces justificatives

export async function addCvAttachment(principal: RhPrincipal, documentId: string, input: {
  title: unknown; kind: unknown; sectionTitle?: unknown; entryTitle?: unknown;
}, bytes: Buffer): Promise<{ ok: true; attachment: CvAttachmentRow } | { ok: false; error: string }> {
  const personId = await myPersonId(principal);
  if (!personId) return { ok: false, error: 'Aucune fiche RH liée à ce compte.' };
  if (!isUuid(documentId)) return { ok: false, error: 'CV introuvable.' };
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title || title.length > 120 || /[\u0000-\u001f\u007f]/.test(title)) return { ok: false, error: 'Titre de la pièce requis (120 caractères maximum).' };
  const kind = input.kind === 'diplome' || input.kind === 'attestation' ? input.kind : 'autre';
  const fileType = documentFileType(bytes);
  if (!fileType) return { ok: false, error: 'La pièce doit être un PDF, JPEG ou PNG de 5 Mo maximum.' };
  const owned = await db().query(`SELECT id FROM redaction_rh.cv_documents WHERE id=$1 AND collaborator_id=$2`, [documentId, personId]);
  if (!owned.rowCount) return { ok: false, error: 'CV introuvable.' };
  const sectionTitle = typeof input.sectionTitle === 'string' ? input.sectionTitle.trim().slice(0, 120) : '';
  const entryTitle = typeof input.entryTitle === 'string' ? input.entryTitle.trim().slice(0, 160) : '';
  const result = await db().query(
    `INSERT INTO redaction_rh.cv_attachments(id,document_id,collaborator_id,section_title,entry_title,title,kind,file_type,file_bytes)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
     RETURNING id,title,kind,section_title AS "sectionTitle",entry_title AS "entryTitle",file_type AS "fileType",
       octet_length(file_bytes)::int AS size,seen,seen_at AS "seenAt",created_at AS "createdAt"`,
    [randomUUID(), documentId, personId, sectionTitle, entryTitle, title, kind, fileType, bytes],
  );
  return { ok: true, attachment: result.rows[0] };
}

export async function readCvAttachmentForOwner(principal: RhPrincipal, attachmentId: string): Promise<{ bytes: Buffer; fileType: string; title: string } | null> {
  const personId = await myPersonId(principal);
  if (!personId || !isUuid(attachmentId)) return null;
  const result = await db().query(`SELECT file_bytes,file_type,title FROM redaction_rh.cv_attachments WHERE id=$1 AND collaborator_id=$2`, [attachmentId, personId]);
  const row = result.rows[0];
  return row ? { bytes: row.file_bytes as Buffer, fileType: row.file_type, title: row.title } : null;
}

export async function readCvAttachmentForManager(actor: { email: string }, attachmentId: string): Promise<{ bytes: Buffer; fileType: string; title: string; collaboratorId: string } | null> {
  if (!isUuid(attachmentId)) return null;
  const result = await db().query(`SELECT file_bytes,file_type,title,collaborator_id AS "collaboratorId" FROM redaction_rh.cv_attachments WHERE id=$1`, [attachmentId]);
  const row = result.rows[0];
  if (!row) return null;
  await audit(db(), actor.email, 'cv_consultation', row.collaboratorId);
  return { bytes: row.file_bytes as Buffer, fileType: row.file_type, title: row.title, collaboratorId: row.collaboratorId };
}

/** « Pièce vue » par la RH : la pièce est notée « Justifié » dans le dossier ; jamais imprimée dans le CV. */
export async function markCvAttachmentSeen(actor: { email: string }, attachmentId: string): Promise<boolean> {
  if (!isUuid(attachmentId)) return false;
  const client = await db().connect();
  try {
    const result = await client.query(
      `UPDATE redaction_rh.cv_attachments SET seen=true,seen_at=now(),seen_by=$2 WHERE id=$1 AND NOT seen RETURNING collaborator_id`,
      [attachmentId, actor.email],
    );
    if (!result.rowCount) return false;
    await audit(client, actor.email, 'cv_piece_vue', result.rows[0].collaborator_id);
    return true;
  } finally {
    client.release();
  }
}

// ---------------------------------------------------------------- Signature du dossier personnel

export async function saveCvSignature(principal: RhPrincipal, input: {
  mode: unknown; image?: unknown; text?: unknown;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const personId = await myPersonId(principal);
  if (!personId) return { ok: false, error: 'Aucune fiche RH liée à ce compte.' };
  const mode = input.mode;
  if (mode !== 'dessin' && mode !== 'import' && mode !== 'texte') return { ok: false, error: 'Mode de signature invalide.' };
  let bytes: Buffer | null = null;
  let text: string | null = null;
  if (mode === 'texte') {
    text = typeof input.text === 'string' ? input.text.trim() : '';
    if (!text || text.length > 120 || /[\u0000-\u001f\u007f]/.test(text)) return { ok: false, error: 'Saisissez votre nom tel que vous le signez (120 caractères maximum).' };
  } else {
    bytes = parseSignaturePng(input.image);
    if (!bytes) return { ok: false, error: 'Signature PNG invalide (400 Ko maximum).' };
  }
  await db().query(
    `INSERT INTO redaction_rh.employee_profiles(collaborator_id,cv_signature,cv_signature_mode,cv_signature_text,cv_signature_updated_at)
     VALUES($1,$2,$3,$4,now())
     ON CONFLICT (collaborator_id) DO UPDATE SET cv_signature=EXCLUDED.cv_signature,cv_signature_mode=EXCLUDED.cv_signature_mode,
       cv_signature_text=EXCLUDED.cv_signature_text,cv_signature_updated_at=now()`,
    [personId, bytes, mode, text],
  );
  return { ok: true };
}

export async function getPersonalSignature(principal: RhPrincipal): Promise<CvSignatureState | null> {
  const personId = await myPersonId(principal);
  if (!personId) return null;
  const result = await db().query(
    `SELECT cv_signature_mode AS mode,cv_signature_text AS text,cv_signature_updated_at AS "updatedAt",encode(cv_signature,'base64') AS photo
     FROM redaction_rh.employee_profiles WHERE collaborator_id=$1`, [personId]);
  const row = result.rows[0];
  if (!row?.mode) return null;
  return {
    mode: row.mode, text: row.text ?? '', updatedAt: String(row.updatedAt ?? ''),
    dataUrl: row.photo ? `data:image/png;base64,${row.photo}` : null,
  };
}

// ---------------------------------------------------------------- Rappels automatiques (cron)

/**
 * Rappels J-3 et à l'échéance : notification seulement, jamais de sanction. Idempotent
 * (horodatages par étape + contrainte d'unicité des notifications).
 */
export async function sendCvReminders(): Promise<{ sent: number; scanned: number }> {
  const result = await db().query(
    `SELECT r.id,r.collaborator_id,to_char(r.due_date,'YYYY-MM-DD') AS "dueDate",r.reminder_j3_at AS "j3",r.reminder_due_at AS "due"
     FROM redaction_rh.cv_requests r JOIN redaction_rh.collaborators c ON c.id=r.collaborator_id
     WHERE r.status='ouverte' AND r.due_date IS NOT NULL AND NOT c.archived LIMIT 500`);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Kinshasa' });
  const client = await db().connect();
  let sent = 0;
  try {
    for (const row of result.rows) {
      const due = Date.parse(`${row.dueDate}T00:00:00Z`);
      const now = Date.parse(`${today}T00:00:00Z`);
      if (!Number.isFinite(due) || !Number.isFinite(now)) continue;
      const days = Math.round((due - now) / 86_400_000);
      const stage = days === 3 && !row.j3 ? 1 : days <= 0 && days > -30 && !row.due ? 2 : 0;
      if (!stage) continue;
      await client.query('BEGIN');
      try {
        await client.query(stage === 1
          ? `UPDATE redaction_rh.cv_requests SET reminder_j3_at=now() WHERE id=$1 AND reminder_j3_at IS NULL AND status='ouverte'`
          : `UPDATE redaction_rh.cv_requests SET reminder_due_at=now() WHERE id=$1 AND reminder_due_at IS NULL AND status='ouverte'`, [row.id]);
        await queueRhNotification(client, row.collaborator_id, 'cv_relance', row.id, stage === 1 ? 1 : 2);
        await client.query('COMMIT');
        sent += 1;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      }
    }
    return { sent, scanned: result.rowCount ?? 0 };
  } finally {
    client.release();
  }
}

/** Jeton de vérification : comparaison en temps constant de l'empreinte SHA-256 (le jeton n'est jamais stocké). */
export function tokenMatches(storedHash: Buffer, token: string): boolean {
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(token)) return false;
  const candidate = sha256(token);
  return candidate.length === storedHash.length && timingSafeEqual(candidate, storedHash);
}