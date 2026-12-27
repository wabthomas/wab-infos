import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  computeTotpCode,
  encodePasskeyPublicKey,
  generateRecoveryCodes,
  generateTotpSecret,
  hashPinCode,
  openPendingTwoFactorToken,
  sealPendingTwoFactorToken,
  verifyPinCode,
  verifyTotpCode,
  verifyWebAuthnAssertionSignature,
} from '../apps/redaction/src/lib/redaction/rh/user-security-crypto.ts';

test('2FA token chiffré (AES-256-GCM) : scellement, ouverture et expiration', () => {
  const secret = 'test-secret-key-2fa-wab-2026';
  const token = sealPendingTwoFactorToken(
    { jwt: 'strapi-jwt-sample', userId: 42, email: 'Thomas@Wab-Infos.com', remember: true },
    secret,
    60_000,
  );
  const opened = openPendingTwoFactorToken(token, secret);
  assert.ok(opened);
  assert.equal(opened.jwt, 'strapi-jwt-sample');
  assert.equal(opened.userId, 42);
  assert.equal(opened.email, 'thomas@wab-infos.com');
  assert.equal(opened.remember, true);

  assert.equal(openPendingTwoFactorToken(token, 'wrong-secret'), null);

  const expired = sealPendingTwoFactorToken(
    { jwt: 'old', userId: 42, email: 'thomas@wab-infos.com', remember: false },
    secret,
    -1000,
  );
  assert.equal(openPendingTwoFactorToken(expired, secret), null);
});

test('Passkey WebAuthn : signature ECDSA P-256 (SPKI ES256) vérifiée cryptographiquement', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const spkiDer = publicKey.export({ format: 'der', type: 'spki' });
  const storedPublicKey = encodePasskeyPublicKey(spkiDer.toString('base64url'), -7);

  const challenge = 'random-challenge-wab-login-123';
  const origin = 'https://app.wab-infos.com';
  const clientDataBuf = Buffer.from(
    JSON.stringify({
      type: 'webauthn.get',
      challenge,
      origin,
    }),
    'utf8',
  );

  const authData = Buffer.alloc(37);
  createHash('sha256').update('app.wab-infos.com').digest().copy(authData, 0);
  authData[32] = 0x05; // UP + UV
  authData.writeUInt32BE(1, 33);

  const signedPayload = Buffer.concat([authData, createHash('sha256').update(clientDataBuf).digest()]);
  const signatureBuf = sign('sha256', signedPayload, { key: privateKey, dsaEncoding: 'der' });

  const ok = verifyWebAuthnAssertionSignature({
    storedPublicKey,
    clientDataJSON: clientDataBuf.toString('base64url'),
    authenticatorData: authData.toString('base64url'),
    signature: signatureBuf.toString('base64url'),
    expectedChallenge: challenge,
    expectedOrigins: [origin],
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.signCount, 1);

  const badChallenge = verifyWebAuthnAssertionSignature({
    storedPublicKey,
    clientDataJSON: clientDataBuf.toString('base64url'),
    authenticatorData: authData.toString('base64url'),
    signature: signatureBuf.toString('base64url'),
    expectedChallenge: 'other-challenge',
    expectedOrigins: [origin],
  });
  assert.equal(badChallenge.ok, false);
});

test('PIN et TOTP : hachage scrypt et vérification RFC 6238', () => {
  const { hash, salt } = hashPinCode('2468');
  assert.equal(verifyPinCode('2468', hash, salt), true);
  assert.equal(verifyPinCode('1357', hash, salt), false);

  const totpSecret = generateTotpSecret();
  const now = Date.now();
  const code = computeTotpCode(totpSecret, now);
  assert.equal(verifyTotpCode(totpSecret, code, 1, now), true);
  assert.equal(verifyTotpCode(totpSecret, '000000', 0, now + 90_000), false);

  const recovery = generateRecoveryCodes(4);
  assert.equal(recovery.plain.length, 4);
  assert.equal(recovery.hashes.length, 4);
});

test('Verrouillage 3 minutes, écran login 2FA/Passkey et logout topbar', async () => {
  const read = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');
  const [lockComp, shell, loginForm, topbar] = await Promise.all([
    read('components/redaction/app-inactivity-lock.tsx'),
    read('components/redaction/redaction-shell.tsx'),
    read('components/redaction/redaction-login-form.tsx'),
    read('components/redaction/rh/my-rh-topbar.tsx'),
  ]);
  assert.match(lockComp, /3 \* 60 \* 1000/);
  assert.match(lockComp, /AndroidBridge\?\.authenticateBiometric/);
  assert.match(lockComp, /\/api\/redaction\/auth\/unlock/);
  assert.match(lockComp, /config\.pinLength/);
  assert.match(lockComp, /isMobileAppClient/);
  assert.match(lockComp, /Option code PIN/);
  assert.match(lockComp, /Utiliser le code PIN/);
  assert.doesNotMatch(lockComp, /Inactivité détectée/);
  assert.match(shell, /<AppInactivityLock \/>/);
  assert.match(shell, /MobileTopbarLogoutButton/);
  assert.match(topbar, /\/api\/redaction\/auth\/logout/);
  assert.match(loginForm, /resetInactivityLockOnLogin/);
  assert.match(loginForm, /\/api\/redaction\/auth\/login\/2fa/);
  assert.match(loginForm, /\/api\/redaction\/auth\/forgot-password/);
  assert.doesNotMatch(loginForm, /\/api\/redaction\/auth\/passkey\/verify/);
  assert.match(loginForm, /Ou se connecter avec/);
});

test('Comptes admin sans fiche RH : accès Sécurité, Fuseau horaire, Cache et Thème par défaut', async () => {
  const read = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');
  const [accountMenuMod, myRhLayout, appThemeApi] = await Promise.all([
    read('lib/redaction/rh/account-menu.ts'),
    read('app/(editor)/mon-rh/layout.tsx'),
    read('app/api/redaction/app-theme/route.ts'),
  ]);
  assert.doesNotMatch(accountMenuMod, /\.\.\.whenGroup\(hasPerson,\s*\{\s*title:\s*'Sécurité et connexion'/);
  assert.match(myRhLayout, /pathname\.startsWith\('\/mon-rh\/parametres'\)/);
  assert.match(appThemeApi, /updateGlobalAppThemeDefaults/);
  assert.match(appThemeApi, /isRedactionSuperAdmin/);
});
