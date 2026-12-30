import { NextRequest, NextResponse } from 'next/server';
import { getEmploiApiBaseUrl, isAllowedEmploiProxyPath } from '@/lib/emploi/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_UPLOAD_BYTES = 7 * 1024 * 1024; // 7 Mo (CV 5 Mo + champs multipart)
const MEDIA_CACHE_MAX_ENTRIES = 120;
const MEDIA_CACHE_MAX_BYTES = 650_000;
const MEDIA_CACHE_TTL_MS = 10 * 60 * 1000;

interface CachedMediaPayload {
  bytes: ArrayBuffer;
  contentType: string;
  disposition: string | null;
  expiresAt: number;
}

const mediaResponseCache = new Map<string, CachedMediaPayload>();

function isCacheablePublicGet(method: string, segments: string[]): {
  cacheable: boolean;
  isMedia: boolean;
  revalidateSec: number;
  cacheControl: string;
} {
  if (method !== 'GET') {
    return {
      cacheable: false,
      isMedia: false,
      revalidateSec: 0,
      cacheControl: 'private, no-store',
    };
  }
  const isMedia = segments.length === 2 && segments[0] === 'media';
  if (isMedia) {
    return {
      cacheable: true,
      isMedia: true,
      revalidateSec: 3600,
      cacheControl: 'public, max-age=604800, s-maxage=604800, immutable',
    };
  }
  if (segments[0] === 'job-applications' || segments[0] === 'job-alerts') {
    return {
      cacheable: false,
      isMedia: false,
      revalidateSec: 0,
      cacheControl: 'private, no-store',
    };
  }
  const isLong =
    segments[0] === 'jobs' &&
    (segments[1] === 'categories' || segments[1] === 'salary-index');
  return {
    cacheable: true,
    isMedia: false,
    revalidateSec: isLong ? 300 : 60,
    cacheControl: isLong
      ? 'public, max-age=120, s-maxage=300, stale-while-revalidate=900'
      : 'public, max-age=30, s-maxage=60, stale-while-revalidate=300',
  };
}

async function proxyEmploiRequest(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const segments = Array.isArray(path) ? path : [];

  if (!isAllowedEmploiProxyPath(request.method, segments)) {
    return NextResponse.json(
      { message: 'Ressource emploi introuvable.' },
      { status: 404, headers: { 'Cache-Control': 'private, no-store' } }
    );
  }

  const incomingUrl = new URL(request.url);
  const policy = isCacheablePublicGet(request.method, segments);

  if (policy.isMedia) {
    const mediaKey = `${segments[1]}|${incomingUrl.search}`;
    const cached = mediaResponseCache.get(mediaKey);
    if (cached && cached.expiresAt > Date.now()) {
      mediaResponseCache.delete(mediaKey);
      mediaResponseCache.set(mediaKey, cached);
      const hitHeaders: Record<string, string> = {
        'Content-Type': cached.contentType,
        'Cache-Control': policy.cacheControl,
        'X-Content-Type-Options': 'nosniff',
        'X-Emploi-Media-Cache': 'HIT',
      };
      if (cached.disposition) hitHeaders['Content-Disposition'] = cached.disposition;
      return new NextResponse(cached.bytes.slice(0), { status: 200, headers: hitHeaders });
    }
    if (cached) mediaResponseCache.delete(mediaKey);
  }

  const targetUrl = new URL(
    `${getEmploiApiBaseUrl()}/${segments.map((s) => encodeURIComponent(s)).join('/')}`
  );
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
        { status: 413, headers: { 'Cache-Control': 'private, no-store' } }
      );
    }

    if (contentType.toLowerCase().includes('multipart/form-data')) {
      const buffer = await request.arrayBuffer();
      if (buffer.byteLength > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { message: 'Fichier ou requête trop volumineux (7 Mo maximum).' },
          { status: 413, headers: { 'Cache-Control': 'private, no-store' } }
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

  try {
    const upstream = await fetch(targetUrl.toString(), {
      method: request.method,
      headers,
      body,
      ...(policy.cacheable && !policy.isMedia
        ? { next: { revalidate: policy.revalidateSec } }
        : { cache: 'no-store' }),
      signal: AbortSignal.timeout(policy.isMedia ? 20_000 : 15_000),
    });

    const responseType =
      upstream.headers.get('content-type') || 'application/json; charset=utf-8';
    const payload = await upstream.arrayBuffer();
    const disp = upstream.headers.get('content-disposition');

    if (
      policy.isMedia &&
      upstream.ok &&
      payload.byteLength > 0 &&
      payload.byteLength <= MEDIA_CACHE_MAX_BYTES
    ) {
      const mediaKey = `${segments[1]}|${incomingUrl.search}`;
      if (mediaResponseCache.size >= MEDIA_CACHE_MAX_ENTRIES) {
        const oldest = mediaResponseCache.keys().next().value;
        if (oldest !== undefined) mediaResponseCache.delete(oldest);
      }
      mediaResponseCache.set(mediaKey, {
        bytes: payload.slice(0),
        contentType: responseType,
        disposition: disp,
        expiresAt: Date.now() + MEDIA_CACHE_TTL_MS,
      });
    }

    const outHeaders: Record<string, string> = {
      'Content-Type': responseType,
      'Cache-Control': upstream.ok ? policy.cacheControl : 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    };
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
