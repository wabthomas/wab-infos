import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { addCvAttachment, listCvAttachmentsForOwner } from '@/lib/redaction/rh/cv-db';
import { json, handleError, validOrigin } from '@/lib/redaction/rh/api';
import { readDocumentForm } from '@/lib/redaction/rh/document-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Pièces justificatives facultatives (diplômes, attestations) : 5 Mo maximum, jamais imprimées dans le CV. */
export async function GET(request: Request) {
  try {
    const principal = await requireRhPrincipal();
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    const documentId = new URL(request.url).searchParams.get('documentId') ?? '';
    return json({ attachments: await listCvAttachmentsForOwner(principal, documentId) });
  } catch (error) { return handleError(error); }
}

export async function POST(request: Request) {
  try {
    const principal = await requireRhPrincipal();
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let form: FormData;
    try { form = await readDocumentForm(request); } catch { return json({ error: 'Fichier invalide ou trop volumineux.' }, 400); }
    const documentId = form.get('documentId');
    const title = form.get('title');
    const kind = form.get('kind');
    const sectionTitle = form.get('sectionTitle');
    const entryTitle = form.get('entryTitle');
    const file = form.get('file');
    if (typeof documentId !== 'string' || !(file instanceof File)) return json({ error: 'Vérifiez les champs de la pièce.' }, 400);
    const bytes = Buffer.from(await file.arrayBuffer());
    const result = await addCvAttachment(principal, documentId, {
      title, kind,
      sectionTitle: typeof sectionTitle === 'string' ? sectionTitle : '',
      entryTitle: typeof entryTitle === 'string' ? entryTitle : '',
    }, bytes);
    if (!result.ok) return json({ error: result.error }, 400);
    return json(result, 201);
  } catch (error) { return handleError(error); }
}