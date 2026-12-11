import 'server-only';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { db, queueManagementEvent, queueRhNotification } from './database';
import {
  DISPUTE_CATEGORY_META,
  fallbackDossierNumber,
  formatDossierNumber,
  type Dispute,
  type DisputeCategory,
  type DisputeMessage,
  type DisputeSenderRole,
  type DisputeStatus,
} from './disputes';
import type { RhPrincipal } from './principal';
import { loadRhMessageLimits } from './message-limits';
import { mayReviewWithdrawal } from './withdrawals';

const legacyCols = `id,category,message,status,response,version,created_at AS "createdAt",resolved_at AS "resolvedAt"`;
const supportCols = `id,dossier_number AS "dossierNumber",category,message,status,response,version,created_at AS "createdAt",updated_at AS "updatedAt",resolved_at AS "resolvedAt",closed_at AS "closedAt",closed_by AS "closedBy",last_message_by AS "lastMessageBy"`;

export interface AdminDisputeSummary {
  id: string;
  dossierNumber: string;
  collaboratorId: string;
  firstName: string;
  lastName: string;
  team?: string | null;
  category: DisputeCategory;
  status: DisputeStatus;
  message: string;
  response: string | null;
  lastMessageBy: DisputeSenderRole;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  closedAt: string | null;
  version: number;
}

type RawDisputeRow = {
  id: string;
  dossierNumber?: string | null;
  category: DisputeCategory;
  message: string;
  status: DisputeStatus;
  response: string | null;
  version: number;
  createdAt: string;
  updatedAt?: string | null;
  resolvedAt: string | null;
  closedAt?: string | null;
  closedBy?: string | null;
  lastMessageBy?: DisputeSenderRole | null;
};

async function hasSupportSchema(client?: PoolClient): Promise<boolean> {
  try {
    const queryable = client ?? db();
    const res = await queryable.query(`SELECT to_regclass('redaction_rh.dispute_messages') IS NOT NULL AS ready`);
    return !!res.rows[0]?.ready;
  } catch {
    return false;
  }
}

async function hasChatTransferSchema(client?: PoolClient): Promise<boolean> {
  try {
    const queryable = client ?? db();
    const res = await queryable.query(
      `SELECT 1 FROM information_schema.columns WHERE table_schema='redaction_rh' AND table_name='dispute_messages' AND column_name='source_chat_message_id' LIMIT 1`,
    );
    return !!res.rowCount;
  } catch {
    return false;
  }
}

function synthesizeMessages(row: RawDisputeRow): DisputeMessage[] {
  const messages: DisputeMessage[] = [
    {
      id: `${row.id}-initial`,
      senderRole: 'collaborator',
      body: row.message,
      emailedAt: null,
      createdAt: row.createdAt,
    },
  ];
  if (row.response) {
    messages.push({
      id: `${row.id}-response`,
      senderRole: 'rh',
      body: row.response,
      emailedAt: null,
      createdAt: row.resolvedAt ?? row.updatedAt ?? row.createdAt,
    });
  }
  return messages;
}

function normalizeDisputeRow(row: RawDisputeRow, messages?: DisputeMessage[]): Dispute {
  const createdAt = row.createdAt;
  const resolvedAt = row.resolvedAt ?? null;
  return {
    id: row.id,
    dossierNumber: row.dossierNumber || fallbackDossierNumber(row.id, createdAt),
    category: row.category,
    message: row.message,
    status: row.status,
    response: row.response ?? null,
    version: Number(row.version),
    createdAt,
    updatedAt: row.updatedAt ?? resolvedAt ?? createdAt,
    resolvedAt,
    closedAt: row.closedAt ?? (row.status === 'closed' || row.status === 'answered' ? resolvedAt : null),
    closedBy: row.closedBy ?? null,
    lastMessageBy: row.lastMessageBy ?? (row.response ? 'rh' : 'collaborator'),
    messages: messages && messages.length ? messages : synthesizeMessages(row),
  };
}

async function hydrateDisputes(rows: RawDisputeRow[], supportReady: boolean): Promise<Dispute[]> {
  if (!rows.length) return [];
  if (!supportReady) return rows.map((row) => normalizeDisputeRow(row));
  const ids = rows.map((row) => row.id);
  const transferReady = await hasChatTransferSchema();
  const msgCols = transferReady
    ? `id, dispute_id AS "disputeId", sender_role AS "senderRole", sender_email AS "senderEmail", body, emailed_at AS "emailedAt", created_at AS "createdAt", source_chat_message_id AS "sourceChatMessageId", source_chat_room_id AS "sourceChatRoomId", forwarded_by AS "forwardedBy", forwarded_at AS "forwardedAt", origin_created_at AS "originCreatedAt", forward_note AS "forwardNote"`
    : `id, dispute_id AS "disputeId", sender_role AS "senderRole", sender_email AS "senderEmail", body, emailed_at AS "emailedAt", created_at AS "createdAt"`;
  const msgResult = await db().query(
    `SELECT ${msgCols}
     FROM redaction_rh.dispute_messages
     WHERE dispute_id = ANY($1::uuid[])
     ORDER BY created_at ASC, id ASC`,
    [ids],
  );
  const byDispute = new Map<string, DisputeMessage[]>();
  for (const row of msgResult.rows as Array<DisputeMessage & { disputeId: string }>) {
    const list = byDispute.get(row.disputeId) ?? [];
    list.push({
      id: row.id,
      senderRole: row.senderRole,
      senderEmail: row.senderEmail,
      body: row.body,
      emailedAt: row.emailedAt ?? null,
      createdAt: row.createdAt,
      ...(transferReady
        ? {
            sourceChatMessageId: row.sourceChatMessageId ?? null,
            sourceChatRoomId: row.sourceChatRoomId ?? null,
            forwardedBy: row.forwardedBy ?? null,
            forwardedAt: row.forwardedAt ?? null,
            originCreatedAt: row.originCreatedAt ?? null,
            forwardNote: row.forwardNote ?? null,
          }
        : {}),
    });
    byDispute.set(row.disputeId, list);
  }
  return rows.map((row) => normalizeDisputeRow(row, byDispute.get(row.id)));
}

/**
 * Exécute une opération optionnelle (notification) sous SAVEPOINT PostgreSQL afin qu'une
 * contrainte non encore migrée ne fasse pas échouer la création ou l'envoi d'une contestation.
 */
async function tryWithSavepoint(client: PoolClient, name: string, fn: () => Promise<void>): Promise<void> {
  await client.query(`SAVEPOINT ${name}`);
  try {
    await fn();
    await client.query(`RELEASE SAVEPOINT ${name}`);
  } catch (error) {
    await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
    console.warn(`[rh] contestations savepoint ${name} ignoré`, error instanceof Error ? error.message : 'erreur inconnue');
  }
}

async function notifyCollaboratorDisputeEmail(input: {
  email: string | null | undefined;
  disputeId: string;
  dossierNumber: string;
  category: DisputeCategory;
  title: string;
  subject: string;
  messageBody: string;
  closed: boolean;
  messageId?: string | null;
  supportReady?: boolean;
}): Promise<boolean> {
  const email = input.email?.trim().toLowerCase();
  if (!email) return false;
  let emailed = false;
  try {
    const [{ sendRhNotificationEmail }, { notifyCollaboratorByEmail }, { rhNotificationPush }, { notificationAllowed }] = await Promise.all([
      import('./notification-email'),
      import('../web-push'),
      import('./notifications'),
      import('./notification-preferences-db'),
    ]);

    const allowed = await notificationAllowed(email, 'contestations');
    if (allowed) {
      const pushBase = rhNotificationPush('dispute');
      void notifyCollaboratorByEmail(email, {
        ...pushBase,
        title: input.title,
        url: `/mon-rh/contestations?dossier=${encodeURIComponent(input.disputeId)}`,
      }).catch(() => undefined);
    }

    const categoryLabel = DISPUTE_CATEGORY_META[input.category]?.label ?? input.category;
    emailed = await sendRhNotificationEmail(email, {
      title: input.title,
      subject: input.subject,
      eyebrow: 'Support RH · Contestations',
      body: input.messageBody,
      audience: 'employee',
      ctaLabel: `Ouvrir le dossier ${input.dossierNumber}`,
      url: `/mon-rh/contestations?dossier=${encodeURIComponent(input.disputeId)}`,
      sections: [
        { label: 'Dossier', value: input.dossierNumber },
        { label: 'Sujet', value: categoryLabel },
        { label: 'Statut', value: input.closed ? 'Dossier fermé' : 'Dossier ouvert (réponse possible)' },
      ],
      footnote: input.closed
        ? 'Ce dossier a été fermé. Vous pouvez consulter l’historique complet depuis votre espace RH.'
        : 'Vous pouvez répondre directement dans ce fil depuis votre espace RH.',
    });

    if (emailed && input.messageId && input.supportReady) {
      await db()
        .query(`UPDATE redaction_rh.dispute_messages SET emailed_at = now() WHERE id = $1`, [input.messageId])
        .catch(() => undefined);
    }
  } catch (error) {
    console.warn('[rh] e-mail réponse contestation indisponible', error instanceof Error ? error.message : 'erreur inconnue');
  }
  return emailed;
}

async function notifyManagersContestation(input: {
  disputeId: string;
  dossierNumber: string;
  category: DisputeCategory;
  collaboratorName: string;
  excerpt: string;
  isReply: boolean;
}): Promise<void> {
  try {
    const rows = await db().query(
      `SELECT DISTINCT l.account_email AS email
       FROM redaction_rh.role_grants g
       JOIN redaction_rh.account_links l ON l.collaborator_id=g.collaborator_id
       WHERE g.role IN ('rh_manager','finance_manager') AND l.account_email IS NOT NULL`,
    );
    if (!rows.rowCount) return;
    const [{ notifyCollaboratorByEmail }, { sendRhNotificationEmail }, { filterAllowedEmails }] = await Promise.all([
      import('../web-push'),
      import('./notification-email'),
      import('./notification-preferences-db'),
    ]);
    const recipients = await filterAllowedEmails(rows.rows.map((row) => row.email as string), 'demandes_gestion');
    if (!recipients.length) return;
    const categoryLabel = DISPUTE_CATEGORY_META[input.category]?.label ?? input.category;
    const payload = {
      title: input.isReply
        ? `Nouveau message sur le dossier ${input.dossierNumber}`
        : `Nouveau dossier de contestation ${input.dossierNumber}`,
      subject: input.isReply
        ? `Réponse collaborateur — ${input.dossierNumber}`
        : `Nouvelle contestation ${input.dossierNumber}`,
      eyebrow: 'Support RH · Gestion',
      body: input.excerpt.slice(0, 5000),
      ctaLabel: `Ouvrir le dossier ${input.dossierNumber}`,
      url: `/rh/contestations?dossier=${encodeURIComponent(input.disputeId)}`,
      audience: 'manager' as const,
      sections: [
        { label: 'Dossier', value: input.dossierNumber },
        { label: 'Collaborateur', value: input.collaboratorName },
        { label: 'Sujet', value: categoryLabel },
      ],
    };
    await Promise.allSettled(
      recipients.flatMap((email) => [
        notifyCollaboratorByEmail(email, payload),
        sendRhNotificationEmail(email, payload),
      ]),
    );
  } catch (error) {
    console.warn('[rh] notification gestionnaire contestation', error instanceof Error ? error.message : 'erreur inconnue');
  }
}

export async function listMyDisputes(principal: RhPrincipal): Promise<Dispute[]> {
  const supportReady = await hasSupportSchema();
  const cols = supportReady
    ? `d.id,d.dossier_number AS "dossierNumber",d.category,d.message,d.status,d.response,d.version,d.created_at AS "createdAt",d.updated_at AS "updatedAt",d.resolved_at AS "resolvedAt",d.closed_at AS "closedAt",d.closed_by AS "closedBy",d.last_message_by AS "lastMessageBy"`
    : `d.id,d.category,d.message,d.status,d.response,d.version,d.created_at AS "createdAt",d.resolved_at AS "resolvedAt"`;
  const order = supportReady ? `COALESCE(d.updated_at, d.created_at) DESC, d.id` : `d.created_at DESC, d.id`;
  const result = await db().query(
    `SELECT ${cols}
     FROM redaction_rh.disputes d
     JOIN redaction_rh.collaborators c ON c.id=d.collaborator_id
     JOIN redaction_rh.account_links l ON l.collaborator_id=c.id AND l.account_id=d.requester_account_id AND lower(l.account_email)=lower(d.requester_email)
     WHERE l.account_id=$1 AND lower(l.account_email)=lower($2) AND NOT c.archived
     ORDER BY ${order} LIMIT 500`,
    [principal.id, principal.email],
  );
  return hydrateDisputes(result.rows as RawDisputeRow[], supportReady);
}

export async function listOpenDisputes(): Promise<AdminDisputeSummary[]> {
  const supportReady = await hasSupportSchema();
  const cols = supportReady
    ? `d.id,d.dossier_number AS "dossierNumber",d.collaborator_id AS "collaboratorId",c.first_name AS "firstName",c.last_name AS "lastName",c.team,d.category,d.status,d.message,d.response,d.last_message_by AS "lastMessageBy",d.created_at AS "createdAt",d.updated_at AS "updatedAt",d.resolved_at AS "resolvedAt",d.closed_at AS "closedAt",d.version`
    : `d.id,d.collaborator_id AS "collaboratorId",c.first_name AS "firstName",c.last_name AS "lastName",c.team,d.category,d.status,d.message,d.response,d.created_at AS "createdAt",d.resolved_at AS "resolvedAt",d.version`;
  const result = await db().query(
    `SELECT ${cols}
     FROM redaction_rh.disputes d
     JOIN redaction_rh.collaborators c ON c.id=d.collaborator_id
     WHERE d.status='open' AND NOT c.archived
     ORDER BY d.created_at ASC, d.id LIMIT 100`,
  );
  return (result.rows as Array<Partial<AdminDisputeSummary> & { id: string; collaboratorId: string; firstName: string; lastName: string; category: DisputeCategory; createdAt: string }>).map((row) => ({
    id: row.id,
    dossierNumber: row.dossierNumber || fallbackDossierNumber(row.id, row.createdAt),
    collaboratorId: row.collaboratorId,
    firstName: row.firstName,
    lastName: row.lastName,
    team: row.team ?? null,
    category: row.category,
    status: (row.status ?? 'open') as DisputeStatus,
    message: row.message ?? '',
    response: row.response ?? null,
    lastMessageBy: (row.lastMessageBy ?? (row.response ? 'rh' : 'collaborator')) as DisputeSenderRole,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt ?? row.createdAt,
    resolvedAt: row.resolvedAt ?? null,
    closedAt: row.closedAt ?? null,
    version: Number(row.version ?? 1),
  }));
}

export async function listAllDisputes(statusFilter: 'open' | 'closed' | 'all' = 'all'): Promise<AdminDisputeSummary[]> {
  const supportReady = await hasSupportSchema();
  const cols = supportReady
    ? `d.id,d.dossier_number AS "dossierNumber",d.collaborator_id AS "collaboratorId",c.first_name AS "firstName",c.last_name AS "lastName",c.team,d.category,d.status,d.message,d.response,d.last_message_by AS "lastMessageBy",d.created_at AS "createdAt",d.updated_at AS "updatedAt",d.resolved_at AS "resolvedAt",d.closed_at AS "closedAt",d.version`
    : `d.id,d.collaborator_id AS "collaboratorId",c.first_name AS "firstName",c.last_name AS "lastName",c.team,d.category,d.status,d.message,d.response,d.created_at AS "createdAt",d.resolved_at AS "resolvedAt",d.version`;
  const where = statusFilter === 'open'
    ? `d.status='open'`
    : statusFilter === 'closed'
      ? `d.status IN ('answered','closed','cancelled')`
      : 'TRUE';
  const order = supportReady
    ? `(d.status='open') DESC, (d.last_message_by='collaborator' AND d.status='open') DESC, COALESCE(d.updated_at, d.created_at) DESC, d.id`
    : `(d.status='open') DESC, d.created_at DESC, d.id`;
  const result = await db().query(
    `SELECT ${cols}
     FROM redaction_rh.disputes d
     JOIN redaction_rh.collaborators c ON c.id=d.collaborator_id
     WHERE ${where} AND NOT c.archived
     ORDER BY ${order} LIMIT 300`,
  );
  return (result.rows as Array<Partial<AdminDisputeSummary> & { id: string; collaboratorId: string; firstName: string; lastName: string; category: DisputeCategory; createdAt: string }>).map((row) => ({
    id: row.id,
    dossierNumber: row.dossierNumber || fallbackDossierNumber(row.id, row.createdAt),
    collaboratorId: row.collaboratorId,
    firstName: row.firstName,
    lastName: row.lastName,
    team: row.team ?? null,
    category: row.category,
    status: (row.status ?? 'open') as DisputeStatus,
    message: row.message ?? '',
    response: row.response ?? null,
    lastMessageBy: (row.lastMessageBy ?? (row.response ? 'rh' : 'collaborator')) as DisputeSenderRole,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt ?? row.createdAt,
    resolvedAt: row.resolvedAt ?? null,
    closedAt: row.closedAt ?? null,
    version: Number(row.version ?? 1),
  }));
}

export async function listDisputes(collaboratorId: string): Promise<Dispute[]> {
  const supportReady = await hasSupportSchema();
  const cols = supportReady ? supportCols : legacyCols;
  const order = supportReady ? `COALESCE(updated_at, created_at) DESC, id` : `created_at DESC, id`;
  const result = await db().query(
    `SELECT ${cols} FROM redaction_rh.disputes WHERE collaborator_id=$1 ORDER BY ${order} LIMIT 500`,
    [collaboratorId],
  );
  return hydrateDisputes(result.rows as RawDisputeRow[], supportReady);
}

export async function getDisputeById(disputeId: string): Promise<Dispute | null> {
  const supportReady = await hasSupportSchema();
  const cols = supportReady ? supportCols : legacyCols;
  const result = await db().query(`SELECT ${cols} FROM redaction_rh.disputes WHERE id=$1`, [disputeId]);
  if (!result.rowCount) return null;
  const [hydrated] = await hydrateDisputes(result.rows as RawDisputeRow[], supportReady);
  return hydrated ?? null;
}

export async function createMyDispute(
  principal: RhPrincipal,
  input: { key: string; category: DisputeCategory; message: string },
): Promise<Dispute | null> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const person = await client.query(
      `SELECT c.id, c.first_name AS "firstName", c.last_name AS "lastName", l.account_email AS "linkedEmail"
       FROM redaction_rh.collaborators c
       JOIN redaction_rh.account_links l ON l.collaborator_id=c.id
       WHERE l.account_id=$1 AND lower(l.account_email)=lower($2) AND NOT c.archived
       FOR UPDATE OF c`,
      [principal.id, principal.email],
    );
    if (!person.rowCount) {
      await client.query('ROLLBACK');
      return null;
    }
    const id = person.rows[0].id as string;
    const linkedEmail = String(person.rows[0].linkedEmail || principal.email);
    const collaboratorName = `${person.rows[0].firstName} ${person.rows[0].lastName}`.trim();
    const link = await client.query(
      'SELECT 1 FROM redaction_rh.account_links WHERE collaborator_id=$1 AND account_id=$2 AND lower(account_email)=lower($3)',
      [id, principal.id, principal.email],
    );
    if (!link.rowCount) {
      await client.query('ROLLBACK');
      return null;
    }

    const supportReady = await hasSupportSchema(client);
    const disputeId = randomUUID();
    let dossierNumber: string | null = null;
    if (supportReady) {
      const seqRes = await client.query(`SELECT nextval('redaction_rh.dispute_number_seq') AS seq`);
      dossierNumber = formatDossierNumber(seqRes.rows[0].seq, new Date());
    }

    const cols = supportReady ? supportCols : legacyCols;
    const result = supportReady
      ? await client.query(
          `INSERT INTO redaction_rh.disputes (id,collaborator_id,requester_account_id,requester_email,idempotency_key,category,message,dossier_number,last_message_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'collaborator')
           ON CONFLICT (requester_account_id,idempotency_key) DO NOTHING
           RETURNING ${cols}`,
          [disputeId, id, principal.id, linkedEmail, input.key, input.category, input.message, dossierNumber],
        )
      : await client.query(
          `INSERT INTO redaction_rh.disputes (id,collaborator_id,requester_account_id,requester_email,idempotency_key,category,message)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (requester_account_id,idempotency_key) DO NOTHING
           RETURNING ${cols}`,
          [disputeId, id, principal.id, linkedEmail, input.key, input.category, input.message],
        );

    if (!result.rowCount) {
      const previous = await client.query(
        `SELECT ${cols} FROM redaction_rh.disputes
         WHERE collaborator_id=$1 AND requester_account_id=$2 AND lower(requester_email)=lower($3) AND idempotency_key=$4 AND category=$5 AND message=$6`,
        [id, principal.id, principal.email, input.key, input.category, input.message],
      );
      if (!previous.rowCount) {
        await client.query('ROLLBACK');
        return null;
      }
      await client.query('COMMIT');
      const [hydrated] = await hydrateDisputes(previous.rows as RawDisputeRow[], supportReady);
      return hydrated ?? null;
    }

    const created = result.rows[0] as RawDisputeRow;
    if (supportReady) {
      await client.query(
        `INSERT INTO redaction_rh.dispute_messages (id,dispute_id,sender_role,sender_email,body)
         VALUES ($1,$2,'collaborator',$3,$4)`,
        [randomUUID(), created.id, principal.email, input.message],
      );
    }

    await client.query(
      'INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,dispute_id) VALUES ($1,$2,$3,$4)',
      [principal.email, 'dispute_create', id, created.id],
    );
    await queueManagementEvent(client, 'contestation', created.id);
    await tryWithSavepoint(client, 'rh_dispute_notif_sp', () =>
      queueRhNotification(client, id, 'dispute_created', created.id, 1),
    );
    await client.query('COMMIT');

    const [hydrated] = await hydrateDisputes([created], supportReady);
    void notifyManagersContestation({
      disputeId: created.id,
      dossierNumber: hydrated.dossierNumber,
      category: input.category,
      collaboratorName,
      excerpt: input.message,
      isReply: false,
    });
    return hydrated;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function replyMyDispute(
  principal: RhPrincipal,
  id: string,
  version: number,
  message: string,
): Promise<Dispute | null> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const supportReady = await hasSupportSchema(client);
    if (!supportReady) {
      await client.query('ROLLBACK');
      return null;
    }
    const person = await client.query(
      `SELECT c.id, c.first_name AS "firstName", c.last_name AS "lastName"
       FROM redaction_rh.collaborators c
       JOIN redaction_rh.account_links l ON l.collaborator_id=c.id
       WHERE l.account_id=$1 AND lower(l.account_email)=lower($2) AND NOT c.archived
       FOR UPDATE OF c`,
      [principal.id, principal.email],
    );
    if (!person.rowCount) {
      await client.query('ROLLBACK');
      return null;
    }
    const collaboratorId = person.rows[0].id as string;
    const collaboratorName = `${person.rows[0].firstName} ${person.rows[0].lastName}`.trim();
    const result = await client.query(
      `UPDATE redaction_rh.disputes
       SET version=version+1, updated_at=now(), last_message_by='collaborator'
       WHERE id=$1 AND collaborator_id=$2 AND requester_account_id=$3 AND lower(requester_email)=lower($4) AND version=$5 AND status='open'
       RETURNING ${supportCols}`,
      [id, collaboratorId, principal.id, principal.email, version],
    );
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return null;
    }
    await client.query(
      `INSERT INTO redaction_rh.dispute_messages (id,dispute_id,sender_role,sender_email,body)
       VALUES ($1,$2,'collaborator',$3,$4)`,
      [randomUUID(), id, principal.email, message],
    );
    await client.query(
      'INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,dispute_id) VALUES ($1,$2,$3,$4)',
      [principal.email, 'dispute_reply', collaboratorId, id],
    );
    await tryWithSavepoint(client, 'rh_dispute_reply_mgmt_sp', () =>
      queueManagementEvent(client, 'contestation', id),
    );
    await client.query('COMMIT');

    const [hydrated] = await hydrateDisputes([result.rows[0] as RawDisputeRow], true);
    void notifyManagersContestation({
      disputeId: id,
      dossierNumber: hydrated.dossierNumber,
      category: hydrated.category,
      collaboratorName,
      excerpt: message,
      isReply: true,
    });
    return hydrated;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function closeMyDispute(principal: RhPrincipal, id: string, version: number): Promise<Dispute | null> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const supportReady = await hasSupportSchema(client);
    const person = await client.query(
      `SELECT c.id FROM redaction_rh.collaborators c
       JOIN redaction_rh.account_links l ON l.collaborator_id=c.id
       WHERE l.account_id=$1 AND lower(l.account_email)=lower($2) AND NOT c.archived
       FOR UPDATE OF c`,
      [principal.id, principal.email],
    );
    if (!person.rowCount) {
      await client.query('ROLLBACK');
      return null;
    }
    const collaboratorId = person.rows[0].id as string;
    const result = supportReady
      ? await client.query(
          `UPDATE redaction_rh.disputes
           SET status='closed', resolved_at=now(), closed_at=now(), closed_by=$6, updated_at=now(), version=version+1
           WHERE id=$1 AND collaborator_id=$2 AND requester_account_id=$3 AND lower(requester_email)=lower($4) AND version=$5 AND status='open'
           RETURNING ${supportCols}`,
          [id, collaboratorId, principal.id, principal.email, version, principal.email],
        )
      : await client.query(
          `UPDATE redaction_rh.disputes
           SET status='cancelled', version=version+1
           WHERE id=$1 AND collaborator_id=$2 AND requester_account_id=$3 AND lower(requester_email)=lower($4) AND version=$5 AND status='open'
           RETURNING ${legacyCols}`,
          [id, collaboratorId, principal.id, principal.email, version],
        );
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return null;
    }
    await client.query(
      'INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,dispute_id) VALUES ($1,$2,$3,$4)',
      [principal.email, 'dispute_close', collaboratorId, id],
    );
    await client.query('COMMIT');
    const [hydrated] = await hydrateDisputes([result.rows[0] as RawDisputeRow], supportReady);
    return hydrated;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function cancelMyDispute(principal: RhPrincipal, id: string, version: number): Promise<boolean> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const person = await client.query(
      `SELECT c.id FROM redaction_rh.collaborators c
       JOIN redaction_rh.account_links l ON l.collaborator_id=c.id
       WHERE l.account_id=$1 AND lower(l.account_email)=lower($2) AND NOT c.archived
       FOR UPDATE OF c`,
      [principal.id, principal.email],
    );
    if (!person.rowCount) {
      await client.query('ROLLBACK');
      return false;
    }
    const collaboratorId = person.rows[0].id as string;
    const linked = await client.query(
      'SELECT 1 FROM redaction_rh.account_links WHERE collaborator_id=$1 AND account_id=$2 AND lower(account_email)=lower($3)',
      [collaboratorId, principal.id, principal.email],
    );
    if (!linked.rowCount) {
      await client.query('ROLLBACK');
      return false;
    }
    const supportReady = await hasSupportSchema(client);
    const updateSql = supportReady
      ? `UPDATE redaction_rh.disputes SET status='cancelled', updated_at=now(), version=version+1
         WHERE id=$1 AND collaborator_id=$2 AND requester_account_id=$3 AND lower(requester_email)=lower($4) AND version=$5 AND status='open' RETURNING id`
      : `UPDATE redaction_rh.disputes SET status='cancelled', version=version+1
         WHERE id=$1 AND collaborator_id=$2 AND requester_account_id=$3 AND lower(requester_email)=lower($4) AND version=$5 AND status='open' RETURNING id`;
    const result = await client.query(updateSql, [id, collaboratorId, principal.id, principal.email, version]);
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query(
      'INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,dispute_id) VALUES ($1,$2,$3,$4)',
      [principal.email, 'dispute_cancel', collaboratorId, id],
    );
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function replyDisputeAsRh(
  id: string,
  version: number,
  response: string,
  actor: string,
  close = false,
): Promise<{ ok: boolean; dispute?: Dispute; emailed?: boolean }> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const supportReady = await hasSupportSchema(client);
    const record = await client.query(
      'SELECT collaborator_id, requester_account_id, requester_email, category, dossier_number FROM redaction_rh.disputes WHERE id=$1',
      [id],
    ).catch(async () =>
      client.query('SELECT collaborator_id, requester_account_id, requester_email, category FROM redaction_rh.disputes WHERE id=$1', [id]),
    );
    if (!record.rowCount) {
      await client.query('ROLLBACK');
      return { ok: false };
    }
    const row = record.rows[0] as {
      collaborator_id: string;
      requester_account_id: number;
      requester_email: string;
      category: DisputeCategory;
      dossier_number?: string | null;
    };
    const collaboratorId = row.collaborator_id;
    const person = await client.query('SELECT id FROM redaction_rh.collaborators WHERE id=$1 AND NOT archived FOR UPDATE', [collaboratorId]);
    if (!person.rowCount) {
      await client.query('ROLLBACK');
      return { ok: false };
    }
    const link = await client.query('SELECT account_id, account_email FROM redaction_rh.account_links WHERE collaborator_id=$1', [collaboratorId]);
    if (
      !link.rowCount ||
      link.rows[0].account_id !== row.requester_account_id ||
      String(link.rows[0].account_email).toLowerCase() !== String(row.requester_email).toLowerCase() ||
      !mayReviewWithdrawal(actor, row.requester_email, link.rows[0]?.account_email ?? null)
    ) {
      await client.query('ROLLBACK');
      return { ok: false };
    }

    const effectiveClose = supportReady ? close : true;
    const nextVersion = version + 1;
    const result = supportReady
      ? await client.query(
          effectiveClose
            ? `UPDATE redaction_rh.disputes
               SET status='closed', response=$1, resolved_at=now(), closed_at=now(), closed_by=$5, updated_at=now(), last_message_by='rh', version=version+1
               WHERE id=$2 AND collaborator_id=$3 AND version=$4 AND status='open'
               RETURNING ${supportCols}`
            : `UPDATE redaction_rh.disputes
               SET response=$1, updated_at=now(), last_message_by='rh', version=version+1
               WHERE id=$2 AND collaborator_id=$3 AND version=$4 AND status='open'
               RETURNING ${supportCols}`,
          effectiveClose ? [response, id, collaboratorId, version, actor] : [response, id, collaboratorId, version],
        )
      : await client.query(
          `UPDATE redaction_rh.disputes
           SET status='answered', response=$1, resolved_at=now(), version=version+1
           WHERE id=$2 AND collaborator_id=$3 AND version=$4 AND status='open'
           RETURNING ${legacyCols}`,
          [response, id, collaboratorId, version],
        );

    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return { ok: false };
    }

    const messageId = supportReady ? randomUUID() : null;
    if (supportReady && messageId) {
      await client.query(
        `INSERT INTO redaction_rh.dispute_messages (id,dispute_id,sender_role,sender_email,body)
         VALUES ($1,$2,'rh',$3,$4)`,
        [messageId, id, actor, response],
      );
    }

    await client.query(
      'INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,dispute_id) VALUES ($1,$2,$3,$4)',
      [actor, effectiveClose ? 'dispute_close' : 'dispute_reply', collaboratorId, id],
    );
    await tryWithSavepoint(client, 'rh_dispute_answer_notif_sp', async () => {
      if (!(await isNotificationsEnabled(client))) return;
      await client.query(
        `INSERT INTO redaction_rh.notifications (id,collaborator_id,account_id,account_email,event_type,source_id,source_version)
         SELECT $1,l.collaborator_id,l.account_id,l.account_email,'dispute',$3,$4
         FROM redaction_rh.account_links l
         WHERE l.collaborator_id=$2
         ON CONFLICT (collaborator_id,event_type,source_id,source_version) DO NOTHING`,
        [randomUUID(), collaboratorId, id, nextVersion],
      );
    });
    await client.query('COMMIT');

    const [hydrated] = await hydrateDisputes([result.rows[0] as RawDisputeRow], supportReady);
    const dossierNumber = hydrated.dossierNumber;
    const emailed = await notifyCollaboratorDisputeEmail({
      email: row.requester_email,
      disputeId: id,
      dossierNumber,
      category: row.category,
      title: effectiveClose
        ? `Réponse et clôture du dossier ${dossierNumber}`
        : `Nouvelle réponse sur le dossier ${dossierNumber}`,
      subject: `Réponse dossier ${dossierNumber} — ${DISPUTE_CATEGORY_META[row.category]?.label ?? row.category}`,
      messageBody: response,
      closed: effectiveClose,
      messageId,
      supportReady,
    });
    if (emailed && hydrated.messages?.length && messageId) {
      hydrated.messages = hydrated.messages.map((m) => (m.id === messageId ? { ...m, emailedAt: new Date().toISOString() } : m));
    }
    return { ok: true, dispute: hydrated, emailed };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function closeDisputeAsRh(
  id: string,
  version: number,
  actor: string,
  closingNote?: string | null,
): Promise<{ ok: boolean; dispute?: Dispute; emailed?: boolean }> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const supportReady = await hasSupportSchema(client);
    const record = await client.query(
      'SELECT collaborator_id, requester_account_id, requester_email, category, response FROM redaction_rh.disputes WHERE id=$1',
      [id],
    );
    if (!record.rowCount) {
      await client.query('ROLLBACK');
      return { ok: false };
    }
    const row = record.rows[0] as {
      collaborator_id: string;
      requester_account_id: number;
      requester_email: string;
      category: DisputeCategory;
      response: string | null;
    };
    const collaboratorId = row.collaborator_id;
    const person = await client.query('SELECT id FROM redaction_rh.collaborators WHERE id=$1 AND NOT archived FOR UPDATE', [collaboratorId]);
    if (!person.rowCount) {
      await client.query('ROLLBACK');
      return { ok: false };
    }
    const link = await client.query('SELECT account_id, account_email FROM redaction_rh.account_links WHERE collaborator_id=$1', [collaboratorId]);
    if (
      !link.rowCount ||
      link.rows[0].account_id !== row.requester_account_id ||
      String(link.rows[0].account_email).toLowerCase() !== String(row.requester_email).toLowerCase() ||
      !mayReviewWithdrawal(actor, row.requester_email, link.rows[0]?.account_email ?? null)
    ) {
      await client.query('ROLLBACK');
      return { ok: false };
    }

    const note = closingNote?.trim() || null;
    if (!supportReady && !note && !row.response) {
      await client.query('ROLLBACK');
      return { ok: false };
    }

    const nextVersion = version + 1;
    const result = supportReady
      ? await client.query(
          `UPDATE redaction_rh.disputes
           SET status='closed',
               response=COALESCE($1, response),
               resolved_at=now(),
               closed_at=now(),
               closed_by=$5,
               updated_at=now(),
               last_message_by=CASE WHEN $1 IS NOT NULL THEN 'rh' ELSE last_message_by END,
               version=version+1
           WHERE id=$2 AND collaborator_id=$3 AND version=$4 AND status='open'
           RETURNING ${supportCols}`,
          [note, id, collaboratorId, version, actor],
        )
      : await client.query(
          `UPDATE redaction_rh.disputes
           SET status='answered', response=COALESCE($1, response), resolved_at=now(), version=version+1
           WHERE id=$2 AND collaborator_id=$3 AND version=$4 AND status='open'
           RETURNING ${legacyCols}`,
          [note ?? row.response, id, collaboratorId, version],
        );

    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return { ok: false };
    }

    const messageId = supportReady && note ? randomUUID() : null;
    if (supportReady && note && messageId) {
      await client.query(
        `INSERT INTO redaction_rh.dispute_messages (id,dispute_id,sender_role,sender_email,body)
         VALUES ($1,$2,'rh',$3,$4)`,
        [messageId, id, actor, note],
      );
    }

    await client.query(
      'INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,dispute_id) VALUES ($1,$2,$3,$4)',
      [actor, 'dispute_close', collaboratorId, id],
    );
    await tryWithSavepoint(client, 'rh_dispute_close_notif_sp', async () => {
      if (!(await isNotificationsEnabled(client))) return;
      await client.query(
        `INSERT INTO redaction_rh.notifications (id,collaborator_id,account_id,account_email,event_type,source_id,source_version)
         SELECT $1,l.collaborator_id,l.account_id,l.account_email,'dispute',$3,$4
         FROM redaction_rh.account_links l
         WHERE l.collaborator_id=$2
         ON CONFLICT (collaborator_id,event_type,source_id,source_version) DO NOTHING`,
        [randomUUID(), collaboratorId, id, nextVersion],
      );
    });
    await client.query('COMMIT');

    const [hydrated] = await hydrateDisputes([result.rows[0] as RawDisputeRow], supportReady);
    const emailed = await notifyCollaboratorDisputeEmail({
      email: row.requester_email,
      disputeId: id,
      dossierNumber: hydrated.dossierNumber,
      category: row.category,
      title: `Dossier ${hydrated.dossierNumber} fermé par le service RH`,
      subject: `Clôture dossier ${hydrated.dossierNumber} — ${DISPUTE_CATEGORY_META[row.category]?.label ?? row.category}`,
      messageBody: note || 'Votre dossier de contestation a été marqué comme fermé par le service RH.',
      closed: true,
      messageId,
      supportReady,
    });
    return { ok: true, dispute: hydrated, emailed };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function answerDispute(id: string, version: number, response: string, actor: string): Promise<boolean> {
  const res = await replyDisputeAsRh(id, version, response, actor, true);
  return res.ok;
}

export async function reopenDisputeAsRh(
  id: string,
  version: number,
  actor: string,
  note?: string | null,
): Promise<{ ok: boolean; dispute?: Dispute; emailed?: boolean }> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const supportReady = await hasSupportSchema(client);
    if (!supportReady) {
      await client.query('ROLLBACK');
      return { ok: false };
    }
    const record = await client.query(
      'SELECT collaborator_id, requester_account_id, requester_email, category FROM redaction_rh.disputes WHERE id=$1',
      [id],
    );
    if (!record.rowCount) {
      await client.query('ROLLBACK');
      return { ok: false };
    }
    const row = record.rows[0] as {
      collaborator_id: string;
      requester_account_id: number;
      requester_email: string;
      category: DisputeCategory;
    };
    const collaboratorId = row.collaborator_id;
    const person = await client.query('SELECT id FROM redaction_rh.collaborators WHERE id=$1 AND NOT archived FOR UPDATE', [collaboratorId]);
    if (!person.rowCount) {
      await client.query('ROLLBACK');
      return { ok: false };
    }
    const link = await client.query('SELECT account_id, account_email FROM redaction_rh.account_links WHERE collaborator_id=$1', [collaboratorId]);
    if (
      !link.rowCount ||
      link.rows[0].account_id !== row.requester_account_id ||
      String(link.rows[0].account_email).toLowerCase() !== String(row.requester_email).toLowerCase() ||
      !mayReviewWithdrawal(actor, row.requester_email, link.rows[0]?.account_email ?? null)
    ) {
      await client.query('ROLLBACK');
      return { ok: false };
    }

    const cleanNote = note?.trim() || null;
    const nextVersion = version + 1;
    const result = await client.query(
      `UPDATE redaction_rh.disputes
       SET status='open',
           resolved_at=NULL,
           closed_at=NULL,
           closed_by=NULL,
           updated_at=now(),
           last_message_by=CASE WHEN $1 IS NOT NULL THEN 'rh' ELSE last_message_by END,
           version=version+1
       WHERE id=$2 AND collaborator_id=$3 AND version=$4 AND status IN ('closed','answered','cancelled')
       RETURNING ${supportCols}`,
      [cleanNote, id, collaboratorId, version],
    );
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return { ok: false };
    }

    const messageId = cleanNote ? randomUUID() : null;
    if (cleanNote && messageId) {
      await client.query(
        `INSERT INTO redaction_rh.dispute_messages (id,dispute_id,sender_role,sender_email,body)
         VALUES ($1,$2,'rh',$3,$4)`,
        [messageId, id, actor, cleanNote],
      );
    }

    await client.query(
      'INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,dispute_id) VALUES ($1,$2,$3,$4)',
      [actor, 'dispute_reopen', collaboratorId, id],
    );
    await tryWithSavepoint(client, 'rh_dispute_reopen_notif_sp', async () => {
      if (!(await isNotificationsEnabled(client))) return;
      await client.query(
        `INSERT INTO redaction_rh.notifications (id,collaborator_id,account_id,account_email,event_type,source_id,source_version)
         SELECT $1,l.collaborator_id,l.account_id,l.account_email,'dispute',$3,$4
         FROM redaction_rh.account_links l
         WHERE l.collaborator_id=$2
         ON CONFLICT (collaborator_id,event_type,source_id,source_version) DO NOTHING`,
        [randomUUID(), collaboratorId, id, nextVersion],
      );
    });
    await client.query('COMMIT');

    const [hydrated] = await hydrateDisputes([result.rows[0] as RawDisputeRow], true);
    const emailed = await notifyCollaboratorDisputeEmail({
      email: row.requester_email,
      disputeId: id,
      dossierNumber: hydrated.dossierNumber,
      category: row.category,
      title: `Dossier ${hydrated.dossierNumber} rouvert par le service RH`,
      subject: `Réouverture dossier ${hydrated.dossierNumber} — ${DISPUTE_CATEGORY_META[row.category]?.label ?? row.category}`,
      messageBody: cleanNote || 'Votre dossier de contestation a été rouvert par le service RH afin de poursuivre le suivi.',
      closed: false,
      messageId,
      supportReady: true,
    });
    return { ok: true, dispute: hydrated, emailed };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function forwardChatMessageToDispute(input: {
  chatMessageId: string;
  targetDisputeId?: string | null;
  category?: DisputeCategory;
  reopen?: boolean;
  note?: string | null;
  actor: string;
}): Promise<{ ok: boolean; reason?: string; dispute?: Dispute; reopened?: boolean; created?: boolean; emailed?: boolean }> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const supportReady = await hasSupportSchema(client);
    if (!supportReady) {
      await client.query('ROLLBACK');
      return { ok: false, reason: 'Migration Support requise (rh-contestations-support.sql).' };
    }
    const transferReady = await hasChatTransferSchema(client);

    const chatRes = await client.query(
      `SELECT m.id, m.room_id AS "roomId", m.sender_id AS "senderId", m.body, m.file_name AS "fileName", m.file_mime AS "fileMime", m.created_at AS "createdAt",
              r.kind AS "roomKind", r.private_key AS "privateKey",
              c.first_name AS "firstName", c.last_name AS "lastName", c.archived,
              l.account_id AS "accountId", l.account_email AS "accountEmail"
       FROM redaction_rh.chat_messages m
       JOIN redaction_rh.chat_rooms r ON r.id=m.room_id
       JOIN redaction_rh.collaborators c ON c.id=m.sender_id
       JOIN redaction_rh.account_links l ON l.collaborator_id=c.id
       WHERE m.id=$1`,
      [input.chatMessageId],
    );
    if (!chatRes.rowCount) {
      await client.query('ROLLBACK');
      return { ok: false, reason: 'Message Chat RH introuvable ou collaborateur non lié.' };
    }
    const chatRow = chatRes.rows[0] as {
      id: string;
      roomId: string;
      senderId: string;
      body: string;
      fileName: string | null;
      fileMime: string | null;
      createdAt: string;
      roomKind: string;
      privateKey: string | null;
      firstName: string;
      lastName: string;
      archived: boolean;
      accountId: number;
      accountEmail: string;
    };

    if (chatRow.roomKind !== 'private' || chatRow.archived) {
      await client.query('ROLLBACK');
      return { ok: false, reason: 'Seuls les messages privés d’un collaborateur actif peuvent être transférés.' };
    }
    if (!mayReviewWithdrawal(input.actor, chatRow.accountEmail, chatRow.accountEmail)) {
      await client.query('ROLLBACK');
      return { ok: false, reason: 'Vous ne pouvez pas transférer votre propre message vers un dossier.' };
    }

    const rawText = (chatRow.body || '').replace(/\r\n?/g, '\n').trim();
    const attachmentTag = chatRow.fileName ? `[Pièce jointe Chat RH : ${chatRow.fileName}]` : '';
    const combinedRaw = [rawText, attachmentTag].filter(Boolean).join('\n').trim();
    if (!combinedRaw) {
      await client.query('ROLLBACK');
      return { ok: false, reason: 'Ce message Chat RH est vide.' };
    }
    const { disputeMaxChars } = await loadRhMessageLimits();
    const forwardedBody =
      combinedRaw.length > disputeMaxChars
        ? `${combinedRaw.slice(0, Math.max(1, disputeMaxChars - 1))}…`
        : combinedRaw;
    const cleanNote = input.note?.trim() || null;

    await client.query('SELECT id FROM redaction_rh.collaborators WHERE id=$1 AND NOT archived FOR UPDATE', [chatRow.senderId]);

    let disputeRow: RawDisputeRow;
    let reopened = false;
    let created = false;

    if (input.targetDisputeId) {
      const existingRes = await client.query(
        `SELECT id, collaborator_id, status, category, dossier_number, version, resolved_at
         FROM redaction_rh.disputes
         WHERE id=$1 AND collaborator_id=$2
         FOR UPDATE`,
        [input.targetDisputeId, chatRow.senderId],
      );
      if (!existingRes.rowCount) {
        await client.query('ROLLBACK');
        return { ok: false, reason: 'Dossier cible introuvable pour ce collaborateur.' };
      }
      const existing = existingRes.rows[0] as {
        id: string;
        status: DisputeStatus;
        category: DisputeCategory;
        version: number;
      };
      const wasClosed = existing.status !== 'open';
      reopened = wasClosed && input.reopen === true;
      const updatedRes = reopened
        ? await client.query(
            `UPDATE redaction_rh.disputes
             SET status='open', resolved_at=NULL, closed_at=NULL, closed_by=NULL, updated_at=now(), last_message_by='collaborator', version=version+1
             WHERE id=$1
             RETURNING ${supportCols}`,
            [existing.id],
          )
        : await client.query(
            `UPDATE redaction_rh.disputes
             SET updated_at=now(), last_message_by='collaborator', version=version+1
             WHERE id=$1
             RETURNING ${supportCols}`,
            [existing.id],
          );
      disputeRow = updatedRes.rows[0] as RawDisputeRow;
    } else {
      const seqRes = await client.query(`SELECT nextval('redaction_rh.dispute_number_seq') AS seq`);
      const dossierNumber = formatDossierNumber(seqRes.rows[0].seq, new Date());
      const disputeId = randomUUID();
      const category = input.category ?? 'autre';
      const inserted = await client.query(
        `INSERT INTO redaction_rh.disputes (id,collaborator_id,requester_account_id,requester_email,idempotency_key,category,message,dossier_number,last_message_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'collaborator')
         RETURNING ${supportCols}`,
        [disputeId, chatRow.senderId, chatRow.accountId, chatRow.accountEmail, randomUUID(), category, forwardedBody, dossierNumber],
      );
      disputeRow = inserted.rows[0] as RawDisputeRow;
      created = true;
    }

    const messageId = randomUUID();
    if (transferReady) {
      await client.query(
        `INSERT INTO redaction_rh.dispute_messages
           (id, dispute_id, sender_role, sender_email, body, source_chat_message_id, source_chat_room_id, forwarded_by, forwarded_at, origin_created_at, forward_note)
         VALUES ($1,$2,'collaborator',$3,$4,$5,$6,$7,now(),$8,$9)`,
        [
          messageId,
          disputeRow.id,
          chatRow.accountEmail,
          forwardedBody,
          chatRow.id,
          chatRow.roomId,
          input.actor,
          chatRow.createdAt,
          cleanNote,
        ],
      );
    } else {
      const tracePrefix = `[Transféré du Chat RH par ${input.actor}]\n`;
      const legacyBody = `${tracePrefix}${forwardedBody}`.slice(0, disputeMaxChars);
      await client.query(
        `INSERT INTO redaction_rh.dispute_messages (id,dispute_id,sender_role,sender_email,body)
         VALUES ($1,$2,'collaborator',$3,$4)`,
        [messageId, disputeRow.id, chatRow.accountEmail, legacyBody],
      );
    }

    if (created) {
      await client.query(
        'INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,dispute_id) VALUES ($1,$2,$3,$4)',
        [input.actor, 'dispute_create', chatRow.senderId, disputeRow.id],
      );
    }
    if (reopened) {
      await client.query(
        'INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,dispute_id) VALUES ($1,$2,$3,$4)',
        [input.actor, 'dispute_reopen', chatRow.senderId, disputeRow.id],
      );
    }
    await client.query(
      'INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,dispute_id) VALUES ($1,$2,$3,$4)',
      [input.actor, 'dispute_forward_chat', chatRow.senderId, disputeRow.id],
    );

    if (created || reopened) {
      await tryWithSavepoint(client, 'rh_dispute_forward_notif_sp', async () => {
        if (!(await isNotificationsEnabled(client))) return;
        await client.query(
          `INSERT INTO redaction_rh.notifications (id,collaborator_id,account_id,account_email,event_type,source_id,source_version)
           SELECT $1,l.collaborator_id,l.account_id,l.account_email,'dispute',$3,$4
           FROM redaction_rh.account_links l
           WHERE l.collaborator_id=$2
           ON CONFLICT (collaborator_id,event_type,source_id,source_version) DO NOTHING`,
          [randomUUID(), chatRow.senderId, disputeRow.id, Number(disputeRow.version)],
        );
      });
    }

    await client.query('COMMIT');
    const [hydrated] = await hydrateDisputes([disputeRow], true);

    let emailed = false;
    if (created || reopened) {
      emailed = await notifyCollaboratorDisputeEmail({
        email: chatRow.accountEmail,
        disputeId: hydrated.id,
        dossierNumber: hydrated.dossierNumber,
        category: hydrated.category,
        title: reopened
          ? `Dossier ${hydrated.dossierNumber} rouvert avec votre message Chat RH`
          : `Votre message Chat RH a été enregistré dans le dossier ${hydrated.dossierNumber}`,
        subject: reopened
          ? `Réouverture dossier ${hydrated.dossierNumber} — ${DISPUTE_CATEGORY_META[hydrated.category]?.label ?? hydrated.category}`
          : `Dossier ${hydrated.dossierNumber} créé depuis Chat RH`,
        messageBody: cleanNote
          ? `${cleanNote}\n\nMessage transféré :\n${forwardedBody}`
          : `Votre message envoyé dans le Chat RH a été annexé au dossier ${hydrated.dossierNumber} pour suivi officiel :\n\n${forwardedBody}`,
        closed: hydrated.status !== 'open',
        messageId: null,
        supportReady: true,
      });
    }

    return { ok: true, dispute: hydrated, reopened, created, emailed };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function isNotificationsEnabled(client: PoolClient): Promise<boolean> {
  const fallback = process.env.REDACTION_RH_NOTIFICATIONS_ENABLED === 'true';
  try {
    const result = await client.query('SELECT enabled FROM redaction_rh.feature_settings WHERE feature_key=$1', ['notificationsEnabled']);
    return result.rowCount ? Boolean(result.rows[0].enabled) : fallback;
  } catch {
    return fallback;
  }
}
