import 'server-only';
import { db } from './database';
import {
  WHATSAPP_CONSENT_VERSION, isWhatsAppEvent, maskWhatsAppNumber, normalizeWhatsAppNumber, whatsAppCategory,
  whatsAppEnabledForRow, whatsAppTemplateFor, type WhatsAppEvent, type WhatsAppTemplateContent,
} from './whatsapp';
import { deliverWhatsApp, resolveWhatsAppSettings } from './whatsapp-settings';

const MAX_ATTEMPTS = 4;

function missingTable(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '42P01';
}

export interface WhatsAppConsentRow {
  consented: boolean | null;
  version: number | null;
  consentedAt: Date | null;
  number: string | null;
  amountAllowed: boolean | null;
}

export async function readWhatsAppConsent(collaboratorId: string): Promise<WhatsAppConsentRow> {
  try {
    const result = await db().query<WhatsAppConsentRow>(
      `SELECT w.consented, w.version, w.consented_at AS "consentedAt", p.phone AS number, w.amount_allowed AS "amountAllowed"
       FROM redaction_rh.employee_profiles p
       LEFT JOIN redaction_rh.whatsapp_consents w ON w.collaborator_id=p.collaborator_id
       WHERE p.collaborator_id=$1`,
      [collaboratorId],
    );
    return result.rows[0] ?? { consented: null, version: null, consentedAt: null, number: null, amountAllowed: null };
  } catch (error) {
    if (missingTable(error)) return { consented: null, version: null, consentedAt: null, number: null, amountAllowed: null };
    throw error;
  }
}

export async function saveWhatsAppConsent(collaboratorId: string, consented: boolean, number: string, actor: string): Promise<void> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO redaction_rh.whatsapp_consents (collaborator_id,version,consented,consented_at,number_snapshot,updated_by)
       VALUES ($1::uuid,$2::smallint,$3::boolean,(CASE WHEN $3::boolean THEN now() ELSE NULL END),$4::varchar,$5::varchar)
       ON CONFLICT (collaborator_id) DO UPDATE SET version=EXCLUDED.version,consented=EXCLUDED.consented,
       consented_at=CASE WHEN EXCLUDED.consented THEN now() ELSE NULL END,
       number_snapshot=EXCLUDED.number_snapshot,updated_by=EXCLUDED.updated_by,updated_at=now()`,
      [collaboratorId, WHATSAPP_CONSENT_VERSION, consented, number, actor],
    );
    await client.query('INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id) VALUES ($1,$2,$3)', [actor, consented ? 'whatsapp_consent_given' : 'whatsapp_consent_withdrawn', collaboratorId]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function saveWhatsAppAmountChoice(collaboratorId: string, allowed: boolean, actor: string): Promise<void> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const profileRes = await client.query<{ phone: string | null }>(
      'SELECT phone FROM redaction_rh.employee_profiles WHERE collaborator_id=$1',
      [collaboratorId],
    );
    const normalized = normalizeWhatsAppNumber(profileRes.rows[0]?.phone);
    const defaultConsented = Boolean(normalized);
    await client.query(
      `INSERT INTO redaction_rh.whatsapp_consents (collaborator_id,version,consented,consented_at,number_snapshot,amount_allowed,updated_by)
       VALUES ($1,$2,$3,(CASE WHEN $3 THEN now() ELSE NULL END),$4,$5,$6)
       ON CONFLICT (collaborator_id) DO UPDATE SET amount_allowed=EXCLUDED.amount_allowed,updated_by=EXCLUDED.updated_by,updated_at=now()`,
      [collaboratorId, WHATSAPP_CONSENT_VERSION, defaultConsented, normalized ?? '', allowed, actor],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export interface WhatsAppGate {
  allowed: boolean;
  phone: string | null;
  includeAmount: boolean;
  firstName: string;
}

export async function whatsAppGate(collaboratorId: string, event: WhatsAppEvent): Promise<WhatsAppGate> {
  const closed: WhatsAppGate = { allowed: false, phone: null, includeAmount: false, firstName: '' };
  try {
    const result = await db().query(
      `SELECT p.phone, w.consented, w.consented_at, w.version, w.amount_allowed,
              c.first_name,
              COALESCE((SELECT enabled FROM redaction_rh.notification_preferences np
                        WHERE np.account_email=lower(l.account_email) AND np.category=$2), true) AS pref,
              COALESCE((SELECT enabled FROM redaction_rh.whatsapp_event_settings s
                        WHERE s.collaborator_id=$1 AND s.event_type=$3), true) AS event_pref
       FROM redaction_rh.collaborators c
       JOIN redaction_rh.employee_profiles p ON p.collaborator_id=c.id
       LEFT JOIN redaction_rh.account_links l ON l.collaborator_id=c.id
       LEFT JOIN redaction_rh.whatsapp_consents w ON w.collaborator_id=c.id
       WHERE c.id=$1 AND NOT c.archived LIMIT 1`,
      [collaboratorId, whatsAppCategory(event), event],
    );
    const row = result.rows[0];
    if (!row || !whatsAppEnabledForRow({
      consented: row.consented ?? null,
      version: row.version ?? null,
      consentedAt: row.consented_at ?? null,
      number: row.phone ?? null,
    })) return closed;
    const normalized = normalizeWhatsAppNumber(row.phone);
    if (!normalized) return closed;
    if (row.pref === false || row.event_pref === false) return closed;
    return {
      allowed: true,
      phone: normalized,
      includeAmount: row.amount_allowed === true && row.pref !== false,
      firstName: String(row.first_name ?? '').trim(),
    };
  } catch {
    return closed;
  }
}

export interface WhatsAppSource {
  id: string;
  kind: 'remuneration' | 'withdrawal' | 'historical' | 'document' | 'prestation' | 'chat';
  version: number;
  amount: string | null;
  currency: string | null;
  currencyFirst: boolean;
}

export async function sourceAmount(source: WhatsAppSource): Promise<{ amount: string | null; currency: string | null }> {
  if (source.amount && source.currency) return { amount: source.amount, currency: source.currency };
  try {
    if (source.kind === 'remuneration') {
      const result = await db().query(`SELECT r.currency, (r.amount_minor / 100.0)::numeric(12,2)::text AS amount FROM redaction_rh.remunerations r WHERE r.id=$1`, [source.id]);
      return { amount: result.rows[0]?.amount ?? null, currency: result.rows[0]?.currency ?? null };
    }
    if (source.kind === 'withdrawal') {
      const result = await db().query(`SELECT w.currency, (w.amount_minor / 100.0)::numeric(12,2)::text AS amount FROM redaction_rh.withdrawals w WHERE w.id=$1`, [source.id]);
      return { amount: result.rows[0]?.amount ?? null, currency: result.rows[0]?.currency ?? null };
    }
  } catch {
    return { amount: null, currency: null };
  }
  return { amount: null, currency: null };
}

export interface EnqueueInput {
  collaboratorId: string;
  event: WhatsAppEvent;
  source: WhatsAppSource;
}

export async function enqueueWhatsApp(input: EnqueueInput): Promise<void> {
  const settings = await resolveWhatsAppSettings();
  if (!settings?.enabled) return;
  const gate = await whatsAppGate(input.collaboratorId, input.event);
  if (!gate.allowed) return;
  const amount = gate.includeAmount && settings.amountInMessages ? await sourceAmount(input.source) : { amount: null, currency: null };
  try {
    const result = await db().query(
      `INSERT INTO redaction_rh.whatsapp_outbox (id,collaborator_id,event_type,source_id,source_kind,source_version,include_amount)
       VALUES (gen_random_uuid(),$1,$2,$3,$4,$5,$6) ON CONFLICT (event_type,source_id) DO NOTHING RETURNING id`,
      [input.collaboratorId, input.event, input.source.id, input.source.kind, Math.max(1, input.source.version), !!amount.amount],
    );
    const id = result.rows[0]?.id;
    if (!id) return;
    await deliverQueued(id, input.collaboratorId, input.event, gate, amount, input.source);
  } catch (error) {
    if (!missingTable(error)) console.warn('[rh] whatsapp enqueue', error instanceof Error ? error.message : 'erreur');
  }
}

async function deliverQueued(
  id: string,
  collaboratorId: string,
  event: WhatsAppEvent,
  gate: WhatsAppGate,
  amount: { amount: string | null; currency: string | null },
  source: WhatsAppSource,
): Promise<void> {
  let content: WhatsAppTemplateContent;
  try {
    content = whatsAppTemplateFor({
      event, firstName: gate.firstName, amount: amount.amount, currency: amount.currency,
      includeAmount: !!amount.amount, currencyFirst: source.currencyFirst,
    });
  } catch {
    await db().query(`UPDATE redaction_rh.whatsapp_outbox SET status='skipped',last_error='paramètres invalides',updated_at=now() WHERE id=$1`, [id]);
    return;
  }
  if (!gate.phone || !content) return;
  const result = await deliverWhatsApp(content, gate.phone);
  if (result.ok) {
    await db().query(`UPDATE redaction_rh.whatsapp_outbox SET status='sent',sent_at=now(),updated_at=now(),template_key=$2,masked_number=$3 WHERE id=$1`,
      [id, content.key, maskWhatsAppNumber(gate.phone.replace(/\D/g, ''))]);
    return;
  }
  const terminal = !result.ok && (result.rejected || !!result.skipped);
  await db().query(
    `UPDATE redaction_rh.whatsapp_outbox SET attempt=attempt+1,status=$2,last_error=$3,updated_at=now(),
     next_attempt_at=now() + (interval '1 minute' * power(2,attempt+1)) WHERE id=$1`,
    [id, terminal ? 'failed' : 'pending', (result.error ?? result.skipped ?? 'envoi refusé').slice(0, 500)],
  );
}

interface QueueRow {
  id: string;
  collaborator_id: string;
  event_type: string;
  source_id: string;
  source_kind: string;
  source_version: number;
  include_amount: boolean;
  attempt: number;
}

export interface DeliveryOutcome { sent: number; failed: number; skipped: number; pending: number }

export async function processWhatsAppOutbox(limit = 100): Promise<DeliveryOutcome> {
  const outcome: DeliveryOutcome = { sent: 0, failed: 0, skipped: 0, pending: 0 };
  let rows: QueueRow[];
  try {
    const result = await db().query<QueueRow>(
      `SELECT q.id,q.collaborator_id,q.event_type,q.source_id,q.source_kind,q.source_version,q.include_amount,q.attempt
       FROM redaction_rh.whatsapp_outbox q
       WHERE q.status='pending' AND q.next_attempt_at<=now() AND q.attempt<$2
       ORDER BY q.created_at LIMIT $1`,
      [limit, MAX_ATTEMPTS],
    );
    rows = result.rows;
  } catch (error) {
    if (missingTable(error)) return outcome;
    throw error;
  }

  for (const row of rows) {
    if (!isWhatsAppEvent(row.event_type)) {
      await db().query(`UPDATE redaction_rh.whatsapp_outbox SET status='skipped',last_error='événement inconnu',updated_at=now() WHERE id=$1`, [row.id]);
      outcome.skipped += 1;
      continue;
    }
    const gate = await whatsAppGate(row.collaborator_id, row.event_type);
    if (!gate.allowed) {
      await db().query(`UPDATE redaction_rh.whatsapp_outbox SET status='skipped',last_error='accord retiré ou préférence coupée',updated_at=now() WHERE id=$1`, [row.id]);
      outcome.skipped += 1;
      continue;
    }
    const source: WhatsAppSource = {
      id: row.source_id, kind: (row.source_kind || 'chat') as WhatsAppSource['kind'],
      version: row.source_version, amount: null, currency: null, currencyFirst: true,
    };
    const amount = row.include_amount ? await sourceAmount(source) : { amount: null, currency: null };
    let content: WhatsAppTemplateContent;
    try {
      content = whatsAppTemplateFor({
        event: row.event_type, firstName: gate.firstName, amount: amount.amount, currency: amount.currency,
        includeAmount: !!amount.amount, currencyFirst: true,
      });
    } catch {
      await db().query(`UPDATE redaction_rh.whatsapp_outbox SET status='skipped',last_error='paramètres invalides',updated_at=now() WHERE id=$1`, [row.id]);
      outcome.skipped += 1;
      continue;
    }
    if (!gate.phone) { outcome.skipped += 1; continue; }
    const result = await deliverWhatsApp(content, gate.phone);
    if (result.ok) {
      await db().query(`UPDATE redaction_rh.whatsapp_outbox SET status='sent',sent_at=now(),updated_at=now(),template_key=$2,masked_number=$3 WHERE id=$1`,
        [row.id, content.key, maskWhatsAppNumber(gate.phone.replace(/\D/g, ''))]);
      outcome.sent += 1;
    } else if (result.rejected || result.skipped) {
      await db().query(`UPDATE redaction_rh.whatsapp_outbox SET status='failed',attempt=attempt+1,last_error=$2,updated_at=now() WHERE id=$1`,
        [row.id, (result.error ?? result.skipped ?? 'envoi refusé').slice(0, 500)]);
      outcome.failed += 1;
    } else {
      await db().query(
        `UPDATE redaction_rh.whatsapp_outbox SET attempt=attempt+1,last_error=$2,updated_at=now(),
         next_attempt_at=now() + (interval '1 minute' * power(2,attempt+1)) WHERE id=$1`,
        [row.id, (result.error ?? 'envoi impossible').slice(0, 500)],
      );
      outcome.pending += 1;
    }
  }
  return outcome;
}
