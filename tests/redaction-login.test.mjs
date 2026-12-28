import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');

test('connexion rédaction : plein écran edge-to-edge, statique mobile/desktop, style Dolphy et MAJ APK', async () => {
  const form = await src('components/redaction/redaction-login-form.tsx');
  const banner = await src('components/pwa/pwa-install-banner.tsx');

  assert.match(form, /relative flex h-\[100dvh\] flex-col overflow-hidden overscroll-none \$\{LOGIN_HERO\}/, 'page statique non scrollable mobile et desktop');
  assert.match(form, /html\.style\.overflow = 'hidden'/, 'verrouille le défilement global sur /login');
  assert.match(form, /LOGIN_HERO = 'wab-hero-gradient bg-gradient-to-br from-\[#c41e3a\] via-\[#7f1d3a\] to-\[#1d3557\]'/, 'thème actif + fallback rouge → bordeaux → bleu nuit');
  assert.match(form, /wab-hero-gradient text-sm font-semibold text-white shadow-lg shadow-primary\/25/, 'bouton principal suit le thème actif');
  assert.match(form, /mt-auto flex flex-none flex-col rounded-t-\[2rem\] bg-card/, 'feuille mobile calée en bas sans vide');
  assert.match(form, /sm:max-w-\[24rem\]/, 'carte compacte centrée sur desktop');
  assert.match(form, /-top-2 left-3 bg-card px-1\.5 text-\[10px\] font-semibold uppercase/, 'champs style Dolphy avec label posé sur la bordure');
  assert.match(form, /setEdgeToEdge\?\.\(true\)/, 'active le mode plein écran natif APK sous la barre de notifications');
  assert.match(form, /mounted && inNativeApp && apkUpdateAvailable[\s\S]*wab-open-apk-update[\s\S]*Mise à jour disponible/, 'bouton Mise à jour disponible dans APK si MAJ');
  assert.match(form, /mounted && !inNativeApp[\s\S]*aria-label="Télécharger l'application Android \(APK\)"[\s\S]*sm:hidden/, 'icône téléchargement APK uniquement dans le navigateur mobile');
  assert.match(form, /<div className="hidden sm:block">\s*<ThemeToggle tone="inverse" \/>\s*<\/div>/, 'bascule thème conservée sur desktop');
  assert.match(form, /<div className="hidden sm:block">\s*<PwaInstallBanner variant="redaction" placement="fixed" \/>\s*<\/div>/, 'bandeau de téléchargement flottant sur desktop');
  assert.match(banner, /placement === 'fixed'\s*\?\s*'fixed bottom-4 right-4 z-40/, 'support du mode flottant fixed dans PwaInstallBanner');
  assert.doesNotMatch(form, /lg:grid lg:grid-cols-\[minmax/, 'plus de mise en page à deux colonnes');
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
  assert.match(form, /Google/);
  assert.match(form, /FlaticonWhatsAppIcon/);
  assert.match(form, /WAB Rédaction/);
  assert.doesNotMatch(form, /Passkey/);
  assert.doesNotMatch(form, /Retour au site/);
  assert.doesNotMatch(form, /l’admin CMS/);
  assert.match(form, /PwaInstallBanner variant="redaction" placement="fixed"/);
});

test('logo de la rédaction : variante mono blanche, couleur par défaut', async () => {
  const logo = await src('components/brand/site-logo.tsx');
  assert.match(logo, /variant = 'color'/);
  assert.match(logo, /mono: \{ src: '\/logo-dark\.png'/);
  assert.match(logo, /color: \{ src: '\/logo\.png'/);
});
