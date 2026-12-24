import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');

test('cartes indicateurs : six colonnes compactes sur desktop', async () => {
  const home = await src('components/redaction/redaction-dashboard-home.tsx');

  assert.match(home, /grid grid-cols-3 gap-2 sm:gap-3 xl:grid-cols-6 xl:gap-3/, 'six colonnes à partir de xl, sans attendre 2xl');
  assert.doesNotMatch(home, /xl:grid-cols-3/, 'plus de grille à trois colonnes sur xl');
  assert.match(home, /lg:rounded-lg lg:p-3\.5/, 'rembourrage desktop réduit');
  assert.match(home, /lg:h-8 lg:w-8/, 'pastille d\u2019icône réduite');
  assert.match(home, /lg:text-xl xl:text-2xl/, 'chiffre plus compact');
  assert.match(home, /lg:text-xs/, 'libellé plus compact');
});

test('sidebar rédaction : dégradé de la charte et texte lisible', async () => {
  const shell = await src('components/redaction/redaction-shell.tsx');
  const css = await src('app/globals.css');

  assert.match(shell, /redaction-sidebar redaction-sidebar--gradient[^"]*text-white/, 'la classe dégradé est appliquée');
  assert.match(css, /\.redaction-sidebar--gradient \{[\s\S]*linear-gradient\(165deg, #c41e3a 0%, #9e172e 52%, #1d3557 100%\)/, 'rouge → bordeaux → bleu nuit');
  assert.match(shell, /'bg-white\/15 text-white shadow-sm'[\s\S]*'text-white\/70 hover:bg-white\/10 hover:text-white'/, 'états actif et survol clairs sur le dégradé');
  assert.match(shell, /rounded-full bg-white px-1\.5 text-\[10px\] font-bold text-primary/, 'badge lisible sur fond coloré');
  assert.match(shell, /text-white\/55/, 'titres de section en blanc translucide');
});

test('sidebar : l\u2019étirement utilise les chevrons, plus l\u2019icône de panneau', async () => {
  const shell = await src('components/redaction/redaction-shell.tsx');

  assert.match(shell, /collapsed \? <ChevronsRight className="h-5 w-5" \/> : <ChevronsLeft className="h-5 w-5" \/>/);
  assert.doesNotMatch(shell, /PanelLeftClose|PanelLeftOpen/, 'plus d\u2019icône de panneau');
  assert.match(shell, /import \{[\s\S]*ChevronsLeft,[\s\S]*ChevronsRight,/, 'icônes importées');
});

test('topbar rédaction : plus de cloche RH, profil réduit à la photo', async () => {
  const shell = await src('components/redaction/redaction-shell.tsx');

  const topbar = shell.slice(shell.indexOf('function DesktopTopbar'), shell.indexOf('export function RedactionShell'));
  assert.doesNotMatch(topbar, /ManagementBell/, 'la cloche RH est retirée du topbar desktop');
  assert.match(topbar, /<RedactionNotificationsBell summary=\{summary\} \/>/, 'la cloche éditoriale reste');

  const menu = shell.slice(shell.indexOf('function ProfileMenu'), shell.indexOf('function DesktopTopbar'));
  assert.doesNotMatch(menu, /max-w-\[10rem\]/, 'le nom n\u2019est plus affiché à côté de la photo');
  assert.match(menu, /aria-label=\{authorName \? `\$\{authorName\}, \$\{roleLabel\}` : 'Profil'\}/, 'nom et rôle restent accessibles');
  assert.match(menu, /<p className="truncate text-sm font-semibold">\{authorName \?\? 'Éditeur'\}<\/p>[\s\S]*<p className="text-xs text-muted-foreground">\{roleLabel\}<\/p>/, 'nom et rôle affichés dans le menu déroulant');
});

test('sidebar Admin RH : menu dédié à chevrons sans majuscules ni double barre dans la page', async () => {
  const [shell, rhSidebar, sectionShell, navMod] = await Promise.all([
    src('components/redaction/redaction-shell.tsx'),
    src('components/redaction/rh/admin-rh-sidebar.tsx'),
    src('components/redaction/rh/rh-section-shell.tsx'),
    import('../apps/redaction/src/lib/redaction/rh/rh-admin-nav.ts'),
  ]);

  assert.match(shell, /<AdminRhSidebarNav/, 'le sidebar principal bascule sur le menu RH sur /rh');
  assert.match(rhSidebar, /aria-expanded=\{isOpen\}/, 'groupes RH dépliables');
  assert.match(rhSidebar, /ChevronDown[\s\S]*ChevronRight/, 'chevrons dépliables');
  assert.doesNotMatch(rhSidebar, /\buppercase\b/, 'aucun titre de menu en majuscules dans le sidebar RH');
  assert.match(sectionShell, /mode === 'admin' \? \(\s*<div className="min-w-0 space-y-5">\{children\}<\/div>/, 'plus de deuxième barre latérale dans le contenu du milieu Admin RH');

  const built = navMod.buildAdminRhNavStructure({
    capabilities: {
      teamRead: true,
      financeRead: true,
      hrManage: true,
      financeManage: true,
      accessManage: true,
    },
    flags: {
      rhEnabled: true,
      financeEnabled: true,
      documentsEnabled: true,
      contractsEnabled: true,
      disputesEnabled: true,
      chatEnabled: true,
      cvEnabled: true,
    },
    isSuperAdmin: true,
  });
  assert.deepEqual(
    built.groups.map((g) => g.label),
    ['Équipe & suivi', 'Finances & trésorerie', 'Documents & dossiers', 'Communication', 'Administration'],
  );
  assert.ok(built.groups[1].items.some((item) => item.href === '/rh/mouvements'));
  assert.ok(built.groups[1].items.some((item) => item.href === '/compta'));
  assert.ok(built.groups[1].items.some((item) => item.href === '/compta/rh'));
});
