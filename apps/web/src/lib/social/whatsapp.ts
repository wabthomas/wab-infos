import { socialConfig } from '@/lib/social/config';

export interface WhatsAppPostResult {
  ok: boolean;
  messageId?: string;
  mode?: 'image' | 'text';
  error?: string;
}

export interface WhatsAppChannelSummary {
  id: string;
  name?: string;
  inviteCode?: string;
}

export interface WhatsAppCredentialsCheck {
  ok: boolean;
  configured: boolean;
  channelJid?: string;
  channelName?: string;
  availableChannels?: WhatsAppChannelSummary[];
  error?: string;
}

interface WhapiErrorBody {
  error?: { message?: string };
  message?: string;
}

interface WhapiSendResponse {
  id?: string;
  error?: { message?: string };
  message?: { id?: string } | string;
}

interface WhapiNewsletterRaw {
  id?: string;
  name?: string;
  invite_code?: string;
  inviteCode?: string;
}

function extractMessageId(data: WhapiSendResponse): string | undefined {
  if (typeof data.message === 'object' && data.message !== null && typeof data.message.id === 'string') {
    return data.message.id;
  }
  return typeof data.id === 'string' ? data.id : undefined;
}

function parseSendError(data: WhapiSendResponse, status: number): string {
  const nestedError = data.error?.message;
  const topMessage = typeof data.message === 'string' ? data.message : undefined;
  return nestedError || topMessage || `whapi_http_${status}`;
}

export function normalizeChannelJid(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!trimmed.includes('@') && /^\d{8,25}$/.test(trimmed)) {
    return `${trimmed}@newsletter`;
  }
  return trimmed;
}

function whapiHeaders(token: string): Record<string, string> {
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

function parseWhapiError(data: WhapiErrorBody, status: number): string {
  return data?.error?.message || data?.message || `whapi_http_${status}`;
}

function extractChannels(payload: unknown): WhatsAppChannelSummary[] {
  const rawList: WhapiNewsletterRaw[] = Array.isArray(payload)
    ? (payload as WhapiNewsletterRaw[])
    : Array.isArray((payload as { newsletters?: unknown })?.newsletters)
      ? ((payload as { newsletters: WhapiNewsletterRaw[] }).newsletters ?? [])
      : [];

  return rawList
    .filter((item): item is WhapiNewsletterRaw & { id: string } => typeof item?.id === 'string' && Boolean(item.id))
    .map((item) => ({
      id: item.id,
      ...(typeof item.name === 'string' && item.name.trim() ? { name: item.name.trim() } : {}),
      ...(typeof (item.invite_code ?? item.inviteCode) === 'string' &&
      (item.invite_code ?? item.inviteCode)?.trim()
        ? { inviteCode: (item.invite_code ?? item.inviteCode)!.trim() }
        : {}),
    }));
}

/** Liste les Chaînes WhatsApp (*@newsletter) accessibles par la session Whapi.Cloud. */
export async function listWhatsAppChannels(): Promise<{
  ok: boolean;
  channels: WhatsAppChannelSummary[];
  error?: string;
}> {
  const { apiUrl, apiToken } = socialConfig.whatsapp;
  if (!apiToken) {
    return { ok: false, channels: [], error: 'whatsapp_not_configured' };
  }

  try {
    const res = await fetch(`${apiUrl}/newsletters?count=100`, {
      method: 'GET',
      headers: whapiHeaders(apiToken),
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });

    const data = (await res.json().catch(() => ({}))) as WhapiErrorBody & {
      newsletters?: WhapiNewsletterRaw[];
    };

    if (!res.ok) {
      return { ok: false, channels: [], error: parseWhapiError(data, res.status) };
    }

    return { ok: true, channels: extractChannels(data) };
  } catch (err) {
    return {
      ok: false,
      channels: [],
      error: err instanceof Error ? err.message : 'whapi_request_failed',
    };
  }
}

/** Vérifie la session Whapi.Cloud et l’accès à WHATSAPP_CHANNEL_JID (sans publier). */
export async function verifyWhatsAppCredentials(): Promise<WhatsAppCredentialsCheck> {
  const { apiUrl, apiToken, channelJid } = socialConfig.whatsapp;
  const normalizedJid = normalizeChannelJid(channelJid);

  if (!apiToken) {
    return { ok: false, configured: false, error: 'whatsapp_not_configured' };
  }

  const listResult = await listWhatsAppChannels();
  if (!listResult.ok) {
    return {
      ok: false,
      configured: Boolean(normalizedJid),
      ...(normalizedJid ? { channelJid: normalizedJid } : {}),
      error: listResult.error,
    };
  }

  if (!normalizedJid) {
    return {
      ok: false,
      configured: false,
      error: 'whatsapp_channel_jid_missing',
      availableChannels: listResult.channels.slice(0, 10),
    };
  }

  const matched = listResult.channels.find((channel) => channel.id === normalizedJid);
  if (matched) {
    return {
      ok: true,
      configured: true,
      channelJid: normalizedJid,
      channelName: matched.name,
    };
  }

  try {
    const res = await fetch(`${apiUrl}/newsletters/${encodeURIComponent(normalizedJid)}`, {
      method: 'GET',
      headers: whapiHeaders(apiToken),
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });

    const data = (await res.json().catch(() => ({}))) as WhapiErrorBody & WhapiNewsletterRaw;
    if (res.ok) {
      return {
        ok: true,
        configured: true,
        channelJid: normalizedJid,
        ...(typeof data.name === 'string' && data.name.trim() ? { channelName: data.name.trim() } : {}),
      };
    }

    return {
      ok: false,
      configured: true,
      channelJid: normalizedJid,
      availableChannels: listResult.channels.slice(0, 10),
      error: parseWhapiError(data, res.status),
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      channelJid: normalizedJid,
      availableChannels: listResult.channels.slice(0, 10),
      error: err instanceof Error ? err.message : 'whapi_request_failed',
    };
  }
}

/** Publie une actualité (image + légende, avec repli texte) sur la Chaîne WhatsApp. */
export async function postToWhatsAppChannel(options: {
  caption: string;
  imageUrl?: string;
  textFallback?: string;
}): Promise<WhatsAppPostResult> {
  const { apiUrl, apiToken, channelJid } = socialConfig.whatsapp;
  const to = normalizeChannelJid(channelJid);

  if (!apiToken || !to) {
    return { ok: false, error: 'whatsapp_not_configured' };
  }

  const imageUrl = options.imageUrl?.trim();
  const hasHttpsImage = Boolean(imageUrl && imageUrl.startsWith('https://'));

  if (hasHttpsImage && imageUrl) {
    try {
      const res = await fetch(`${apiUrl}/messages/image`, {
        method: 'POST',
        headers: whapiHeaders(apiToken),
        body: JSON.stringify({
          to,
          media: imageUrl,
          caption: options.caption.trim(),
        }),
        signal: AbortSignal.timeout(20_000),
      });

      const data = (await res.json().catch(() => ({}))) as WhapiSendResponse;

      if (res.ok) {
        return {
          ok: true,
          messageId: extractMessageId(data),
          mode: 'image',
        };
      }

      console.warn('[social/whatsapp] image post failed, falling back to text:', parseSendError(data, res.status));
    } catch (err) {
      console.warn(
        '[social/whatsapp] image post error, falling back to text:',
        err instanceof Error ? err.message : err
      );
    }
  }

  try {
    const res = await fetch(`${apiUrl}/messages/text`, {
      method: 'POST',
      headers: whapiHeaders(apiToken),
      body: JSON.stringify({
        to,
        body: (options.textFallback || options.caption).trim(),
        typing_time: 0,
      }),
      signal: AbortSignal.timeout(12_000),
    });

    const data = (await res.json().catch(() => ({}))) as WhapiSendResponse;

    if (!res.ok) {
      return { ok: false, error: parseSendError(data, res.status) };
    }

    return {
      ok: true,
      messageId: extractMessageId(data),
      mode: 'text',
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'whapi_request_failed',
    };
  }
}
