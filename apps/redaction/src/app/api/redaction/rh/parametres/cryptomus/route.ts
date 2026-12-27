import { requireRedactionSuperAdmin } from '@/lib/redaction/strapi-editor';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import {
  cryptomusCallbackBaseUrl,
  fetchCryptomusBalance,
  testCryptomusConnection,
} from '@/lib/redaction/rh/cryptomus';
import {
  getCryptomusSettingsView,
  resolveCryptomusSettings,
  saveCryptomusSettings,
  validateCryptomusSettings,
} from '@/lib/redaction/rh/cryptomus-settings';

export const dynamic = 'force-dynamic';

function webhookUrls() {
  const base = cryptomusCallbackBaseUrl();
  return {
    payin: `${base}/api/redaction/rh/payins/webhook/cryptomus`,
    payout: `${base}/api/redaction/rh/retraits/webhook/cryptomus`,
  };
}

export async function GET(request: Request) {
  try {
    await requireRedactionSuperAdmin();

    const view = await getCryptomusSettingsView();
    const url = new URL(request.url);
    const checkMode = url.searchParams.get('check');
    let connectionCheck:
      | Awaited<ReturnType<typeof testCryptomusConnection>>
      | { ok: boolean; paymentOk: boolean; payoutOk: boolean; balances: never[]; payoutServicesCount: number; error?: string }
      | null = null;

    if (checkMode === '1') {
      const resolved = await resolveCryptomusSettings();
      if (!resolved?.merchantUuid || !resolved.paymentApiKey) {
        connectionCheck = {
          ok: false,
          paymentOk: false,
          payoutOk: false,
          balances: [],
          payoutServicesCount: 0,
          error: 'Merchant UUID ou Payment API Key Cryptomus manquant.',
        };
      } else if (url.searchParams.get('full') === '1') {
        connectionCheck = await testCryptomusConnection({
          merchantUuid: resolved.merchantUuid,
          paymentApiKey: resolved.paymentApiKey,
          payoutApiKey: resolved.payoutApiKey,
        });
      } else {
        const bal = await fetchCryptomusBalance({
          merchantUuid: resolved.merchantUuid,
          paymentApiKey: resolved.paymentApiKey,
        });
        connectionCheck = {
          ok: bal.ok,
          paymentOk: bal.ok,
          payoutOk: Boolean(resolved.payoutApiKey),
          balances: bal.balances as never[],
          payoutServicesCount: 0,
          error: bal.error,
        };
      }
    }

    return json({
      settings: view,
      connectionCheck,
      webhookUrls: webhookUrls(),
    });
  } catch (error) {
    return handleError(error);
  }
}

export async function PUT(request: Request) {
  try {
    const user = await requireRedactionSuperAdmin();
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);

    let body: unknown;
    try {
      body = await readBody(request);
    } catch {
      return json({ error: 'Requête invalide.' }, 400);
    }

    const input = validateCryptomusSettings(body);
    if (!input) return json({ error: 'Paramètres Cryptomus invalides.' }, 400);

    const settings = await saveCryptomusSettings(input, user.email);
    return json({
      settings,
      webhookUrls: webhookUrls(),
    });
  } catch (error) {
    return handleError(error);
  }
}
