import 'server-only';
import { db } from './database';
import {
  WHATSAPP_AUTH_TEMPLATE_KEY,
  WHATSAPP_TEMPLATES,
  normalizeWhatsAppNumber,
  type WhatsAppTemplateContent,
} from './whatsapp';

export interface WhatsAppSettingsView {
  enabled: boolean;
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
  phoneNumberId: string;
  businessAccountId: string;
  graphVersion: string;
  token?: string;
  templateLanguage: string;
  amountInMessages: boolean;
}

interface StoredRow {
  enabled: boolean;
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
    const result = await db().query<StoredRow>('SELECT enabled,phone_number_id,business_account_id,graph_version,token,template_language,amount_in_messages,updated_at FROM redaction_rh.whatsapp_settings WHERE id=true');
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
  const phoneNumberId = String(settings.phoneNumberId ?? '').trim();
  const businessAccountId = String(settings.businessAccountId ?? '').trim();
  const graphVersion = String(settings.graphVersion ?? 'v23.0').trim() || 'v23.0';
  const templateLanguage = String(settings.templateLanguage ?? 'fr').trim() || 'fr';
  const token = typeof settings.token === 'string' ? settings.token.trim() : undefined;
  if (!/^\d{5,25}$/.test(phoneNumberId)) return null;
  if (businessAccountId && !/^\d{5,25}$/.test(businessAccountId)) return null;
  if (!GRAPH_VERSION_PATTERN.test(graphVersion)) return null;
  if (!/^[a-z]{2}(?:_[A-Z]{2})?$/.test(templateLanguage)) return null;
  if (token !== undefined && token.length > 1000) return null;
  return {
    enabled: settings.enabled === true,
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
      enabled: false, source: 'none', phoneNumberId: '', businessAccountId: '',
      graphVersion: 'v23.0', tokenSet: false, templateLanguage: 'fr', amountInMessages: false, updatedAt: null,
    };
  }
  return {
    enabled: resolved.enabled,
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
      `INSERT INTO redaction_rh.whatsapp_settings (id,enabled,phone_number_id,business_account_id,graph_version,token,template_language,amount_in_messages,updated_at,updated_by)
       VALUES (true,$1::boolean,$2::varchar,$3::varchar,$4::varchar,$5::text,$6::varchar,$7::boolean,now(),$8::varchar)
       ON CONFLICT (id) DO UPDATE SET enabled=EXCLUDED.enabled,phone_number_id=EXCLUDED.phone_number_id,
       business_account_id=EXCLUDED.business_account_id,graph_version=EXCLUDED.graph_version,token=EXCLUDED.token,
       template_language=EXCLUDED.template_language,amount_in_messages=EXCLUDED.amount_in_messages,updated_at=now(),updated_by=EXCLUDED.updated_by`,
      [input.enabled, input.phoneNumberId, input.businessAccountId, input.graphVersion, token, input.templateLanguage, input.amountInMessages, actor],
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

export interface WhatsAppAccountCheck {
  ok: boolean;
  displayPhone: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  error?: string;
}

export async function checkWhatsAppAccount(): Promise<WhatsAppAccountCheck> {
  const settings = await resolveWhatsAppSettings();
  if (!settings) return { ok: false, displayPhone: null, verifiedName: null, qualityRating: null, error: 'Aucun compte WhatsApp configuré.' };
  try {
    const response = await fetch(`${metaBaseUrl()}/${settings.graphVersion}/${settings.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`, {
      headers: { Authorization: `Bearer ${settings.token}` },
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await response.json().catch(() => ({}))) as { display_phone_number?: string; verified_name?: string; quality_rating?: string; error?: { message?: string } };
    if (!response.ok) return { ok: false, displayPhone: null, verifiedName: null, qualityRating: null, error: body.error?.message ? `Meta : ${body.error.message}` : `Meta a répondu ${response.status}.` };
    return {
      ok: true,
      displayPhone: body.display_phone_number ?? null,
      verifiedName: body.verified_name ?? null,
      qualityRating: body.quality_rating ?? null,
    };
  } catch (error) {
    return { ok: false, displayPhone: null, verifiedName: null, qualityRating: null, error: error instanceof Error ? error.name : 'réseau indisponible' };
  }
}

export interface WhatsAppTemplateStatus {
  name: string;
  language: string;
  status: string;
  category: string | null;
}

export async function listWhatsAppTemplates(): Promise<{ ok: boolean; templates: WhatsAppTemplateStatus[]; error?: string }> {
  const settings = await resolveWhatsAppSettings();
  if (!settings) return { ok: false, templates: [], error: 'Aucun compte WhatsApp configuré.' };
  if (!settings.businessAccountId) return { ok: false, templates: [], error: 'Renseignez le compte WhatsApp Business (WABA) pour lire les modèles.' };
  try {
    const response = await fetch(`${metaBaseUrl()}/${settings.graphVersion}/${settings.businessAccountId}/message_templates?fields=name,status,language,category&limit=200`, {
      headers: { Authorization: `Bearer ${settings.token}` },
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await response.json().catch(() => ({}))) as { data?: WhatsAppTemplateStatus[]; error?: { message?: string } };
    if (!response.ok) return { ok: false, templates: [], error: body.error?.message ? `Meta : ${body.error.message}` : `Meta a répondu ${response.status}.` };
    return { ok: true, templates: body.data ?? [] };
  } catch (error) {
    return { ok: false, templates: [], error: error instanceof Error ? error.name : 'réseau indisponible' };
  }
}

export interface WhatsAppTestResult {
  ok: boolean;
  error?: string;
  templateKey?: string;
}

export async function sendWhatsAppTest(to: string, templateKey: string): Promise<WhatsAppTestResult> {
  const settings = await resolveWhatsAppSettings();
  if (!settings) return { ok: false, error: 'Enregistrez d’abord le compte WhatsApp.' };
  const number = normalizeWhatsAppNumber(to);
  if (!number) return { ok: false, error: 'Numéro international invalide (exemple +243 81 234 5678).' };
  if (templateKey === WHATSAPP_AUTH_TEMPLATE_KEY) {
    const authRes = await sendWhatsAppLoginOtp(number, '123456');
    return authRes.ok
      ? { ok: true, templateKey: WHATSAPP_AUTH_TEMPLATE_KEY }
      : { ok: false, error: authRes.error || 'Envoi refusé par Meta.', templateKey: WHATSAPP_AUTH_TEMPLATE_KEY };
  }
  const entry = WHATSAPP_TEMPLATES.find((template) => template.key === templateKey);
  if (!entry) return { ok: false, error: 'Modèle inconnu.' };
  const content: WhatsAppTemplateContent = {
    key: entry.key,
    event: templateKey.replace(/^wab_rh_/, '').replace(/_montant$/, '') as WhatsAppTemplateContent['event'],
    language: entry.language,
    hasAmount: entry.hasAmount,
    parameters: entry.hasAmount ? ['Test', '0,00 USD'] : ['Test'],
    amountText: entry.hasAmount ? '0,00 USD' : null,
    url: '/mon-rh/notifications',
  };
  let result: WhatsAppSendResult;
  try {
    result = await sendViaMeta(settings, content, number);
  } catch (error) {
    return { ok: false, error: `Meta injoignable : ${error instanceof Error ? error.name : 'réseau indisponible'}.`, templateKey: entry.key };
  }
  if (!result.ok) {
    const error = result.status === 404
      ? `Le modèle « ${entry.key} » n'existe pas ou n'est pas approuvé chez Meta pour la langue « ${entry.language} ». Créez et faites approuver les modèles WhatsApp avant de tester.`
      : result.error ?? 'Envoi refusé par Meta.';
    return { ok: false, error, templateKey: entry.key };
  }
  return { ok: true, templateKey: entry.key };
}

export async function sendWhatsAppLoginOtp(to: string, code: string): Promise<WhatsAppSendResult & { missingTemplate?: boolean }> {
  const settings = await resolveWhatsAppSettings();
  if (!settings || !settings.enabled) return { ok: false, skipped: 'disabled', status: null, error: 'L’envoi WhatsApp n’est pas activé sur la plateforme.' };
  const number = normalizeWhatsAppNumber(to);
  if (!number) return { ok: false, skipped: 'invalid-number', status: null, error: 'Numéro WhatsApp invalide.' };

  const basePayload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: number,
    type: 'template',
    template: {
      name: WHATSAPP_AUTH_TEMPLATE_KEY,
      language: { code: settings.templateLanguage || 'fr' },
      components: [{ type: 'body', parameters: [{ type: 'text', text: code }] }],
    },
  };

  try {
    let response = await fetch(`${metaBaseUrl()}/${settings.graphVersion}/${settings.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${settings.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(basePayload),
      signal: AbortSignal.timeout(20_000),
    });
    if (response.ok) return { ok: true, status: response.status };

    let detail = await response.text().catch(() => '');
    // Certains modèles Meta de catégorie AUTHENTICATION exigent aussi le paramètre du bouton Copier le code (index 0).
    if (response.status === 400 && (detail.includes('132000') || detail.includes('button'))) {
      const withButtonPayload = {
        ...basePayload,
        template: {
          ...basePayload.template,
          components: [
            ...basePayload.template.components,
            { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
          ],
        },
      };
      response = await fetch(`${metaBaseUrl()}/${settings.graphVersion}/${settings.phoneNumberId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${settings.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(withButtonPayload),
        signal: AbortSignal.timeout(20_000),
      });
      if (response.ok) return { ok: true, status: response.status };
      detail = await response.text().catch(() => '');
    }

    const missingTemplate = response.status === 404 || detail.includes('132001');
    return {
      ok: false,
      rejected: response.status === 400 || response.status === 403 || response.status === 404,
      missingTemplate,
      status: response.status,
      error: missingTemplate
        ? `Le modèle « ${WHATSAPP_AUTH_TEMPLATE_KEY} » n’est pas encore approuvé chez Meta (${settings.templateLanguage || 'fr'}).`
        : `Meta ${response.status}: ${detail.slice(0, 300)}`,
    };
  } catch (error) {
    return { ok: false, status: null, error: error instanceof Error ? error.name : 'réseau indisponible' };
  }
}

export async function deliverWhatsApp(content: WhatsAppTemplateContent, to: string): Promise<WhatsAppSendResult> {
  const settings = await resolveWhatsAppSettings();
  if (!settings || !settings.enabled) return { ok: false, skipped: 'disabled', status: null };
  const number = normalizeWhatsAppNumber(to);
  if (!number) return { ok: false, skipped: 'invalid-number', status: null };
  try {
    return await sendViaMeta(settings, content, number);
  } catch (error) {
    return { ok: false, status: null, error: error instanceof Error ? error.name : 'erreur réseau' };
  }
}
