import 'server-only';
import dns from 'node:dns';
import fs from 'node:fs';

const LOOPBACK_IP = '127.0.0.1';

declare global {
  // eslint-disable-next-line no-var
  var __wabStrapiLoopbackInstalled: boolean | undefined;
}

function resolveConfiguredStrapiHost(): string | null {
  const raw = (process.env.STRAPI_URL || process.env.NEXT_PUBLIC_STRAPI_URL || '').trim();
  if (!raw) return null;
  try {
    const host = new URL(raw).hostname.toLowerCase();
    if (!host || host === 'localhost' || host === '127.0.0.1' || host === '::1') return null;
    return host;
  } catch {
    return null;
  }
}

function shouldEnableLoopback(): boolean {
  if (process.env.STRAPI_LOOPBACK_127 === '0' || process.env.STRAPI_LOOPBACK_127 === 'false') {
    return false;
  }
  if (process.env.STRAPI_LOOPBACK_127 === '1' || process.env.STRAPI_LOOPBACK_127 === 'true') {
    return true;
  }
  if (process.env.NODE_ENV !== 'production') return false;
  if (process.env.PASSENGER_APP_ENV) return true;
  try {
    return fs.existsSync('/home/anvvbzrr');
  } catch {
    return false;
  }
}

/**
 * Sur N0C (nodels64-eu), les appels HTTPS sortants depuis le serveur vers son propre
 * domaine Strapi (cms.app.wab-infos.com) subissent un ECONNRESET / SSL_ERROR_SYSCALL
 * (hairpin NAT / LiteSpeed). En résolvant ce host localement vers 127.0.0.1, le TLS
 * SNI reste intact (cms.app.wab-infos.com) et les appels Strapi passent sans blocage.
 */
export function ensureStrapiLoopback(): void {
  if (globalThis.__wabStrapiLoopbackInstalled) return;
  if (!shouldEnableLoopback()) return;

  const strapiHost = resolveConfiguredStrapiHost();
  if (!strapiHost) return;

  globalThis.__wabStrapiLoopbackInstalled = true;
  const origLookup = dns.lookup;

  dns.lookup = function patchedLookup(
    this: unknown,
    hostname: string,
    optionsOrCallback: unknown,
    maybeCallback?: unknown,
  ) {
    let options: dns.LookupOptions = {};
    let callback: (...args: unknown[]) => void;

    if (typeof optionsOrCallback === 'function') {
      callback = optionsOrCallback as (...args: unknown[]) => void;
    } else {
      if (typeof optionsOrCallback === 'number') {
        options = { family: optionsOrCallback };
      } else if (optionsOrCallback && typeof optionsOrCallback === 'object') {
        options = optionsOrCallback as dns.LookupOptions;
      }
      callback = maybeCallback as (...args: unknown[]) => void;
    }

    if (typeof hostname === 'string' && hostname.toLowerCase() === strapiHost) {
      if (options.all) {
        process.nextTick(() => callback(null, [{ address: LOOPBACK_IP, family: 4 }]));
        return;
      }
      process.nextTick(() => callback(null, LOOPBACK_IP, 4));
      return;
    }

    return (origLookup as (...args: unknown[]) => void).call(
      this,
      hostname,
      optionsOrCallback,
      maybeCallback,
    );
  } as typeof dns.lookup;
}
