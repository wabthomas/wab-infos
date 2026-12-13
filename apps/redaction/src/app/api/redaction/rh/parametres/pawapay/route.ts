import { requireRedactionSuperAdmin } from '@/lib/redaction/strapi-editor';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { maishapayCallbackBaseUrl } from '@/lib/redaction/rh/maishapay';
import { fetchPawaPayWalletBalances } from '@/lib/redaction/rh/pawapay';
import {
  getPawaPaySettingsView,
  resolvePawaPaySettings,
  savePawaPaySettings,
  validatePawaPaySettings,
} from '@/lib/redaction/rh/pawapay-settings';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireRedactionSuperAdmin();

    const view = await getPawaPaySettingsView();
    const url = new URL(request.url);
    let balanceCheck: Awaited<ReturnType<typeof fetchPawaPayWalletBalances>> | null = null;
    if (url.searchParams.get('check') === '1') {
      const resolved = await resolvePawaPaySettings();
      if (!resolved?.apiToken) {
        balanceCheck = {
          ok: false,
          balances: [],
          error: `Aucun token API pawaPay (${view.mode === 'live' ? 'Live' : 'Sandbox'}) configuré.`,
        };
      } else {
        balanceCheck = await fetchPawaPayWalletBalances({
          mode: resolved.mode,
          apiToken: resolved.apiToken,
        });
      }
    }

    const base = maishapayCallbackBaseUrl();
    return json({
      settings: view,
      balanceCheck,
      webhookUrls: {
        payout: `${base}/api/redaction/rh/retraits/webhook/pawapay`,
        payin: `${base}/api/redaction/rh/payins/webhook/pawapay`,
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

    const input = validatePawaPaySettings(body);
    if (!input) return json({ error: 'Paramètres pawaPay invalides' }, 400);

    const settings = await savePawaPaySettings(input, user.email);
    const base = maishapayCallbackBaseUrl();
    return json({
      settings,
      webhookUrls: {
        payout: `${base}/api/redaction/rh/retraits/webhook/pawapay`,
        payin: `${base}/api/redaction/rh/payins/webhook/pawapay`,
      },
    });
  } catch (error) {
    return handleError(error);
  }
}
