import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');

test('/rh/plus & /mon-rh/plus : séparation mobile (lg:hidden) / desktop (2 colonnes sticky + grille + recherche)', async () => {
  const accountPage = await read('components/redaction/rh/rh-account-page.tsx');

  // Mobile intact sous lg:hidden
  assert.match(accountPage, /className="space-y-4 lg:hidden"/);

  // Desktop 2 colonnes avec rail gauche sticky et grille compacte à droite
  assert.match(
    accountPage,
    /className="hidden lg:grid lg:grid-cols-\[310px_minmax\(0,1fr\)\] lg:items-start lg:gap-6 xl:grid-cols-\[336px_minmax\(0,1fr\)\]"/,
  );
  assert.match(accountPage, /aria-label="Navigation et profil du compte" className="sticky top-4 space-y-4"/);
  assert.match(accountPage, /aria-label="Menu du compte desktop"/);
  assert.match(accountPage, /className="grid grid-cols-1 gap-2\.5 xl:grid-cols-2"/);

  // Recherche instantanée desktop + effacement + sous-sections
  assert.match(accountPage, /Rechercher un paramètre ou un outil…/);
  assert.match(accountPage, /normalizeSearchText/);
  assert.match(accountPage, /selectDesktopSection/);
  assert.match(accountPage, /Toutes les sections/);
  assert.match(accountPage, /Toutes les rubriques/);

  // Aucun ID DOM dupliqué entre mobile et desktop pour les contrôles intégrés
  assert.equal((accountPage.match(/id="apparence"/g) ?? []).length, 1);
  assert.equal((accountPage.match(/id="theme-app"/g) ?? []).length, 1);
  assert.equal((accountPage.match(/id="langue"/g) ?? []).length, 1);
  assert.match(accountPage, /data-control="apparence"/);
  assert.match(accountPage, /data-control="theme-app"/);
  assert.match(accountPage, /data-control="langue"/);
});

test('RhProfileSheet : boîte modale centrée sur desktop (md:) sans régression mobile', async () => {
  const profileSheet = await read('components/redaction/rh/rh-profile-sheet.tsx');
  assert.match(profileSheet, /md:items-center md:justify-center md:bg-black\/55 md:p-6 md:backdrop-blur-sm/);
  assert.match(profileSheet, /md:max-w-2xl md:overflow-hidden md:rounded-3xl md:border md:border-border md:shadow-2xl/);
});
