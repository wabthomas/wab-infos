import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isAllowedRedactionOrigin } from '../packages/shared/src/redaction-public-url.ts';
import { isAllowedRhOrigin } from '../apps/redaction/src/lib/redaction/rh/security.ts';

const src = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');

test('origines Google : localhost accepté en développement seulement', () => {
  assert.equal(isAllowedRedactionOrigin('https://app.wab-infos.com'), true);
  assert.equal(isAllowedRedactionOrigin('http://localhost:3001'), false, 'localhost refusé en production');
  assert.equal(isAllowedRedactionOrigin('http://127.0.0.1:3001'), false, '127.0.0.1 refusé en production');
  assert.equal(isAllowedRedactionOrigin('http://localhost:3001', true), true, 'autorisé en développement');
  assert.equal(isAllowedRedactionOrigin('https://evil.example', true), false, 'domaine externe toujours refusé');
  assert.equal(isAllowedRedactionOrigin('null'), false);
});

test('origines RH : domaine, proxy de développement et refus des domaines externes', () => {
  const configured = 'https://app.wab-infos.com,https://redaction.app.wab-infos.com';
  const url = 'https://app.wab-infos.com/api/redaction/rh/retraits';
  assert.equal(isAllowedRhOrigin('https://app.wab-infos.com', configured, url, false), true);
  assert.equal(isAllowedRhOrigin('https://evil.example', configured, url, true), false);
  assert.equal(isAllowedRhOrigin(null, configured, url, true), false);
  assert.equal(isAllowedRhOrigin('null', configured, url, true), false);
  assert.equal(isAllowedRhOrigin('http://localhost:3001', configured, 'http://localhost:3001/api/x', true), true);
  assert.equal(isAllowedRhOrigin('http://localhost:3001', configured, 'https://app.wab-infos.com/api/x', false), false);
});

const serverModule = async (path) => {
  try {
    return await import(path);
  } catch {
    return null;
  }
};

test('limitation de tentatives : fenêtre glissante par clé et réinitialisation', async (t) => {
  const mod = await serverModule('../apps/redaction/src/lib/redaction/security/rate-limit.ts');
  if (!mod) {
    t.skip('module serveur : relancer avec --conditions=react-server');
    return;
  }
  const { checkRateLimit, resetRateLimit } = mod;
  const key = 'test:login:example';
  resetRateLimit(key);
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    assert.equal(checkRateLimit(key, 3, 60_000).allowed, true, `tentative ${attempt}`);
  }
  const blocked = checkRateLimit(key, 3, 60_000);
  assert.equal(blocked.allowed, false, 'quatrième tentative bloquée');
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSeconds > 0);
  resetRateLimit(key);
  assert.equal(checkRateLimit(key, 3, 60_000).allowed, true, 'réinitialisation après succès');
});

test('cookies de session : noms __Host-, SameSite strict et chemin de déploiement', async (t) => {
  const mod = await serverModule('../apps/redaction/src/lib/redaction/cookie-options.ts');
  const { redactionSessionCookieNames, redactionDeploymentBasePath } = mod ?? {};
  if (!redactionSessionCookieNames) {
    t.skip('module serveur : relancer avec --conditions=react-server');
    return;
  }
  const original = process.env.NODE_ENV;

  process.env.NODE_ENV = 'production';
  const root = redactionSessionCookieNames(3600, 'https', 'https://app.wab-infos.com/api/redaction/auth/login');
  assert.equal(root.tokenName, '__Host-redaction_jwt');
  assert.equal(root.rememberName, '__Host-redaction_remember');
  assert.equal(root.options.secure, true);
  assert.equal(root.options.sameSite, 'strict');
  assert.equal(root.options.httpOnly, true);
  assert.equal(root.options.path, '/');

  const nested = redactionSessionCookieNames(3600, 'https', 'https://wab-infos.com/redaction/api/redaction/auth/login');
  assert.equal(nested.tokenName, 'redaction_jwt', 'pas de __Host- sous /redaction');
  assert.equal(nested.options.path, '/redaction', 'cookie limité au chemin du déploiement');

  process.env.NODE_ENV = 'development';
  const dev = redactionSessionCookieNames(3600, 'http', 'http://127.0.0.1:3001/api/redaction/auth/login');
  assert.equal(dev.options.secure, false);
  assert.equal(dev.options.sameSite, 'lax', 'lax en développement pour ne pas casser la navigation locale');

  process.env.NODE_ENV = original;
  assert.equal(redactionDeploymentBasePath('https://wab-infos.com/redaction/api/x'), '/redaction');
  assert.equal(redactionDeploymentBasePath('https://app.wab-infos.com/api/x'), '');
});

test('connexion : limitation par compte et par adresse, session posée via le module partagé', async () => {
  const route = await src('app/api/redaction/auth/login/route.ts');
  assert.match(route, /checkRateLimit\(`login:addr:\$\{address\}`, MAX_ATTEMPTS_PER_ADDRESS, WINDOW_MS\)/);
  assert.match(route, /checkRateLimit\(accountKey, MAX_ATTEMPTS_PER_ACCOUNT, WINDOW_MS\)/);
  assert.match(route, /status: 429/);
  assert.match(route, /resetRateLimit\(accountKey\)/, 'compteur remis à zéro après connexion réussie');
  assert.match(route, /sessionCookies\(jwt, remember, maxAge, proto, request\.url\)/);
  assert.doesNotMatch(route, /jar\.set\(REDACTION_COOKIE, jwt, cookieOptions\)/, 'plus de cookie écrit en direct');
});

test('déconnexion : supprime les deux variantes de cookie', async () => {
  const route = await src('app/api/redaction/auth/logout/route.ts');
  assert.match(route, /`__Host-\$\{REDACTION_COOKIE\}`/);
  assert.match(route, /`__Host-\$\{REDACTION_REMEMBER_COOKIE\}`/);
});

test('en-têtes HTTP : CSP, anti-clickjacking, HSTS, permissions et absence de X-Powered-By', async () => {
  const config = await readFile(new URL('../apps/redaction/next.config.ts', import.meta.url), 'utf8');
  assert.match(config, /poweredByHeader: false/);
  for (const header of [
    'X-Content-Type-Options',
    'X-Frame-Options',
    'Referrer-Policy',
    'Permissions-Policy',
    'Strict-Transport-Security',
    'Content-Security-Policy',
  ]) {
    assert.match(config, new RegExp(header), header);
  }
  assert.match(config, /frame-ancestors 'none'/);
  assert.match(config, /object-src 'none'/);
  assert.match(config, /base-uri 'self'/);
  assert.match(config, /form-action 'self'/);
  assert.match(config, /source: '\/api\/\(\.\*\)'[\s\S]*Cache-Control', value: 'private, no-store'/);
});
