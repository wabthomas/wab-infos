import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { RH_GRADIENT_BAR } from '../apps/redaction/src/lib/redaction/rh/brand.ts';

const src = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');

test('barre basse éditoriale : capsule flottante au dégradé de la charte, sans onglet E-mails', async () => {
  const shell = await src('components/redaction/redaction-shell.tsx');
  // L'onglet E-mails a quitté la barre basse : la newsletter vit dans Réglages.
  assert.doesNotMatch(shell, /label="E-mails"/);
  // La barre éditoriale réutilise la capsule flottante RH et le dégradé rouge → bordeaux → bleu nuit.
  assert.match(shell, /EDITORIAL_NAV_BAR = `mx-auto flex w-full max-w-\[21\.5rem\] items-center gap-1 rounded-\[50px\] \$\{RH_GRADIENT_BAR\}/);
  assert.ok(RH_GRADIENT_BAR.includes('from-[#c41e3a]'));
  assert.match(shell, /inProfile && 'max-lg:px-0 max-lg:pt-0'/);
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

test('Profil mobile : écran « Mon compte » (carte d\'identité, groupes pastel, déconnexion rouge)', async () => {
  const page = await src('app/(editor)/profil/page.tsx');
  // Carte d'identité avec raccourci d'édition (photo ou initiales, badge rôle).
  assert.match(page, /href="\/profil\/modifier"/);
  assert.match(page, /rounded-3xl border border-border bg-card p-5 shadow-md/);
  // Groupes rubriqués avec pastilles pastel, comme « Mon compte » côté RH.
  assert.match(page, /AccountSection title="Rédaction"/);
  assert.match(page, /AccountSection title="Mon espace"/);
  assert.match(page, /bg-blue-500\/10 text-blue-700/);
  // Le bandeau dégradé pleine largeur en haut mobile et l'ancre des notifications push sont conservés.
  assert.match(page, /\$\{RH_GRADIENT_HERO\}/);
  assert.match(page, /rounded-b-\[2rem\] lg:rounded-t-2xl/);
  assert.doesNotMatch(page, /StatTile/);
  assert.match(page, /<div id="notifications"[^>]*><ProfilePushSettings \/>/);
  // Déconnexion en ligne rouge, comme sur l'écran « Mon compte » RH.
  const logout = await src('components/redaction/profile-logout-button.tsx');
  assert.match(logout, /bg-red-500\/10 text-red-600/);
  assert.match(logout, /rounded-3xl border border-border bg-card px-4 py-3\.5/);
});