import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getMyCollaborator, db } from '@/lib/redaction/rh/database';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import {
  normalizeWhatsAppNumber, WHATSAPP_EVENTS, WHATSAPP_EVENT_INFO, whatsAppEnabledForRow,
  whatsAppOptInFromRow, type WhatsAppEvent,
} from '@/lib/redaction/rh/whatsapp';
import { readWhatsAppConsent, saveWhatsAppAmountChoice, saveWhatsAppConsent } from '@/lib/redaction/rh/whatsapp-outbox';
import { resolveWhatsAppSettings } from '@/lib/redaction/rh/whatsapp-settings';

export const dynamic = 'force-dynamic';

async function eventSettings(collaboratorId: string): Promise<Record<WhatsAppEvent, boolean>> {
  const values = Object.fromEntries(WHATSAPP_EVENTS.map((event) => [event, true])) as Record<WhatsAppEvent, boolean>;
  try {
    const result = await db().query('SELECT event_type AS event, enabled FROM redaction_rh.whatsapp_event_settings WHERE collaborator_id=$1', [collaboratorId]);
    for (const row of result.rows as { event: WhatsAppEvent; enabled: boolean }[]) values[row.event] = row.enabled;
  } catch { return values; }
  return values;
}

export async function GET() {
  try {
    const principal = await requireRhPrincipal();
    const person = await getMyCollaborator(principal);
    if (!person) return json({ error: 'Dossier RH indisponible.' }, 403);
    const [optIn, settings, events, profile] = await Promise.all([
      readWhatsAppConsent(person.id),
      resolveWhatsAppSettings().catch(() => null),
      eventSettings(person.id),
      db().query('SELECT phone FROM redaction_rh.employee_profiles WHERE collaborator_id=$1', [person.id]).then((result) => String(result.rows[0]?.phone ?? '')).catch(() => ''),
    ]);
    const consent = whatsAppOptInFromRow(optIn);
    const normalizedProfile = normalizeWhatsAppNumber(profile);
    const enabled = whatsAppEnabledForRow(optIn);
    const activeByDefault = optIn.consented === null && !!normalizedProfile;
    const optedOut = optIn.consented === false;
    return json({
      consent,
      enabled,
      activeByDefault,
      optedOut,
      amountAllowed: optIn.amountAllowed === true,
      phone: profile,
      available: !!settings?.enabled,
      events: WHATSAPP_EVENT_INFO.map((info) => ({ ...info, enabled: events[info.key] })),
    });
  } catch (error) { return handleError(error); }
}

export async function PUT(request: Request) {
  try {
    const principal = await requireRhPrincipal();
    const person = await getMyCollaborator(principal);
    if (!person) return json({ error: 'Dossier RH indisponible.' }, 403);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let body: unknown;
    try { body = await readBody(request); } catch { return json({ error: 'Requête invalide.' }, 400); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Requête invalide.' }, 400);
    const value = body as Record<string, unknown>;

    if (value.action === 'consent') {
      const consented = value.consented === true;
      let number = '';
      if (consented) {
        const raw = typeof value.phone === 'string' ? value.phone : '';
        const normalized = normalizeWhatsAppNumber(raw);
        if (!normalized) return json({ error: 'Saisissez un numéro international valide, avec l’indicatif du pays.' }, 400);
        number = normalized;
        const client = await db().connect();
        try {
          await client.query('BEGIN');
          const linked = await client.query('SELECT 1 FROM redaction_rh.account_links WHERE collaborator_id=$1 AND account_id=$2 AND account_email=$3 FOR UPDATE', [person.id, principal.id, principal.email]);
          if (!linked.rowCount) { await client.query('ROLLBACK'); return json({ error: 'Dossier RH indisponible.' }, 403); }
          await client.query(`INSERT INTO redaction_rh.employee_profiles (collaborator_id,phone) VALUES ($1,$2)
            ON CONFLICT (collaborator_id) DO UPDATE SET phone=EXCLUDED.phone,updated_at=now()`, [person.id, `+${normalized}`]);
          await client.query('COMMIT');
        } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
      }
      await saveWhatsAppConsent(person.id, consented, number, principal.email);
      return json({ ok: true });
    }

    if (value.action === 'amounts') {
      if (typeof value.allowed !== 'boolean') return json({ error: 'Réglages invalides.' }, 400);
      await saveWhatsAppAmountChoice(person.id, value.allowed, principal.email);
      return json({ ok: true });
    }

    if (value.action === 'events') {
      const raw = value.events;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return json({ error: 'Réglages invalides.' }, 400);
      const entries = Object.entries(raw as Record<string, unknown>);
      if (!entries.length || entries.some(([key, enabled]) => !WHATSAPP_EVENTS.includes(key as WhatsAppEvent) || typeof enabled !== 'boolean')) return json({ error: 'Réglages invalides.' }, 400);
      for (const [event, enabled] of entries) {
        await db().query(`INSERT INTO redaction_rh.whatsapp_event_settings (collaborator_id,event_type,enabled) VALUES ($1,$2,$3)
          ON CONFLICT (collaborator_id,event_type) DO UPDATE SET enabled=EXCLUDED.enabled,updated_at=now()`, [person.id, event, enabled]);
      }
      return json({ ok: true });
    }

    return json({ error: 'Action invalide.' }, 400);
  } catch (error) { return handleError(error); }
}
