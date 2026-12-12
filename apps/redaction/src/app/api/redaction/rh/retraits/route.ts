import { requireRhPermission, getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { adminWithdrawalView, decideWithdrawal, listWithdrawalsToProcess } from '@/lib/redaction/rh/database';
import { isQueueRequest } from '@/lib/redaction/rh/queues';
import { isUuid, kinshasaToday } from '@/lib/redaction/rh/activities';
import { parseMonthlyAmount } from '@/lib/redaction/rh/money';
import { validateWithdrawalDecision } from '@/lib/redaction/rh/withdrawals';
import { json, handleError, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { resolveSasPaySettings } from '@/lib/redaction/rh/saspay-settings';
import { adminPayViaSasPay, syncSasPayPayout } from '@/lib/redaction/rh/saspay-payout-service';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    await requireRhPermission('finance_read');
    if (!(await getRhFlags()).withdrawalsEnabled) return json({ error: 'Retraits désactivés.' }, 503);
    // File « À traiter » de toute l’équipe : même droit (finance_read), sans coordonnées de paiement.
    if (isQueueRequest(new URL(request.url).searchParams)) return json({ withdrawals: await listWithdrawalsToProcess() });
    const id = new URL(request.url).searchParams.get('collaboratorId');
    if (!isUuid(id)) return json({ error: 'Collaborateur invalide.' }, 400);
    const [view, saspay] = await Promise.all([
      adminWithdrawalView(id, (await getRhCapabilities()).financeManage),
      resolveSasPaySettings().catch(() => null),
    ]);
    return json({
      ...view,
      saspay: saspay ? { enabled: saspay.enabled, mode: saspay.mode, allowUsdToCdf: saspay.allowUsdToCdf, usdToCdfRate: saspay.usdToCdfRate } : null,
    });
  } catch (error) { return handleError(error); }
}
export async function PATCH(request: Request) {
  try {
    const user = await requireRhPermission('finance_manage');
    if (!(await getRhFlags()).withdrawalsEnabled) return json({ error: 'Retraits désactivés.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let body: unknown; try { body = await readBody(request); } catch { return json({ error: 'Requête invalide.' }, 400); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Requête invalide.' }, 400);
    const data = body as Record<string, unknown>;
    if (!isUuid(data.id)) return json({ error: 'Demande invalide.' }, 400);

    if (data.action === 'sync_saspay') {
      const synced = await syncSasPayPayout(data.id, user.email);
      if (!synced.ok && synced.status === 'error') return json({ error: synced.message }, 409);
      return json({ ok: synced.ok, result: synced });
    }

    if (data.action === 'pay_saspay') {
      if (!Number.isSafeInteger(data.version) || Number(data.version) < 1) return json({ error: 'Version invalide.' }, 400);
      if (data.payoutMethodId !== undefined && data.payoutMethodId !== null && !isUuid(data.payoutMethodId)) {
        return json({ error: 'Destination invalide.' }, 400);
      }
      const note = typeof data.note === 'string' ? data.note.trim() : '';
      if (note.length > 500 || /[\u0000-\u001f\u007f]/.test(note)) return json({ error: 'Motif invalide.' }, 400);
      let partialMinor: string | null = null;
      if (typeof data.partialAmount === 'string' && data.partialAmount.trim()) {
        const parsed = parseMonthlyAmount(data.partialAmount);
        if (parsed === null || parsed <= BigInt(0)) return json({ error: 'Montant partiel invalide.' }, 400);
        partialMinor = parsed.toString();
      }
      const payoutMethodId = typeof data.payoutMethodId === 'string' ? data.payoutMethodId : null;
      const paid = await adminPayViaSasPay(data.id, Number(data.version), user.email, partialMinor, note, payoutMethodId);
      if (!paid.ok && paid.status === 'error') return json({ error: paid.message }, 409);
      return json({ ok: paid.ok, result: paid });
    }

    const decision = validateWithdrawalDecision(data, kinshasaToday());
    if (!decision || !Number.isSafeInteger(data.version) || Number(data.version) < 1) return json({ error: 'Vérifiez la décision et les champs.' }, 400);
    if (!(await decideWithdrawal(data.id, Number(data.version), decision, user.email))) return json({ error: 'Décision impossible : demande modifiée, référence déjà utilisée, accès retiré ou propre retrait.' }, 409);
    return json({ ok: true });
  } catch (error) { return handleError(error); }
}
