import { inflateSync } from 'node:zlib';
import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { monthLabel, PDF_PROOF_PREFIX, reportContentHash, reportDocumentHash } from '@/lib/redaction/rh/monthly-report';
import { getMonthlyReport, markMonthlyReportSent, monthlyReportRecipient, recordMonthlyReportDelivery, setMonthlyReportDocumentProof, storeMonthlyReportDocument } from '@/lib/redaction/rh/monthly-report-db';
import { rhMailFrom, rhMailTransport } from '@/lib/redaction/rh/rh-mailer';
import { loadRhEmailBrand, renderRhNotificationEmail } from '@/lib/redaction/rh/email-template';
import { minorToDecimal } from '@/lib/redaction/rh/monthly-report';
import { enqueueWhatsApp } from '@/lib/redaction/rh/whatsapp-outbox';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Nombre de pages annoncé par le catalogue PDF (traces « /Type /Page »). */
function pageCount(bytes: Buffer): number {
  const matches = bytes.toString('latin1').match(/\/Type\s*\/Page[^s]/g);
  return matches ? matches.length : 0;
}

/**
 * Le générateur compresse ses flux : l'empreinte n'apparaît donc pas en clair.
 * On décompresse chaque flux avant de conclure à l'absence du sceau.
 */
function hasProofMark(bytes: Buffer, sha256: string): boolean {
  const needle = Buffer.from(`${PDF_PROOF_PREFIX}${sha256}`, 'latin1');
  if (bytes.includes(needle)) return true;
  const text = bytes.toString('latin1');
  let index = 0;
  while ((index = text.indexOf('stream', index)) !== -1) {
    let start = index + 6;
    if (text[start] === '\r') start += 1;
    if (text[start] === '\n') start += 1;
    const end = text.indexOf('endstream', start);
    if (end === -1) break;
    try {
      if (inflateSync(bytes.subarray(start, end)).includes(needle)) return true;
    } catch { /* flux non compressé, image ou fin de fichier : sans objet */ }
    index = end + 9;
  }
  return false;
}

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

    const period = monthLabel(report.month);
    const filename = `rapport-activite-${report.month}.pdf`;
    const attempt = {
      reportId: id, channel: 'email' as const, recipient: '', status: 'failed' as const, fileName: filename, byteSize: bytes.length,
      reportVersion: report.version, amountMinor: report.amountMinor, currency: report.currency, total: report.total,
    };

    const recipient = await monthlyReportRecipient(report.collaboratorId);
    const email = recipient?.email ?? '';

    const expected = reportDocumentHash(report);
    const embedded = hasProofMark(bytes, expected);
    const previousProof = report.documentProof;
    if (previousProof && previousProof.contentSha256 !== reportContentHash(report) && !embedded) {
      await recordMonthlyReportDelivery({ ...attempt, recipient: email, error: 'PDF non conforme à la version validée.' }, actor.email).catch(() => null);
      return json({ error: 'Le PDF ne correspond pas au rapport validé (contenu ou notes modifiés). Régénérez-le depuis l’écran du rapport avant l’envoi.' }, 409);
    }
    if (!embedded) {
      await recordMonthlyReportDelivery({ ...attempt, recipient: email, error: 'PDF sans empreinte de conformité.' }, actor.email).catch(() => null);
      return json({ error: 'Ce PDF n’a pas été produit par l’application pour cette version du rapport : l’envoi est refusé. Ouvrez le rapport et utilisez « Télécharger le PDF » puis « Envoyer au collaborateur ».' }, 409);
    }

    if (!recipient) {
      await recordMonthlyReportDelivery({ ...attempt, error: 'Aucune adresse e-mail renseignée pour ce collaborateur.' }, actor.email).catch(() => null);
      return json({ error: 'Aucune adresse e-mail renseignée pour ce collaborateur. Renseignez l’adresse professionnelle dans son dossier RH, puis renvoyez le rapport.' }, 400);
    }
    const mail = rhMailTransport();
    if (!mail) {
      await recordMonthlyReportDelivery({ ...attempt, recipient: recipient.email, error: 'Envoi e-mail non configuré (SMTP_PASS manquant).' }, actor.email).catch(() => null);
      return json({ error: 'Envoi e-mail non configuré sur ce serveur (SMTP_PASS manquant). Le rapport reste validé : vous pouvez le télécharger et le transmettre, ou rétablir la configuration SMTP.' }, 503);
    }

    const brand = await loadRhEmailBrand();
    const note = report.total !== null ? `${report.total} / 100` : null;
    const montant = report.amountMinor !== null && report.currency
      ? `${minorToDecimal(report.amountMinor).replace('.', ',')} ${report.currency}`
      : null;
    const alreadySent = report.status === 'sent';
    const { html, text } = renderRhNotificationEmail({
      title: `${alreadySent ? 'Nouvelle version de votre' : 'Votre'} rapport d’activité de ${period}`,
      body: alreadySent
        ? 'Une version actualisée de votre rapport d’activité vous est transmise. Elle remplace la précédente dans votre espace RH.'
        : 'Votre rapport d’activité a été validé par la Direction. Vous le trouverez en pièce jointe et, à tout moment, dans votre espace RH.',
      link: `${brand.siteUrl}/mon-rh/rapports`,
      brand,
      eyebrow: 'Rapport d’activité',
      greetingName: recipient.firstName,
      ctaLabel: 'Voir mon rapport',
      sections: [
        { label: 'Période', value: period },
        ...(note ? [{ label: 'Note retenue', value: note }] : []),
        ...(montant ? [{ label: 'Rémunération', value: montant }] : []),
      ],
      footnote: 'Le paiement est traité séparément par le service Finance. En cas d’erreur ou d’omission, vous pouvez formuler une contestation depuis votre espace RH (rubrique Contestations) dans un délai de cinq jours ouvrables suivant sa remise.',
      audience: 'employee',
    });
    try {
      await mail.sendMail({
        from: rhMailFrom(),
        to: recipient.email,
        subject: `[WAB RH] ${alreadySent ? 'Nouvelle version de votre' : 'Votre'} rapport d’activité — ${period}`,
        html,
        text,
        attachments: [{ filename, content: bytes, contentType: 'application/pdf' }],
      });
    } catch (cause) {
      await recordMonthlyReportDelivery({ ...attempt, recipient: recipient.email, error: cause instanceof Error ? cause.message : 'Envoi e-mail impossible.' }, actor.email).catch(() => null);
      return json({ error: 'Envoi de l’e-mail impossible. Vérifiez la configuration SMTP ou réessayez.' }, 502);
    }
    const proof = {
      sha256: expected, contentSha256: reportContentHash(report), byteSize: bytes.length, pageCount: pageCount(bytes),
      verifiedAt: report.documentProof?.verifiedAt ?? new Date().toISOString(), verifiedBy: report.documentProof?.verifiedBy ?? actor.email,
    };
    const sent = await markMonthlyReportSent(id, report.version, recipient.email, actor.email);
    if (!sent) return json({ error: 'E-mail envoyé, mais le rapport a été modifié entre-temps : rechargez-le pour vérifier son statut.' }, 409);
    await setMonthlyReportDocumentProof(id, sent.version, proof).catch(() => false);
    const delivery = await recordMonthlyReportDelivery({ ...attempt, recipient: recipient.email, status: 'sent', error: '' }, actor.email).catch(() => null);
    const documentId = await storeMonthlyReportDocument(id, bytes, actor.email).catch(() => null);
    const latest = await getMonthlyReport(id);
    await enqueueWhatsApp({ collaboratorId: report.collaboratorId, event: 'rapport_disponible', source: { id, kind: 'document', version: report.version, amount: null, currency: null, currencyFirst: true } }).catch(() => undefined);
    return json({ report: latest ?? sent, email: recipient.email, delivery, documentId });
  } catch (error) { return handleError(error); }
}
