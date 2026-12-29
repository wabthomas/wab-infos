import { NextRequest, NextResponse } from 'next/server';
import { getEmploiApiBaseUrl, isAllowedEmploiProxyPath } from '@/lib/emploi/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_UPLOAD_BYTES = 7 * 1024 * 1024; // 7 Mo (CV 5 Mo + champs multipart)

async function proxyEmploiRequest(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const segments = Array.isArray(path) ? path : [];

  if (!isAllowedEmploiProxyPath(request.method, segments)) {
    return NextResponse.json(
      { message: 'Ressource emploi introuvable.' },
      { status: 404 }
    );
  }

  const targetUrl = new URL(
    `${getEmploiApiBaseUrl()}/${segments.map((s) => encodeURIComponent(s)).join('/')}`
  );
  const incomingUrl = new URL(request.url);
  targetUrl.search = incomingUrl.search;

  const headers = new Headers();
  headers.set('Accept', request.headers.get('accept') || 'application/json');
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) headers.set('x-forwarded-for', forwardedFor);
  const userAgent = request.headers.get('user-agent');
  if (userAgent) headers.set('user-agent', userAgent);

  let body: BodyInit | undefined;

  if (request.method === 'POST') {
    const contentType = request.headers.get('content-type') || '';
    const declaredLength = Number(request.headers.get('content-length') || '0');
    if (Number.isFinite(declaredLength) && declaredLength > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { message: 'Fichier ou requête trop volumineux (7 Mo maximum).' },
        { status: 413 }
      );
    }

    if (contentType.toLowerCase().includes('multipart/form-data')) {
      const buffer = await request.arrayBuffer();
      if (buffer.byteLength > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { message: 'Fichier ou requête trop volumineux (7 Mo maximum).' },
          { status: 413 }
        );
      }
      headers.set('Content-Type', contentType);
      body = buffer;
    } else {
      headers.set('Content-Type', 'application/json');
      const rawText = await request.text();
      body = rawText || '{}';
    }
  }

  const isMedia = request.method === 'GET' && segments[0] === 'media';

  try {
    const upstream = await fetch(targetUrl.toString(), {
      method: request.method,
      headers,
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(isMedia ? 20_000 : 15_000),
    });

    const responseType =
      upstream.headers.get('content-type') || 'application/json; charset=utf-8';
    const payload = await upstream.arrayBuffer();
    const outHeaders: Record<string, string> = {
      'Content-Type': responseType,
      'Cache-Control':
        isMedia && upstream.ok ? 'public, max-age=86400, immutable' : 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    const disp = upstream.headers.get('content-disposition');
    if (disp) outHeaders['Content-Disposition'] = disp;

    return new NextResponse(payload, {
      status: upstream.status,
      headers: outHeaders,
    });
  } catch {
    return NextResponse.json(
      { message: 'Le portail emploi est momentanément indisponible.' },
      { status: 503, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyEmploiRequest(request, context);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyEmploiRequest(request, context);
}
