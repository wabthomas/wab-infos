import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import { getRhFlags } from '@/lib/redaction/rh/flags';
import { readCvAttachmentForManager, readCvAttachmentForOwner } from '@/lib/redaction/rh/cv-db';
import { json, handleError } from '@/lib/redaction/rh/api';
import { privateDocumentResponse } from '@/lib/redaction/rh/document-http';
import type { DocumentFileType } from '@/lib/redaction/rh/documents';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Lecture d'une pièce : par son propriétaire, ou par la RH (consultation journalisée). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const principal = await requireRhPrincipal();
    if (!(await getRhFlags()).cvEnabled) return json({ error: 'Module CV désactivé.' }, 503);
    const { id } = await params;
    const owned = await readCvAttachmentForOwner(principal, id);
    if (owned) return privateDocumentResponse(owned.bytes, owned.fileType as DocumentFileType);
    const capabilities = await getRhCapabilities().catch(() => null);
    if (!capabilities?.teamRead) return json({ error: 'Pièce introuvable.' }, 404);
    const managed = await readCvAttachmentForManager({ email: principal.email }, id);
    if (!managed) return json({ error: 'Pièce introuvable.' }, 404);
    return privateDocumentResponse(managed.bytes, managed.fileType as DocumentFileType);
  } catch (error) { return handleError(error); }
}