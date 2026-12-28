import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');

test('connexion rédaction : en-tête Dolphy courbe mobile, formulaire agrandi, remontée clavier et MAJ APK', async () => {
  const form = await src('components/redaction/redaction-login-form.tsx');
  const banner = await src('components/pwa/pwa-install-banner.tsx');

  assert.match(form, /relative flex h-\[100dvh\] flex-col overflow-hidden overscroll-none bg-card/, 'page statique non scrollable mobile et desktop');
  assert.match(form, /html\.style\.overflow = 'hidden'/, 'verrouille le défilement global sur /login');
  assert.match(form, /LOGIN_HERO = 'wab-hero-gradient bg-gradient-to-br from-\[#c41e3a\] via-\[#7f1d3a\] to-\[#1d3557\]'/, 'thème actif + fallback rouge → bordeaux → bleu nuit');
  assert.match(form, /viewBox="0 0 375 76"[\s\S]*M0,26 C85,84 210,74 375,6 L375,76 L0,76 Z/, 'vague courbe SVG style Dolphy sous le logo mobile');
  assert.match(form, /useEditorKeyboardInset\(true\)/, 'écoute la hauteur clavier dans l’APK');
  assert.match(form, /keyboardOpen \? \{ paddingBottom: `\$\{keyboardInset \+ 12\}px` \} : undefined/, 'remonte le formulaire au-dessus du clavier APK');
  assert.match(form, /h-\[3\.25rem\]/, 'champs agrandis sur mobile');
  assert.match(form, /h-12 w-full items-center justify-center gap-2 rounded-full wab-hero-gradient text-sm font-semibold text-white shadow-lg shadow-primary\/25/, 'bouton pilule agrandi sur mobile');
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
