import { requireRedactionSuperAdmin } from '@/lib/redaction/strapi-editor';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { db } from '@/lib/redaction/rh/database';
import { getMaishaPaySettingsView, resolveMaishaPaySettings } from '@/lib/redaction/rh/maishapay-settings';
import {
  getPawaPaySettingsView,
  resolvePawaPaySettings,
  type PayinProviderChoice,
  type PayoutProviderChoice,
} from '@/lib/redaction/rh/pawapay-settings';
import { getSasPaySettingsView, resolveSasPaySettings } from '@/lib/redaction/rh/saspay-settings';
import { getCryptomusSettingsView, resolveCryptomusSettings } from '@/lib/redaction/rh/cryptomus-settings';
import { getKotaniPaySettingsView, resolveKotaniPaySettings } from '@/lib/redaction/rh/kotanipay-settings';

export const dynamic = 'force-dynamic';

async function buildSummary() {
  const [ppView, mpView, spView, cmView, kpView, ppResolved, mpResolved, spResolved, cmResolved, kpResolved] = await Promise.all([
    getPawaPaySettingsView(),
    getMaishaPaySettingsView(),
    getSasPaySettingsView(),
    getCryptomusSettingsView(),
    getKotaniPaySettingsView(),
    resolvePawaPaySettings().catch(() => null),
    resolveMaishaPaySettings().catch(() => null),
    resolveSasPaySettings().catch(() => null),
    resolveCryptomusSettings().catch(() => null),
    resolveKotaniPaySettings().catch(() => null),
  ]);

  return {
    activePayoutProvider: ppView.activePayoutProvider,
    activePayinProvider: ppView.activePayinProvider,
    providers: {
      pawapay: {
        enabled: ppView.enabled,
        mode: ppView.mode,
        autoPayoutEnabled: ppView.autoPayoutEnabled,
        payinEnabled: ppView.payinEnabled,
        publicSupportPayinEnabled: ppView.publicSupportPayinEnabled,
        configured: Boolean(ppResolved?.apiToken),
      },
      maishapay: {
        enabled: mpView.enabled,
        mode: mpView.mode,
        autoPayoutEnabled: mpView.autoPayoutEnabled,
        payinEnabled: mpView.payinEnabled,
        publicSupportPayinEnabled: mpView.publicSupportPayinEnabled,
        configured: Boolean(mpResolved?.publicApiKey && mpResolved?.secretApiKey),
      },
      saspay: {
        enabled: spView.enabled,
        mode: spView.mode,
        autoPayoutEnabled: spView.autoPayoutEnabled,
        payinEnabled: false,
        publicSupportPayinEnabled: false,
        configured: Boolean(spResolved?.secretKey),
      },
      cryptomus: {
        enabled: cmView.enabled,
        mode: 'live' as const,
        autoPayoutEnabled: cmView.autoPayoutEnabled,
        payinEnabled: cmView.payinEnabled,
        publicSupportPayinEnabled: cmView.publicSupportPayinEnabled,
        configured: Boolean(cmResolved?.merchantUuid && (cmResolved?.paymentApiKey || cmResolved?.payoutApiKey)),
      },
      kotanipay: {
        enabled: kpView.enabled,
        mode: kpView.mode,
        autoPayoutEnabled: kpView.autoPayoutEnabled,
        payinEnabled: kpView.payinEnabled,
        publicSupportPayinEnabled: kpView.publicSupportPayinEnabled,
        configured: Boolean(kpResolved?.apiKey && kpResolved?.walletId),
      },
    },
  };
}

export async function GET() {
  try {
    await requireRedactionSuperAdmin();
    return json(await buildSummary());
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: Request) {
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
      return json({ error: 'Corps JSON invalide.' }, 400);
    }

    const raw = body as Record<string, unknown>;
    const client = await db().connect();
    try {
      await client.query('BEGIN');

      if (raw.activePayoutProvider !== undefined) {
        const val = raw.activePayoutProvider;
        if (val !== 'saspay' && val !== 'maishapay' && val !== 'pawapay' && val !== 'cryptomus' && val !== 'kotanipay') {
          await client.query('ROLLBACK');
          return json({ error: 'Prestataire Payout invalide.' }, 400);
        }
        await client.query(
          `INSERT INTO redaction_rh.saspay_settings (id, active_payout_provider, updated_at, updated_by)
           VALUES (true, $1, now(), $2)
           ON CONFLICT (id) DO UPDATE SET
             active_payout_provider = EXCLUDED.active_payout_provider,
             updated_at = now(),
             updated_by = EXCLUDED.updated_by`,
          [val as PayoutProviderChoice, user.email],
        );
      }

      if (raw.activePayinProvider !== undefined) {
        const val = raw.activePayinProvider;
        if (val !== 'maishapay' && val !== 'pawapay' && val !== 'cryptomus' && val !== 'kotanipay') {
          await client.query('ROLLBACK');
          return json({ error: 'Prestataire Payin invalide.' }, 400);
        }
        await client.query(
          `INSERT INTO redaction_rh.saspay_settings (id, active_payin_provider, updated_at, updated_by)
           VALUES (true, $1, now(), $2)
           ON CONFLICT (id) DO UPDATE SET
             active_payin_provider = EXCLUDED.active_payin_provider,
             updated_at = now(),
             updated_by = EXCLUDED.updated_by`,
          [val as PayinProviderChoice, user.email],
        );
      }

      if (raw.toggleProvider === 'pawapay' && typeof raw.enabled === 'boolean') {
        await client.query(
          `INSERT INTO redaction_rh.pawapay_settings (id, enabled, updated_at, updated_by)
           VALUES (true, $1, now(), $2)
           ON CONFLICT (id) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now(), updated_by = EXCLUDED.updated_by`,
          [raw.enabled, user.email],
        );
      } else if (raw.toggleProvider === 'maishapay' && typeof raw.enabled === 'boolean') {
        await client.query(
          `INSERT INTO redaction_rh.maishapay_settings (id, enabled, updated_at, updated_by)
           VALUES (true, $1, now(), $2)
           ON CONFLICT (id) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now(), updated_by = EXCLUDED.updated_by`,
          [raw.enabled, user.email],
        );
      } else if (raw.toggleProvider === 'saspay' && typeof raw.enabled === 'boolean') {
        await client.query(
          `INSERT INTO redaction_rh.saspay_settings (id, enabled, updated_at, updated_by)
           VALUES (true, $1, now(), $2)
           ON CONFLICT (id) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now(), updated_by = EXCLUDED.updated_by`,
          [raw.enabled, user.email],
        );
      } else if (raw.toggleProvider === 'cryptomus' && typeof raw.enabled === 'boolean') {
        await client.query(
          `INSERT INTO redaction_rh.cryptomus_settings (id, enabled, updated_at, updated_by)
           VALUES (true, $1, now(), $2)
           ON CONFLICT (id) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now(), updated_by = EXCLUDED.updated_by`,
          [raw.enabled, user.email],
        );
      } else if (raw.toggleProvider === 'kotanipay' && typeof raw.enabled === 'boolean') {
        await client.query(
          `INSERT INTO redaction_rh.kotanipay_settings (id, enabled, updated_at, updated_by)
           VALUES (true, $1, now(), $2)
           ON CONFLICT (id) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now(), updated_by = EXCLUDED.updated_by`,
          [raw.enabled, user.email],
        );
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    return json(await buildSummary());
  } catch (error) {
    return handleError(error);
  }
}
