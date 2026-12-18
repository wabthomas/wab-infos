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

test('anti-spoofing IP (X-Forwarded-For) et vérification temps constant des secrets internes', async (t) => {
  const mod = await serverModule('../apps/redaction/src/lib/redaction/security/rate-limit.ts');
  if (!mod) {
    t.skip('module serveur : relancer avec --conditions=react-server');
    return;
  }
  const { clientAddressFromHeaders, hasValidInternalSecret } = mod;

  const spoofedWithCf = new Headers({
    'x-forwarded-for': '1.2.3.4, 198.51.100.20',
    'cf-connecting-ip': '203.0.113.45',
  });
  assert.equal(clientAddressFromHeaders(spoofedWithCf), '203.0.113.45', 'CF-Connecting-IP prime sur X-Forwarded-For');

  const spoofedMultiHop = new Headers({
    'x-forwarded-for': '9.9.9.9, 198.51.100.77',
  });
  assert.equal(clientAddressFromHeaders(spoofedMultiHop), '198.51.100.77', 'prend le dernier saut proxy fiable, pas la tête falsifiable');

  const invalidIp = new Headers({ 'cf-connecting-ip': 'evil;drop table' });
  assert.equal(clientAddressFromHeaders(invalidIp), 'unknown', 'en-tête IP malformé rejeté');

  assert.equal(hasValidInternalSecret('short', 'short'), false, 'secret trop court refusé');
  assert.equal(hasValidInternalSecret('', 'secret-super-long-de-test-123456'), false);
  assert.equal(
    hasValidInternalSecret('secret-super-long-de-test-123456', 'secret-super-long-de-test-123456'),
    true,
  );
  assert.equal(
    hasValidInternalSecret('secret-super-long-de-test-123457', 'secret-super-long-de-test-123456'),
    false,
  );
});

test('apps/web : aucun secret par défaut en dur, anti-brute-force admin-login et en-têtes durcis', async () => {
  const pushCfg = await readFile(new URL('../apps/web/src/lib/push/config.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(pushCfg, /change-me-revalidation-secret/, 'plus de secret par défaut en dur');

  const adminLogin = await readFile(new URL('../apps/web/src/app/api/auth/admin-login/route.ts', import.meta.url), 'utf8');
  assert.match(adminLogin, /checkRateLimit/, 'limitation anti-brute-force sur admin-login');
  assert.match(adminLogin, /status: 429/);

  const views = await readFile(new URL('../apps/web/src/app/api/articles/[documentId]/views/route.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(views, /revalidatePath\('\/'\)/, 'plus de purge ISR globale non authentifiée sur views');

  const webConfig = await readFile(new URL('../apps/web/next.config.ts', import.meta.url), 'utf8');
  assert.match(webConfig, /poweredByHeader: false/);
  assert.match(webConfig, /Permissions-Policy/);
  assert.match(webConfig, /source: '\/api\/\(\.\*\)'[\s\S]*Cache-Control', value: 'private, no-store'/);

  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  try {
    await db.exec(await readFile(new URL('../docs/sql/rh-initial.sql', import.meta.url), 'utf8'));
    await db.exec(await readFile(new URL('../docs/sql/rh-security-rate-limits.sql', import.meta.url), 'utf8'));
    await db.query(
      `INSERT INTO redaction_rh.auth_rate_limits (bucket_key, attempts, reset_at) VALUES ('k1', 1, now() + interval '10 minutes')`,
    );
    const res = await db.query(`SELECT attempts FROM redaction_rh.auth_rate_limits WHERE bucket_key = 'k1'`);
    assert.equal(res.rows[0].attempts, 1);
  } finally {
    await db.close();
  }
});
