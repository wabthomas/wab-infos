import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { RH_GRADIENT_BAR } from '../apps/redaction/src/lib/redaction/rh/brand.ts';

const src = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');

test('barre basse éditoriale : capsule flottante au dégradé de la charte, sans onglet E-mails', async () => {
  const shell = await src('components/redaction/redaction-shell.tsx');
  // L'onglet E-mails a quitté la barre basse : la newsletter vit dans Réglages.
  assert.doesNotMatch(shell, /label="E-mails"/);
  // La barre éditoriale réutilise la capsule flottante RH et s’adapte dynamiquement au thème actif.
  assert.match(shell, /EDITORIAL_NAV_BAR = 'wab-hero-gradient mx-auto flex w-full max-w-\[21\.5rem\] items-center gap-1 rounded-\[50px\]/);
  // Position flottante unique pour tous les écrans (plus de barre plaque au bas de l'écran).
  assert.match(shell, /redaction-mobile-nav fixed z-40 lg:hidden \$\{rhBarHidden \? 'hidden' : ''\} \$\{RH_FLOATING_NAV_POSITION\}/);
  assert.match(shell, /floatingNav \? RH_FLOATING_NAV_BAR : EDITORIAL_NAV_BAR/);
  // Onglets actifs clairs sur le dégradé ; badges cerclés de blanc pour rester lisibles.
  assert.match(shell, /bg-white\/20 text-white shadow-sm/);
  assert.match(shell, /gradient && 'ring-2 ring-white\/85'/);
  // Boutons flottants éditoriaux repositionnés au-dessus de la barre flottante.
  assert.match(shell, /bottom-\[calc\(6\.25rem\+env\(safe-area-inset-bottom\)\)\] right-4 z-50 flex h-14 w-14/);
});

test('onglet Profil de la barre basse : photo du compte comme « Vous » côté RH', async () => {
  const shell = await src('components/redaction/redaction-shell.tsx');
  assert.match(shell, /href: '\/profil', label: 'Profil', icon: User, avatar: true/);
  // La photo est transmise à l'onglet : photo RH si liée, sinon avatar auteur.
  assert.match(shell, /avatarSrc=\{item\.avatar \? accountPhoto \|\| undefined : undefined\}/);
  assert.match(shell, /const accountPhoto = rhPhoto \|\| avatarUrl \|\| ''/);
});

test('Réglages : entrée E-mails vers la newsletter', async () => {
  const page = await src('app/(editor)/parametres/page.tsx');
  assert.match(page, /<h2[^>]*>E-mails<\/h2>/);
  assert.match(page, /href="\/newsletter"/);
  assert.match(page, /Newsletter &amp; e-mails/);
});

test('Profil mobile : écran aligné sur « Mon compte » RH (top header, thème repliable, logout topbar)', async () => {
  const [page, shell, themeToggle] = await Promise.all([
    src('app/(editor)/profil/page.tsx'),
    src('components/redaction/redaction-shell.tsx'),
    src('components/redaction/profile-theme-toggle.tsx'),
  ]);
  // Carte d'identité avec raccourci d'édition (photo ou initiales, badge rôle).
  assert.match(page, /href="\/profil\/modifier"/);
  assert.match(page, /rounded-3xl border border-border bg-card p-5 shadow-sm/);
  // Groupes rubriqués avec pastilles pastel, comme « Mon compte » côté RH.
  assert.match(page, /AccountSection title="Rédaction"/);
  assert.match(page, /AccountSection title="Mon espace"/);
  assert.match(page, /bg-blue-500\/10 text-blue-700/);
  assert.doesNotMatch(page, /StatTile/);
  assert.match(page, /<div id="notifications"[^>]*><ProfilePushSettings \/>/);
  // Déconnexion déplacée dans la topbar Profil + Thème & apparence en toggle repliable + Paramètres du site sans bouton flottant.
  assert.doesNotMatch(page, /ProfileLogoutButton/);
  assert.match(page, /ProfileThemeToggle/);
  assert.match(page, /href="\/parametres"/);
  assert.match(themeToggle, /aria-expanded=\{open\}/);
  assert.match(shell, /\{inProfile && <RhMobileHeader/);
  assert.match(shell, /actions=\{<MobileTopbarLogoutButton \/>\}/);
  assert.doesNotMatch(shell, /aria-label="Paramètres du site"/);

  const festivePush = await src('lib/redaction/rh/festive-push.ts');
  assert.match(festivePush, /festive_wish_push_log/);
  assert.match(festivePush, /notifyAllEditors/);
});