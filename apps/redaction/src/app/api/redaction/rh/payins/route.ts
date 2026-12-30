import { requireRedactionSuperAdmin } from '@/lib/redaction/strapi-editor';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import type { RhCurrency } from '@/lib/redaction/rh/money';
import {
  createAndStartPayin,
  listAdminPayinTransactions,
  syncMaishaPayPayinByReference,
  type PayinChannel,
} from '@/lib/redaction/rh/payin-service';
import { getActivePayinProvider } from '@/lib/redaction/rh/pawapay-settings';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireRedactionSuperAdmin();

    const url = new URL(request.url);
    const ref = url.searchParams.get('reference');
    if (ref) {
      const payin = await syncMaishaPayPayinByReference(ref, false);
      if (!payin) return json({ error: 'Transaction introuvable' }, 404);
      return json({ payin });
    }

    const [payins, activePayinProvider] = await Promise.all([
      listAdminPayinTransactions(30),
      getActivePayinProvider().catch(() => 'maishapay' as const),
    ]);
    return json({ payins, activePayinProvider });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireRedactionSuperAdmin();
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);

    let body: unknown;
    try {
      body = await readBody(request);
    } catch {
      return json({ error: 'Requête invalide.' }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return json({ error: 'Corps JSON invalide' }, 400);
    }
    const raw = body as Record<string, unknown>;

    const currency = raw.currency === 'CDF' ? 'CDF' : raw.currency === 'USD' ? 'USD' : null;
    if (!currency) return json({ error: 'Devise invalide' }, 400);

    const channel: PayinChannel =
      raw.channel === 'CARD' ? 'CARD' : raw.channel === 'CRYPTO' ? 'CRYPTO' : 'MOBILEMONEY';
    const amountRaw = Number(raw.amount);
    if (!Number.isFinite(amountRaw) || amountRaw <= 0) {
      return json({ error: 'Montant invalide' }, 400);
    }
    const amountMinor = Math.round(amountRaw * 100);

    const provider = raw.provider === 'cryptomus'
      ? 'cryptomus'
      : raw.provider === 'kotanipay'
        ? 'kotanipay'
        : raw.provider === 'pawapay'
          ? 'pawapay'
          : raw.provider === 'maishapay'
            ? 'maishapay'
            : undefined;

    const result = await createAndStartPayin({
      provider,
      source: 'admin_rh',
      channel,
      operator: typeof raw.operator === 'string' ? raw.operator : undefined,
      currency: currency as RhCurrency,
      amountMinor,
      phone: typeof raw.phone === 'string' ? raw.phone : undefined,
      customerName: typeof raw.customerName === 'string' ? raw.customerName : (user.email || 'Administration RH'),
      customerEmail: typeof raw.customerEmail === 'string' ? raw.customerEmail : user.email,
      motif: typeof raw.motif === 'string' ? raw.motif : 'Approvisionnement Collect',
      actorEmail: user.email,
    });

    if (!result.ok) {
      return json({ error: result.error || 'Échec du Payin', payin: result.payin ?? null }, result.httpStatus);
    }
    return json({ payin: result.payin });
  } catch (error) {
    return handleError(error);
  }
}
