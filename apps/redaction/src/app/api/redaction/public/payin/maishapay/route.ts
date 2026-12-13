import { json } from '@/lib/redaction/rh/api';
import type { RhCurrency } from '@/lib/redaction/rh/money';
import {
  createAndStartPayin,
  getPublicPayinGatewayStatus,
  syncMaishaPayPayinByReference,
  type PayinChannel,
} from '@/lib/redaction/rh/payin-service';

const rateMap = new Map<string, { count: number; resetAt: number }>();

function checkPublicRateLimit(request: Request): boolean {
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || request.headers.get('x-real-ip')?.trim()
    || 'unknown';
  const now = Date.now();
  const entry = rateMap.get(ip);
  if (!entry || entry.resetAt <= now) {
    rateMap.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 12) return false;
  entry.count += 1;
  return true;
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const ref = url.searchParams.get('reference');
    if (ref) {
      const payin = await syncMaishaPayPayinByReference(ref, true);
      if (!payin) return json({ error: 'Transaction introuvable' }, 404);
      return json({ payin });
    }

    const status = await getPublicPayinGatewayStatus();
    return json(status);
  } catch {
    return json({ available: false, provider: 'maishapay', mode: 'sandbox', currencies: ['USD', 'CDF'], operators: [], cardEnabled: false });
  }
}

export async function POST(request: Request) {
  if (!checkPublicRateLimit(request)) {
    return json({ error: 'Trop de tentatives. Réessayez dans une minute.' }, 429);
  }

  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return json({ error: 'Requête invalide' }, 400);

    const currency = body.currency === 'CDF' ? 'CDF' : body.currency === 'USD' ? 'USD' : null;
    if (!currency) return json({ error: 'Devise invalide' }, 400);

    const channel: PayinChannel = body.channel === 'CARD' ? 'CARD' : 'MOBILEMONEY';
    const amountRaw = Number(body.amount);
    if (!Number.isFinite(amountRaw) || amountRaw <= 0 || amountRaw > 50_000_000) {
      return json({ error: 'Montant invalide' }, 400);
    }
    const amountMinor = Math.round(amountRaw * 100);

    const result = await createAndStartPayin({
      source: 'soutenir',
      channel,
      operator: typeof body.operator === 'string' ? body.operator : undefined,
      currency: currency as RhCurrency,
      amountMinor,
      phone: typeof body.phone === 'string' ? body.phone : undefined,
      customerName: typeof body.customerName === 'string' ? body.customerName : 'Lecteur Wab-infos',
      customerEmail: typeof body.customerEmail === 'string' ? body.customerEmail : 'soutien@wab-infos.com',
      motif: 'Soutien média Wab-infos',
    });

    if (!result.ok) {
      return json({ error: result.error || 'Paiement impossible', payin: result.payin ?? null }, result.httpStatus);
    }
    return json({ ok: true, payin: result.payin });
  } catch {
    return json({ error: 'Service de paiement momentanément indisponible.' }, 502);
  }
}
