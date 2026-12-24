import 'server-only';
import type { PoolClient } from 'pg';

export interface ComptaAuditInput {
  entityId: string;
  actorId?: number | null;
  actorEmail: string;
  action: string;
  objectType: string;
  objectId?: string | null;
  before?: unknown;
  after?: unknown;
  requestId?: string | null;
  ipHash?: string | null;
}

/** Journal d'audit en ajout seul : aucune mise à jour ni suppression applicative. */
export async function writeComptaAudit(client: PoolClient, input: ComptaAuditInput): Promise<void> {
  await client.query(
    `INSERT INTO redaction_compta.audit_log
       (entity_id, actor_id, actor_email, action, object_type, object_id, before, after, request_id, ip_hash)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10)`,
    [
      input.entityId,
      input.actorId ?? null,
      input.actorEmail,
      input.action,
      input.objectType,
      input.objectId ?? null,
      input.before === undefined ? null : JSON.stringify(input.before),
      input.after === undefined ? null : JSON.stringify(input.after),
      input.requestId ?? null,
      input.ipHash ?? null,
    ],
  );
}
