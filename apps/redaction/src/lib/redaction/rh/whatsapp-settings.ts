import 'server-only';
import { db } from './database';
import { normalizeWhatsAppNumber, type WhatsAppProvider, type WhatsAppTemplateContent } from './whatsapp';

export interface WhatsAppSettingsView {
  enabled: boolean;
  provider: WhatsAppProvider;
  source: 'database' | 'environment' | 'none';
  phoneNumberId: string;
  businessAccountId: string;
  graphVersion: string;
  tokenSet: boolean;
  templateLanguage: string;
  amountInMessages: boolean;
  updatedAt: string | null;
}

export interface ResolvedWhatsAppSettings {
  enabled: boolean;
  provider: WhatsAppProvider;
  source: 'database' | 'environment';
  phoneNumberId: string;
  businessAccountId: string;
  graphVersion: string;
  token: string;
  templateLanguage: string;
  amountInMessages: boolean;
}

export interface WhatsAppSettingsInput {
  enabled: boolean;
  provider: WhatsAppProvider;
  phoneNumberId: string;
  businessAccountId: string;
  graphVersion: string;
  token?: string;
  templateLanguage: string;
  amountInMessages: boolean;
}

interface StoredRow {
  enabled: boolean;
  provider: string;
  phone_number_id: string;
  business_account_id: string;
  graph_version: string;
  token: string;
  template_language: string;
  amount_in_messages: boolean;
  updated_at: Date | null;
}

const GRAPH_VERSION_PATTERN = /^v\d{1,2}\.\d{1,2}$/;

function missingTable(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '42P01';
}

async function readRow(): Promise<StoredRow | null> {
  try {
    const result = await db().query<StoredRow>('SELECT enabled,provider,phone_number_id,business_account_id,graph_version,token,template_language,amount_in_messages,updated_at FROM redaction_rh.whatsapp_settings WHERE id=true');
    return result.rows[0] ?? null;
  } catch (error) {
    if (missingTable(error)) return null;
    throw error;
  }
}

export function validateWhatsAppSettings(body: unknown): WhatsAppSettingsInput | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const value = body as Record<string, unknown>;
  const settings = (value.settings ?? value) as Record<string, unknown>;
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return null;
  const provider = settings.provider === 'twilio' ? 'twilio' : settings.provider === 'meta' ? 'meta' : null;
  if (!provider) return null;
  const phoneNumberId = String(settings.phoneNumberId ?? '').trim();
  const businessAccountId = String(settings.businessAccountId ?? '').trim();
  const graphVersion = String(settings.graphVersion ?? 'v23.0').trim() || 'v23.0';
  const templateLanguage = String(settings.templateLanguage ?? 'fr').trim() || 'fr';
  const token = typeof settings.token === 'string' ? settings.token.trim() : undefined;
  if (provider === 'meta') {
    if (!/^\d{5,25}$/.test(phoneNumberId)) return null;
    if (businessAccountId && !/^\d{5,25}$/.test(businessAccountId)) return null;
    if (!GRAPH_VERSION_PATTERN.test(graphVersion)) return null;
  } else {
    if (!/^AC[0-9a-fA-F]{32}$/.test(businessAccountId)) return null;
    if (!/^\d{5,25}$/.test(phoneNumberId)) return null;
  }
  if (!/^[a-z]{2}(?:_[A-Z]{2})?$/.test(templateLanguage)) return null;
  if (token !== undefined && token.length > 1000) return null;
  return {
    enabled: settings.enabled === true,
    provider,
    phoneNumberId,
    businessAccountId,
    graphVersion,
    templateLanguage,
    amountInMessages: settings.amountInMessages === true,
    ...(token ? { token } : {}),
  };
}

function fromEnvironment(): ResolvedWhatsAppSettings | null {
  const phoneNumberId = process.env.REDACTION_WHATSAPP_PHONE_NUMBER_ID?.trim() ?? '';
  const token = process.env.REDACTION_WHATSAPP_TOKEN?.trim() ?? '';
  if (!phoneNumberId || !token) return null;
  return {
    enabled: process.env.REDACTION_WHATSAPP_ENABLED === 'true',
    provider: process.env.REDACTION_WHATSAPP_PROVIDER === 'twilio' ? 'twilio' : 'meta',
    source: 'environment',
    phoneNumberId,
    businessAccountId: process.env.REDACTION_WHATSAPP_BUSINESS_ACCOUNT_ID?.trim() ?? '',
    graphVersion: process.env.REDACTION_WHATSAPP_GRAPH_VERSION?.trim() || 'v23.0',
    token,
    templateLanguage: process.env.REDACTION_WHATSAPP_TEMPLATE_LANGUAGE?.trim() || 'fr',
    amountInMessages: process.env.REDACTION_WHATSAPP_AMOUNTS === 'true',
  };
}

export async function resolveWhatsAppSettings(): Promise<ResolvedWhatsAppSettings | null> {
  const row = await readRow();
  if (row && row.token && row.phone_number_id) {
    return {
      enabled: row.enabled,
      provider: row.provider === 'twilio' ? 'twilio' : 'meta',
      source: 'database',
      phoneNumberId: row.phone_number_id,
      businessAccountId: row.business_account_id,
      graphVersion: row.graph_version,
      token: row.token,
      templateLanguage: row.template_language,
      amountInMessages: row.amount_in_messages,
    };
  }
  return fromEnvironment();
}

export async function getWhatsAppSettingsView(): Promise<WhatsAppSettingsView> {
  const resolved = await resolveWhatsAppSettings();
  const row = await readRow().catch(() => null);
  if (!resolved) {
    return {
      enabled: false, provider: 'meta', source: 'none', phoneNumberId: '', businessAccountId: '',
      graphVersion: 'v23.0', tokenSet: false, templateLanguage: 'fr', amountInMessages: false, updatedAt: null,
    };
  }
  return {
    enabled: resolved.enabled,
    provider: resolved.provider,
    source: resolved.source,
    phoneNumberId: resolved.phoneNumberId,
    businessAccountId: resolved.businessAccountId,
    graphVersion: resolved.graphVersion,
    tokenSet: !!resolved.token,
    templateLanguage: resolved.templateLanguage,
    amountInMessages: resolved.amountInMessages,
    updatedAt: row?.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}

export async function saveWhatsAppSettings(input: WhatsAppSettingsInput, actor: string): Promise<WhatsAppSettingsView> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query<{ token: string }>('SELECT token FROM redaction_rh.whatsapp_settings WHERE id=true FOR UPDATE');
    const token = input.token || existing.rows[0]?.token || '';
    await client.query(
      `INSERT INTO redaction_rh.whatsapp_settings (id,enabled,provider,phone_number_id,business_account_id,graph_version,token,template_language,amount_in_messages,updated_at,updated_by)
       VALUES (true,$1::boolean,$2::varchar,$3::varchar,$4::varchar,$5::varchar,$6::text,$7::varchar,$8::boolean,now(),$9::varchar)
       ON CONFLICT (id) DO UPDATE SET enabled=EXCLUDED.enabled,provider=EXCLUDED.provider,phone_number_id=EXCLUDED.phone_number_id,
       business_account_id=EXCLUDED.business_account_id,graph_version=EXCLUDED.graph_version,token=EXCLUDED.token,
       template_language=EXCLUDED.template_language,amount_in_messages=EXCLUDED.amount_in_messages,updated_at=now(),updated_by=EXCLUDED.updated_by`,
      [input.enabled, input.provider, input.phoneNumberId, input.businessAccountId, input.graphVersion, token, input.templateLanguage, input.amountInMessages, actor],
    );
    await client.query(
      `INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id)
       SELECT $1::varchar,$2::varchar,l.collaborator_id FROM redaction_rh.account_links l WHERE lower(l.account_email)=lower($3::varchar) LIMIT 1`,
      [actor, 'whatsapp_settings_update', actor],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return getWhatsAppSettingsView();
}

export interface WhatsAppSendResult {
  ok: boolean;
  skipped?: 'disabled' | 'invalid-number';
  rejected?: boolean;
  status: number | null;
  error?: string;
}

export function whatsAppMessagePayload(settings: ResolvedWhatsAppSettings, content: WhatsAppTemplateContent, to: string) {
  const components = content.parameters.length
    ? [{ type: 'body', parameters: content.parameters.map((text) => ({ type: 'text', text })) }]
    : undefined;
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'template',
    template: {
      name: content.key,
      language: { code: settings.templateLanguage || content.language },
      ...(components ? { components } : {}),
    },
  };
}

function metaBaseUrl(): string {
  return (process.env.REDACTION_WHATSAPP_GRAPH_BASE?.trim() || 'https://graph.facebook.com').replace(/\/$/, '');
}

async function sendViaMeta(settings: ResolvedWhatsAppSettings, content: WhatsAppTemplateContent, to: string): Promise<WhatsAppSendResult> {
  const response = await fetch(`${metaBaseUrl()}/${settings.graphVersion}/${settings.phoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${settings.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(whatsAppMessagePayload(settings, content, to)),
    signal: AbortSignal.timeout(20_000),
  });
  if (response.ok) return { ok: true, status: response.status };
  const detail = await response.text().catch(() => '');
  return { ok: false, rejected: response.status === 400 || response.status === 403 || response.status === 404, status: response.status, error: `Meta ${response.status}: ${detail.slice(0, 300)}` };
}

async function sendViaTwilio(settings: ResolvedWhatsAppSettings, content: WhatsAppTemplateContent, to: string): Promise<WhatsAppSendResult> {
  const body = new URLSearchParams({
    From: `whatsapp:+${settings.phoneNumberId}`,
    To: `whatsapp:+${to}`,
    Body: content.amountText
      ? `Wab-infos RH — ${content.event === 'retrait_reussi' ? 'retrait payé' : content.event === 'retrait_echoue' ? 'retrait non abouti' : content.event === 'retrait_annule' ? 'retrait annulé' : 'paiement enregistré'} : ${content.amountText}. Détail dans votre espace RH.`
      : `Wab-infos RH — ${content.key === 'wab_rh_nouveau_message' ? 'nouveau message reçu' : content.key === 'wab_rh_rapport_disponible' ? 'rapport d’activité disponible' : 'notification disponible'}. Détail dans votre espace RH.`,
  });
  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${settings.businessAccountId}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${settings.businessAccountId}:${settings.token}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
    signal: AbortSignal.timeout(20_000),
  });
  if (response.ok) return { ok: true, status: response.status };
  const detail = await response.text().catch(() => '');
  return { ok: false, rejected: response.status === 400 || response.status === 401 || response.status === 404, status: response.status, error: `Twilio ${response.status}: ${detail.slice(0, 300)}` };
}

export async function deliverWhatsApp(content: WhatsAppTemplateContent, to: string): Promise<WhatsAppSendResult> {
  const settings = await resolveWhatsAppSettings();
  if (!settings || !settings.enabled) return { ok: false, skipped: 'disabled', status: null };
  const number = normalizeWhatsAppNumber(to);
  if (!number) return { ok: false, skipped: 'invalid-number', status: null };
  try {
    return settings.provider === 'twilio'
      ? await sendViaTwilio(settings, content, number)
      : await sendViaMeta(settings, content, number);
  } catch (error) {
    return { ok: false, status: null, error: error instanceof Error ? error.name : 'erreur réseau' };
  }
}
