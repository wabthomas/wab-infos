import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { monthLabel } from '@/lib/redaction/rh/monthly-report';
import { getMonthlyReport, markMonthlyReportSent, monthlyReportRecipient } from '@/lib/redaction/rh/monthly-report-db';
import { escapeHtml, rhMailFrom, rhMailTransport } from '@/lib/redaction/rh/rh-mailer';
import { enqueueWhatsApp } from '@/lib/redaction/rh/whatsapp-outbox';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Seul un rapport validé par la Direction peut être envoyé au collaborateur. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireRhPermission('access_manage');
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    const { id } = await params;
    if (!UUID.test(id)) return json({ error: 'Rapport invalide.' }, 400);
    let body: unknown;
    try { body = await readBody(request, 8_000_000); } catch { return json({ error: 'Document trop volumineux ou requête invalide.' }, 400); }
    const v = (body && typeof body === 'object' && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
    if (!Number.isSafeInteger(v.version) || typeof v.pdfBase64 !== 'string' || !v.pdfBase64) return json({ error: 'Requête invalide.' }, 400);
    const bytes = Buffer.from(v.pdfBase64, 'base64');
    if (bytes.length < 100 || bytes.length > 5 * 1024 * 1024 || bytes.subarray(0, 4).toString() !== '%PDF') return json({ error: 'PDF invalide (5 Mo maximum).' }, 400);

    const report = await getMonthlyReport(id);
    if (!report) return json({ error: 'Rapport introuvable.' }, 404);
    if (report.version !== v.version) return json({ error: 'Le rapport a été modifié entre-temps. Rechargez-le.' }, 409);
    if (report.status !== 'validated' && report.status !== 'sent') return json({ error: 'Validez le rapport avant de l’envoyer au collaborateur.' }, 409);

    const recipient = await monthlyReportRecipient(report.collaboratorId);
    if (!recipient) return json({ error: 'Aucune adresse e-mail renseignée pour ce collaborateur.' }, 400);
    const mail = rhMailTransport();
    if (!mail) return json({ error: 'Envoi e-mail non configuré (SMTP_PASS manquant).' }, 503);

    const period = monthLabel(report.month);
    const filename = `rapport-activite-${report.month}.pdf`;
    try {
      await mail.sendMail({
        from: rhMailFrom(),
        to: recipient.email,
        subject: `Votre rapport d’activité — ${period}`,
        html: `<p>Bonjour ${escapeHtml(recipient.firstName)},</p>
<p>Veuillez trouver ci-joint votre rapport d’activité pour ${escapeHtml(period)}, validé par la Direction.</p>
<p>Si vous constatez une erreur, vous pouvez formuler une contestation depuis votre espace RH (rubrique Contestations) dans un délai de cinq jours ouvrables.</p>
<p>Wab-infos — Ressources humaines</p>`,
        attachments: [{ filename, content: bytes, contentType: 'application/pdf' }],
      });
    } catch {
      return json({ error: 'Envoi de l’e-mail impossible. Vérifiez la configuration SMTP ou réessayez.' }, 502);
    }
    const sent = await markMonthlyReportSent(id, report.version, recipient.email, actor.email);
    if (!sent) return json({ error: 'E-mail envoyé, mais le rapport a été modifié entre-temps : rechargez-le pour vérifier son statut.' }, 409);
    await enqueueWhatsApp({ collaboratorId: report.collaboratorId, event: 'rapport_disponible', source: { id, kind: 'document', version: report.version, amount: null, currency: null, currencyFirst: true } }).catch(() => undefined);
    return json({ report: sent, email: recipient.email });
  } catch (error) { return handleError(error); }
}
