import { requireRedactionSuperAdmin } from '@/lib/redaction/strapi-editor';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { maishapayCallbackBaseUrl } from '@/lib/redaction/rh/maishapay';
import { fetchKotaniPayFiatWallets } from '@/lib/redaction/rh/kotanipay';
import {
  getKotaniPaySettingsView,
  resolveKotaniPaySettings,
  saveKotaniPaySettings,
  validateKotaniPaySettings,
} from '@/lib/redaction/rh/kotanipay-settings';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireRedactionSuperAdmin();

    const view = await getKotaniPaySettingsView();
    const url = new URL(request.url);
    let walletCheck: Awaited<ReturnType<typeof fetchKotaniPayFiatWallets>> | null = null;
    if (url.searchParams.get('check') === '1') {
      const resolved = await resolveKotaniPaySettings();
      if (!resolved?.apiKey) {
        walletCheck = {
          ok: false,
          wallets: [],
          error: `Aucune clé API Kotani Pay (${view.mode === 'live' ? 'Live' : 'Sandbox'}) configurée.`,
        };
      } else {
        walletCheck = await fetchKotaniPayFiatWallets({
          mode: resolved.mode,
          apiKey: resolved.apiKey,
        });
      }
    }

    const base = maishapayCallbackBaseUrl();
    return json({
      settings: view,
      walletCheck,
      webhookUrls: {
        payout: `${base}/api/redaction/rh/retraits/webhook/kotanipay`,
        payin: `${base}/api/redaction/rh/payins/webhook/kotanipay`,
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

    const input = validateKotaniPaySettings(body);
    if (!input) return json({ error: 'Paramètres Kotani Pay invalides.' }, 400);

    const settings = await saveKotaniPaySettings(input, user.email);
    const base = maishapayCallbackBaseUrl();
    return json({
      settings,
      webhookUrls: {
        payout: `${base}/api/redaction/rh/retraits/webhook/kotanipay`,
        payin: `${base}/api/redaction/rh/payins/webhook/kotanipay`,
      },
    });
  } catch (error) {
    return handleError(error);
  }
}
