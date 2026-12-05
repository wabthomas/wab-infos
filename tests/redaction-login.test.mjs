import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');

test('connexion rédaction : panneau de marque desktop, carte de formulaire et bandeau mobile', async () => {
  const form = await src('components/redaction/redaction-login-form.tsx');

  assert.match(form, /lg:grid lg:grid-cols-\[minmax\(0,1fr\)_minmax\(0,1\.05fr\)\]/, 'deux colonnes sur desktop');
  assert.match(form, /relative hidden overflow-hidden text-white lg:flex lg:flex-col lg:justify-between/, 'panneau de marque masqué sous lg');
  assert.match(form, /Votre rédaction, à portée de main\./);
  assert.match(form, /bg-gradient-to-br from-\[#c41e3a\] via-\[#7f1d3a\] to-\[#1d3557\]/, 'dégradé de la charte, bordeaux compris');
  assert.match(form, /<SiteLogo variant="mono"/, 'logo blanc sur fond sombre');
  assert.match(form, /relative overflow-hidden rounded-b-\[2rem\][^`]*lg:hidden/, 'bandeau mobile avec la même marque');
  assert.match(form, /-mt-10 px-5 lg:mt-0|lg:mt-0/, 'la carte chevauche le bandeau sur mobile');
  assert.match(form, /<ThemeToggle tone="inverse" \/>/, 'bascule de thème lisible sur le dégradé');
  assert.match(form, /max-w-\[26\.5rem\] rounded-3xl/, 'largeur de lecture confortable');
});

test('connexion rédaction : le formulaire garde ses fonctions (e-mail, mot de passe, Google, PWA)', async () => {
  const form = await src('components/redaction/redaction-login-form.tsx');

  assert.match(form, /id="identifier"/);
  assert.match(form, /autoComplete="email"/);
  assert.match(form, /id="password"/);
  assert.match(form, /autoComplete="current-password"/);
  assert.match(form, /aria-label=\{showPassword \? 'Masquer le mot de passe' : 'Afficher le mot de passe'\}/);
  assert.match(form, /Continuer avec Google/);
  assert.match(form, /PwaInstallBanner variant="redaction" placement="inline"/);
  assert.match(form, /Retour au site/);
  assert.match(form, /Mot de passe oublié \? Contactez un administrateur\./);
  assert.match(form, /role="alert"/);
});

test('logo de la rédaction : variante mono blanche, couleur par défaut', async () => {
  const logo = await src('components/brand/site-logo.tsx');
  assert.match(logo, /variant = 'color'/);
  assert.match(logo, /mono: \{ src: '\/logo-dark\.png'/);
  assert.match(logo, /color: \{ src: '\/logo\.png'/);
});
