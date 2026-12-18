import { headers } from 'next/headers';
import { json } from '@/lib/redaction/rh/api';
import type { RhCurrency } from '@/lib/redaction/rh/money';
import {
  createAndStartPayin,
  getPublicPayinGatewayStatus,
  syncMaishaPayPayinByReference,
  type PayinChannel,
} from '@/lib/redaction/rh/payin-service';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  rateLimitHeaders,
} from '@/lib/redaction/security/rate-limit';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const ref = url.searchParams.get('reference');
    if (ref) {
      const address = clientAddressFromHeaders(await headers());
      const pollLimit = checkRateLimit(`public-payin-poll:${address}`, 45, 60_000);
      if (!pollLimit.allowed) {
        return json({ error: 'Trop de requêtes de suivi. Patientez un instant.' }, 429);
      }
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
  const address = clientAddressFromHeaders(await headers());
  const limit = checkRateLimit(`public-payin:${address}`, 10, 60_000);
  if (!limit.allowed) {
    return new Response(
      JSON.stringify({ error: 'Trop de tentatives. Réessayez dans une minute.' }),
      {
        status: 429,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'private, no-store',
          ...rateLimitHeaders(limit),
        },
      },
    );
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
