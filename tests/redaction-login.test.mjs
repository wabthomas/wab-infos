import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');

test('connexion rédaction : page entière au dégradé de la charte, feuille mobile Jobsly et carte centrée desktop', async () => {
  const form = await src('components/redaction/redaction-login-form.tsx');

  assert.match(form, /relative flex min-h-\[100dvh\] flex-col overflow-hidden \$\{LOGIN_HERO\}/, 'le dégradé remplit la page');
  assert.match(form, /LOGIN_HERO = 'wab-hero-gradient bg-gradient-to-br from-\[#c41e3a\] via-\[#7f1d3a\] to-\[#1d3557\]'/, 'thème actif + fallback rouge → bordeaux → bleu nuit');
  assert.match(form, /wab-hero-gradient text-sm font-semibold text-white shadow-lg shadow-primary\/25/, 'bouton principal suit le thème actif');
  assert.match(form, /rounded-t-\[2rem\] bg-card/, 'feuille mobile plein écran style Jobsly');
  assert.match(form, /sm:max-w-\[28rem\]/, 'carte centrée sur desktop');
  assert.doesNotMatch(form, /lg:grid lg:grid-cols-\[minmax/, 'plus de mise en page à deux colonnes');
  assert.doesNotMatch(form, /lg:hidden|hidden overflow-hidden text-white lg:flex|rounded-b-\[2rem\]/, 'plus de bandeau séparé ni de panneau conditionnel');
});

test('connexion rédaction : page sans commentaires de code', async () => {
  const form = await src('components/redaction/redaction-login-form.tsx');
  const logo = await src('components/brand/site-logo.tsx');
  for (const [name, text] of [['formulaire', form], ['logo', logo]]) {
    assert.doesNotMatch(text, /^\s*\/\//m, `${name} : pas de commentaire de ligne`);
    assert.doesNotMatch(text, /\/\*/, `${name} : pas de bloc de commentaire`);
  }
});

test('connexion rédaction : le formulaire garde ses fonctions (e-mail, mot de passe, Google, WhatsApp, mot de passe oublié, PWA)', async () => {
  const form = await src('components/redaction/redaction-login-form.tsx');

  assert.match(form, /Bon retour !/);
  assert.match(form, /Connectez-vous dans votre Espace\./);
  assert.match(form, /Se connecter/);
  assert.match(form, /id="identifier"/);
  assert.match(form, /autoComplete="email"/);
  assert.match(form, /id="password"/);
  assert.match(form, /autoComplete="current-password"/);
  assert.match(form, /aria-label=\{showPassword \? 'Masquer le mot de passe' : 'Afficher le mot de passe'\}/);
  assert.match(form, /Mot de passe oublié \?/);
  assert.match(form, /Continuer avec Google/);
  assert.match(form, /FlaticonWhatsAppIcon/);
  assert.match(form, /WAB Rédaction/);
  assert.doesNotMatch(form, /Passkey/);
  assert.doesNotMatch(form, /Retour au site/);
  assert.doesNotMatch(form, /l’admin CMS/);
  assert.match(form, /PwaInstallBanner variant="redaction" placement="inline"/);
});

test('logo de la rédaction : variante mono blanche, couleur par défaut', async () => {
  const logo = await src('components/brand/site-logo.tsx');
  assert.match(logo, /variant = 'color'/);
  assert.match(logo, /mono: \{ src: '\/logo-dark\.png'/);
  assert.match(logo, /color: \{ src: '\/logo\.png'/);
});
