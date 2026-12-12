import { requireRedactionSuperAdmin } from '@/lib/redaction/strapi-editor';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { fetchSasPayMerchantBalances } from '@/lib/redaction/rh/saspay';
import {
  getSasPaySettingsView,
  getTreasuryAllocationPreview,
  resolveSasPaySettings,
  saveSasPaySettings,
  validateSasPaySettings,
} from '@/lib/redaction/rh/saspay-settings';
import { notifyCollaboratorsFundsAvailable } from '@/lib/redaction/rh/saspay-payout-service';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireRedactionSuperAdmin();
    const [settings, resolved] = await Promise.all([
      getSasPaySettingsView(),
      resolveSasPaySettings().catch(() => null),
    ]);
    const allocationPreview = await getTreasuryAllocationPreview(resolved).catch(() => null);
    const check = new URL(request.url).searchParams.get('check') === '1';
    if (!check) return json({ settings, allocationPreview });
    if (!resolved || !resolved.secretKey) {
      return json({
        settings,
        allocationPreview,
        balanceCheck: { ok: false, balances: [], error: `Aucune clé secrète enregistrée pour le mode ${settings.mode}.` },
      });
    }
    const balanceCheck = await fetchSasPayMerchantBalances({ mode: resolved.mode, secretKey: resolved.secretKey });
    return json({ settings, allocationPreview, balanceCheck });
  } catch (error) {
    return handleError(error);
  }
}

export async function PUT(request: Request) {
  try {
    const admin = await requireRedactionSuperAdmin();
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let body: unknown;
    try {
      body = await readBody(request);
    } catch {
      return json({ error: 'Requête invalide.' }, 400);
    }
    const input = validateSasPaySettings(body);
    if (!input) {
      return json({ error: 'Paramètres SasPay invalides : vérifiez le mode, le taux USD → CDF et les plafonds.' }, 400);
    }
    const settings = await saveSasPaySettings(input, admin.email);
    const resolved = await resolveSasPaySettings().catch(() => null);
    const allocationPreview = await getTreasuryAllocationPreview(resolved).catch(() => null);
    return json({ settings, allocationPreview });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireRedactionSuperAdmin();
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let body: unknown;
    try {
      body = await readBody(request);
    } catch {
      return json({ error: 'Requête invalide.' }, 400);
    }
    const action = body && typeof body === 'object' ? (body as Record<string, unknown>).action : null;
    if (action !== 'notify_funds_available') {
      return json({ error: 'Action invalide.' }, 400);
    }
    const result = await notifyCollaboratorsFundsAvailable(admin.email);
    return json({ ok: true, ...result });
  } catch (error) {
    return handleError(error);
  }
}
