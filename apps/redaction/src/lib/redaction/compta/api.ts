import 'server-only';
import { NextResponse } from 'next/server';
import { RedactionAuthError } from '@/lib/redaction/strapi-editor';
import { isAllowedRhOrigin } from '@/lib/redaction/rh/security';
import { checkRateLimit, clientAddressFromHeaders } from '@/lib/redaction/security/rate-limit';
import { ComptaError, ComptaForbidden } from './errors';

const headers = { 'Cache-Control': 'private, no-store' };

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers });

export function handleComptaError(error: unknown) {
  if (error instanceof ComptaForbidden) return json({ error: 'Accès comptable non autorisé.' }, 403);
  if (error instanceof RedactionAuthError) return json({ error: 'Accès non autorisé.' }, 401);
  if (error instanceof ComptaError) return json({ error: error.message }, error.status);

  const dbError = error as { code?: string; constraint?: string } | null;
  if (dbError?.code) console.error('[compta] échec base', { code: dbError.code, constraint: dbError.constraint });
  else console.error('[compta] échec service', error instanceof Error ? error.name : 'inconnu');

  if (dbError?.code === '42P01' || dbError?.code === '42703') {
    return json({ error: 'Base comptable non initialisée. Vérifiez les migrations comptables.' }, 503);
  }
  if (dbError?.code === '23505') return json({ error: 'Doublon ou numéro déjà utilisé.' }, 409);
  if (dbError?.code === '23514' || dbError?.code === '23503') {
    return json({ error: 'Écriture invalide pour les règles comptables.' }, 422);
  }
  if (dbError?.code === '40001') return json({ error: 'Opération concurrente. Réessayez.' }, 409);
  return json({ error: 'Service comptable indisponible. Réessayez ou contactez l’administration avec l’heure de l’incident.' }, 503);
}

export function validComptaOrigin(request: Request): boolean {
  return isAllowedRhOrigin(
    request.headers.get('origin'),
    process.env.REDACTION_COMPTA_ALLOWED_ORIGINS || '',
    request.url,
    process.env.NODE_ENV !== 'production',
  );
}

export function enforceComptaRateLimit(request: Request, scope: string): void {
  const ip = clientAddressFromHeaders(request.headers);
  const result = checkRateLimit(`compta:${scope}:${ip}`, 60, 60_000);
  if (!result.allowed) throw new ComptaError(429, 'Trop de requêtes comptables. Réessayez dans une minute.');
}

export async function readComptaBody(request: Request, maxBytes = 16384): Promise<unknown> {
  enforceComptaRateLimit(request, 'write');
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new Error('bad request');
  const reader = request.body?.getReader();
  if (!reader) throw new Error('bad request');
  let size = 0;
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error('body too large');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}
