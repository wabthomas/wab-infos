import { REDACTION_COOKIE, REDACTION_REMEMBER_COOKIE } from './config';

export function isHttpsRequest(proto: string | null): boolean {
  if (proto) {
    return proto.split(',')[0].trim() === 'https';
  }
  const publicUrl =
    process.env.NEXT_PUBLIC_REDACTION_URL || process.env.REDACTION_APP_URL || '';
  return publicUrl.startsWith('https://');
}

export function redactionCookieBasePath(publicUrl: string): string {
  try {
    const pathname = new URL(publicUrl).pathname.replace(/\/$/, '');
    if (pathname && pathname !== '/') return pathname;
  } catch {
    return '';
  }
  return '';
}

function basePathFromPublicUrl(): string {
  return redactionCookieBasePath(
    process.env.NEXT_PUBLIC_REDACTION_URL || process.env.REDACTION_APP_URL || ''
  );
}

function basePathFromRequest(requestUrl?: string): string {
  if (!requestUrl) return '';
  try {
    const { pathname } = new URL(requestUrl);
    const marker = '/api/';
    const index = pathname.indexOf(marker);
    return index > 0 ? pathname.slice(0, index) : '';
  } catch {
    return '';
  }
}

export function redactionDeploymentBasePath(requestUrl?: string): string {
  return basePathFromRequest(requestUrl) || basePathFromPublicUrl();
}

export function redactionCookieSecure(proto: string | null): boolean {
  if (process.env.NODE_ENV !== 'production') return false;
  return isHttpsRequest(proto);
}

/**
 * Un cookie `__Host-` impose Secure, Path=/ et l'absence de Domain : uniquement
 * possible quand l'application est servie à la racine du domaine. Sous `/redaction`
 * on garde le Path du déploiement pour ne pas casser la session existante.
 */
export function redactionCookieName(
  name: string,
  options: { secure: boolean; path: string }
): string {
  return options.secure && options.path === '/' ? `__Host-${name}` : name;
}

export function redactionCookieOptions(maxAge: number, proto: string | null, requestUrl?: string) {
  const path = redactionDeploymentBasePath(requestUrl) || '/';
  const secure = redactionCookieSecure(proto);
  const production = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure,
    sameSite: (production ? 'strict' : 'lax') as 'strict' | 'lax',
    path,
    maxAge,
  };
}

export function redactionSessionCookieNames(
  maxAge: number,
  proto: string | null,
  requestUrl?: string
) {
  const options = redactionCookieOptions(maxAge, proto, requestUrl);
  return {
    options,
    tokenName: redactionCookieName(REDACTION_COOKIE, options),
    rememberName: redactionCookieName(REDACTION_REMEMBER_COOKIE, options),
  };
}
