import { requireRedactionSuperAdmin } from '@/lib/redaction/strapi-editor';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import {
  fetchMaishaPayMerchantBalances,
  maishapayCallbackBaseUrl,
} from '@/lib/redaction/rh/maishapay';
import {
  getMaishaPaySettingsView,
  resolveMaishaPaySettings,
  saveMaishaPaySettings,
  validateMaishaPaySettings,
} from '@/lib/redaction/rh/maishapay-settings';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireRedactionSuperAdmin();

    const view = await getMaishaPaySettingsView();
    const url = new URL(request.url);
    let balanceCheck: Awaited<ReturnType<typeof fetchMaishaPayMerchantBalances>> | null = null;
    if (url.searchParams.get('check') === '1') {
      const resolved = await resolveMaishaPaySettings();
      if (!resolved?.publicApiKey || !resolved?.secretApiKey) {
        balanceCheck = {
          ok: false,
          balances: [],
          error: `Aucune clé MaishaPay (${view.mode === 'live' ? 'Live' : 'Sandbox'}) configurée.`,
        };
      } else {
        balanceCheck = await fetchMaishaPayMerchantBalances({
          mode: resolved.mode,
          publicApiKey: resolved.publicApiKey,
          secretApiKey: resolved.secretApiKey,
        });
      }
    }

    const base = maishapayCallbackBaseUrl();
    return json({
      settings: view,
      balanceCheck,
      webhookUrls: {
        payout: `${base}/api/redaction/rh/retraits/webhook/maishapay`,
        payin: `${base}/api/redaction/rh/payins/webhook/maishapay`,
      },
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

    const input = validateMaishaPaySettings(body);
    if (!input) return json({ error: 'Paramètres MaishaPay invalides' }, 400);

    const settings = await saveMaishaPaySettings(input, user.email);
    const base = maishapayCallbackBaseUrl();
    return json({
      settings,
      webhookUrls: {
        payout: `${base}/api/redaction/rh/retraits/webhook/maishapay`,
        payin: `${base}/api/redaction/rh/payins/webhook/maishapay`,
      },
    });
  } catch (error) {
    return handleError(error);
  }
}
