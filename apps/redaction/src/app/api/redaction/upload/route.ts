import { requireEditorialUser } from '@/lib/redaction/editorial-access';
import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { assertUploadableImage, optimizeUploadImage } from '@/lib/redaction/optimize-upload-image';
import { DuplicateMediaError } from '@/lib/redaction/duplicate-media-error';
import { validOrigin } from '@/lib/redaction/rh/api';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  rateLimitHeaders,
} from '@/lib/redaction/security/rate-limit';
import {
  RedactionAuthError,
  requireRedactionUser,
  uploadEditorImage,
} from '@/lib/redaction/strapi-editor';

export const runtime = 'nodejs';
export const maxDuration = 60;

function formDataFile(raw: FormDataEntryValue | null): File | null {
  if (!raw || typeof raw === 'string' || !(raw instanceof Blob)) {
    return null;
  }
  if (raw instanceof File) {
    return raw;
  }
  const blob: Blob = raw;
  const type = blob.type || 'application/octet-stream';
  const name = type.startsWith('image/') ? `upload.${type.split('/')[1] ?? 'jpg'}` : 'upload.jpg';
  return new File([blob], name, { type });
}

export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') && !validOrigin(request)) {
      return NextResponse.json({ error: 'Origine non autorisée' }, { status: 403 });
    }
    const user = await requireEditorialUser();
    const address = clientAddressFromHeaders(await headers());
    const uploadLimit = checkRateLimit(`upload:${user.id}:${address}`, 45, 5 * 60 * 1000);
    if (!uploadLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop d’envois de fichiers. Patientez quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(uploadLimit) },
      );
    }
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return NextResponse.json(
        { error: 'Fichier trop volumineux ou requête invalide' },
        { status: 413 }
      );
    }

    const file = formDataFile(form.get('file'));
    if (!file) {
      return NextResponse.json({ error: 'Fichier requis' }, { status: 400 });
    }

    await assertUploadableImage(file);

    const optimized = await optimizeUploadImage(file);
    const media = await uploadEditorImage(user, optimized);
    return NextResponse.json({ media });
  } catch (err) {
    if (err instanceof DuplicateMediaError) {
      return NextResponse.json(
        {
          error: err.message,
          duplicate: true,
          media: {
            id: err.existing.id,
            url: err.existing.url,
            name: err.existing.name,
            mime: err.existing.mime,
            alternativeText: err.existing.alternativeText,
          },
        },
        { status: 409 }
      );
    }
    if (err instanceof RedactionAuthError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    const message = err instanceof Error ? err.message : 'Upload échoué';
    const clientError =
      message === 'Image uniquement' ||
      message === 'Format d’image non reconnu' ||
      message.startsWith('Image trop volumineuse') ||
      message.startsWith('Cette image n’est pas lisible') ||
      message.startsWith('Impossible de préparer cette image') ||
      message.startsWith('Conversion d’image indisponible');
    return NextResponse.json({ error: message }, { status: clientError ? 400 : 500 });
  }
}
