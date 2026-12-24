import 'server-only';
import { withComptaTransaction } from './database';
import { ComptaError } from './errors';
import { writeComptaAudit } from './audit';
import { isUuid } from './validation';
import type { ComptaActor } from './types';

async function getPeriod(client: import('pg').PoolClient, entityId: string, id: string) {
  const result = await client.query(
    'SELECT id, status, year, month FROM redaction_compta.periods WHERE id=$1 AND entity_id=$2 FOR UPDATE',
    [id, entityId],
  );
  if (!result.rowCount) throw new ComptaError(404, 'Période introuvable.');
  return result.rows[0] as { id: string; status: string; year: number; month: number };
}

export async function closePeriod(entityId: string, id: string, actor: ComptaActor): Promise<{ ok: true }> {
  if (!isUuid(id)) throw new ComptaError(400, 'Période invalide.');
  await withComptaTransaction(async (client) => {
    const period = await getPeriod(client, entityId, id);
    if (period.status !== 'open') throw new ComptaError(422, 'La période n’est pas ouverte.');
    const drafts = await client.query(
      `SELECT COUNT(*)::int AS count
         FROM redaction_compta.journal_entries
        WHERE entity_id=$1 AND period_id=$2 AND status='draft'`,
      [entityId, id],
    );
    if (Number(drafts.rows[0].count) > 0) {
      throw new ComptaError(422, 'Impossible de clôturer : des brouillons existent dans cette période.');
    }
    await client.query(
      `UPDATE redaction_compta.periods
          SET status='closed', closed_at=now(), closed_by=$3, updated_at=now()
        WHERE id=$1 AND entity_id=$2`,
      [id, entityId, actor.email],
    );
    await writeComptaAudit(client, {
      entityId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'period_close',
      objectType: 'period',
      objectId: id,
      before: { status: 'open' },
      after: { status: 'closed', year: period.year, month: period.month },
    });
  });
  return { ok: true };
}

export async function reopenPeriod(entityId: string, id: string, actor: ComptaActor): Promise<{ ok: true }> {
  if (!isUuid(id)) throw new ComptaError(400, 'Période invalide.');
  await withComptaTransaction(async (client) => {
    const period = await getPeriod(client, entityId, id);
    if (period.status === 'open') throw new ComptaError(422, 'La période est déjà ouverte.');
    await client.query(
      `UPDATE redaction_compta.periods
          SET status='open', closed_at=NULL, closed_by=NULL, updated_at=now()
        WHERE id=$1 AND entity_id=$2`,
      [id, entityId],
    );
    await writeComptaAudit(client, {
      entityId,
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'period_reopen',
      objectType: 'period',
      objectId: id,
      before: { status: period.status },
      after: { status: 'open', year: period.year, month: period.month },
    });
  });
  return { ok: true };
}
