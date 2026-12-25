import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { RH_GRADIENT_BAR, RH_GRADIENT_BUTTON, RH_GRADIENT_HERO, greetingFor, greetingText, seasonalWishForDate, smartGreetingText } from '../apps/redaction/src/lib/redaction/rh/brand.ts';
import { rhScreenInfo } from '../apps/redaction/src/lib/redaction/rh/rh-screens.ts';
import { SPACE_GROUP_TITLE, buildAccountSettingsGroups, buildAdminAccountGroups, buildMyAccountGroups, buildSpaceGroup, canOpenRhManagement } from '../apps/redaction/src/lib/redaction/rh/account-menu.ts';

const src = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');
const ON = Object.fromEntries(['rhEnabled', 'financeEnabled', 'withdrawalsEnabled', 'documentsEnabled', 'contractsEnabled', 'disputesEnabled',
  'notificationsEnabled', 'rolesEnabled', 'serviceCardsEnabled', 'chatEnabled', 'paymentSheetsVisible', 'rhScreenshotsAllowed'].map((key) => [key, true]));
const NONE = { teamRead: false, hrManage: false, financeRead: false, financeManage: false, accessManage: false };
const ADMIN = { teamRead: true, hrManage: true, financeRead: true, financeManage: true, accessManage: true };
const hrefs = (group) => group.items.map((item) => item.href);

test('A : topbar et headers RH mobile alignés sur le fond par défaut de l’app (sans bouton thème sur dashboard)', async () => {
  for (const cls of [RH_GRADIENT_BAR, RH_GRADIENT_HERO]) assert.match(cls, /from-\[#c41e3a\] via-\[#9e172e\] to-\[#1d3557\]/);
  assert.match(RH_GRADIENT_BUTTON, /from-\[#c41e3a\] to-\[#1d3557\]/);
  const [header, myHome, adminHome, shell, fab, chat] = await Promise.all([
    src('components/redaction/rh/rh-mobile-header.tsx'), src('components/redaction/rh/my-rh-dashboard.tsx'), src('components/redaction/rh/rh-dashboard.tsx'),
    src('components/redaction/redaction-shell.tsx'), src('components/redaction/rh/rh-chat-fab.tsx'), src('components/redaction/rh/chat.tsx'),
  ]);
  assert.match(header, /bg-background\/95/);
  assert.match(header, /text-foreground/);
  assert.match(myHome, /<header className="sticky top-0/);
  assert.match(myHome, /bg-background\/95/);
  assert.match(myHome, /wab-hero-gradient/);
  assert.doesNotMatch(myHome, /ThemeToggle/);
  assert.doesNotMatch(myHome, /Mes performances YouTube/);
  assert.match(myHome, /MyRhStatsChartsCard/);
  assert.match(adminHome, /bg-background/);
  assert.doesNotMatch(adminHome, /ThemeToggle/);
  assert.match(shell, /inChat && `border-transparent \$\{RH_GRADIENT_BAR\} text-white`/);
  assert.match(fab, /wab-hero-gradient/);
  // Plus aucune couleur « messagerie verte » dans le Chat RH ni dans son bouton.
  for (const file of [chat, fab, shell]) assert.doesNotMatch(file, /#00a884|#075e54|#00866a|#128c7e|#d9fdd3|#005c4b|#efeae2|#172b28/i);
  assert.match(chat, /from-\[#c41e3a\] via-\[#9e172e\] to-\[#1d3557\] px-2 text-white/);
});

test('B : « Mon compte » titré, flèche de retour présente sur la topbar, barre visible', async () => {
  for (const [path, parent] of [['/mon-rh/plus', '/mon-rh'], ['/rh/plus', '/rh']]) {
    const info = rhScreenInfo(path);
    assert.equal(info.title, 'Mon compte');
    assert.equal(info.showBack, true);
    assert.equal(info.showBar, true);
    assert.equal(info.parent, parent);
  }
  assert.equal(rhScreenInfo('/mon-rh/documents').showBack, true);
  const [shell, header] = await Promise.all([src('components/redaction/redaction-shell.tsx'), src('components/redaction/rh/rh-mobile-header.tsx')]);
  assert.match(shell, /const rhSubHeader = !!rhScreen && !rhScreen\.home && !inChat;/);
  assert.match(header, /\{onBack \? <button/);
  // L’onglet de la barre garde le libellé « Vous ».
  assert.match(shell, /href: '\/mon-rh\/plus', label: 'Vous'/);
});

test('C : salutation selon l’heure de l’appareil', async () => {
  assert.equal(greetingFor(4), 'Bonsoir');
  assert.equal(greetingFor(5), 'Bonjour');
  assert.equal(greetingFor(11), 'Bonjour');
  assert.equal(greetingFor(12), 'Bon après-midi');
  assert.equal(greetingFor(17), 'Bon après-midi');
  assert.equal(greetingFor(18), 'Bonsoir');
  assert.equal(greetingFor(23), 'Bonsoir');
  assert.equal(greetingFor(0), 'Bonsoir');
  assert.equal(greetingText(9, 'Thomas'), 'Bonjour, Thomas');
  assert.equal(greetingText(20, '  '), 'Bonsoir');
  assert.equal(seasonalWishForDate(new Date(2026, 11, 25)), 'Joyeux Noël');
  assert.equal(smartGreetingText(new Date(2026, 11, 25, 10, 0), 'Thomas'), 'Joyeux Noël, Thomas 🤶');
  assert.equal(smartGreetingText(new Date(2027, 0, 1, 9, 0), 'Thomas'), 'Bonne et heureuse année, Thomas 🎉');
  assert.equal(seasonalWishForDate(new Date(2026, 3, 5)), 'Joyeuses Pâques');
  assert.equal(smartGreetingText(new Date(2026, 3, 5, 9, 0), 'Thomas'), 'Joyeuses Pâques, Thomas 🐣');
  assert.equal(seasonalWishForDate(new Date(2026, 6, 14)), null);
  const [myHome, greeting, editorialHome] = await Promise.all([
    src('components/redaction/rh/my-rh-dashboard.tsx'),
    src('components/redaction/rh/rh-greeting.tsx'),
    src('components/redaction/redaction-dashboard-home.tsx'),
  ]);
  assert.match(myHome, /<RhGreeting firstName=\{person\.firstName\}/);
  assert.match(editorialHome, /<RhGreeting firstName=\{firstName\}/);
  // Plus de grande photo dans la carte d’accueil.
  assert.doesNotMatch(myHome, /mon-espace\/fiche\/photo/);
  assert.match(greeting, /smartGreetingText/);
});

test('D : accueil Gestion RH aligné sur l’accueil collaborateur', async () => {
  const [home, page, shell, team] = await Promise.all([
    src('components/redaction/rh/rh-dashboard.tsx'), src('app/(editor)/rh/page.tsx'),
    src('components/redaction/redaction-shell.tsx'), src('components/redaction/rh/collaborators.tsx'),
  ]);
  assert.match(home, /<RhGreeting firstName=\{firstName\}/);
  assert.match(home, /<SharedManagementBell \/>/);
  assert.match(home, /aria-label=\{showBalances \? 'Masquer les soldes' : 'Afficher les soldes'\}/);
  assert.match(home, /'Non établi'/);
  assert.match(home, /grid grid-cols-4 gap-2/);
  for (const href of ['/rh/conges', '/rh/retraits', '/rh/contestations', '/rh/equipe']) assert.match(home, new RegExp(`href: '${href}'`));
  assert.match(page, /roleBadge=\{adminRoleBadge\(capabilities\)\}/);
  assert.match(shell, /inRhHome && 'hidden'/);
  assert.match(shell, /<ManagementNotificationsContext\.Provider value=\{managementNotifications\}>/);
  // Collaborateurs : actions repliées sur mobile, visibles sur ordinateur.
  assert.match(team, /openRow === row\.id \? '' : 'max-lg:hidden'/);
  assert.match(team, /sticky top-0 z-10/);
});

test('E : « Changer d’espace » en tête de « Paramètres », seulement les espaces autorisés', () => {
  const mineSettings = buildAccountSettingsGroups({ current: 'mon-rh', flags: ON, rhOnly: false, hasPerson: true, canManage: true });
  assert.equal(mineSettings[0].title, SPACE_GROUP_TITLE);
  assert.deepEqual(hrefs(mineSettings[0]), ['/', '/rh']);
  assert.deepEqual(hrefs(buildAccountSettingsGroups({ current: 'mon-rh', flags: ON, rhOnly: false, hasPerson: true, canManage: false })[0]), ['/']);
  assert.deepEqual(hrefs(buildAccountSettingsGroups({ current: 'mon-rh', flags: ON, rhOnly: true, hasPerson: true, canManage: false })[0]), []);

  const adminSettings = buildAccountSettingsGroups({ current: 'rh', flags: ON, rhOnly: false, hasPerson: true, canManage: true });
  assert.equal(adminSettings[0].title, SPACE_GROUP_TITLE);
  assert.deepEqual(hrefs(adminSettings[0]), ['/', '/mon-rh']);
  const admin = [...adminSettings, ...buildAdminAccountGroups({ flags: ON, capabilities: ADMIN, rhOnly: false, hasPerson: true })];
  const all = admin.flatMap(hrefs);
  assert.equal(all.filter((href) => href === '/').length, 1);
  assert.equal(all.filter((href) => href === '/mon-rh').length, 1);
  assert.deepEqual(hrefs(buildSpaceGroup({ current: 'rh', rhOnly: true, hasPerson: false, canManage: true })), []);

  assert.equal(canOpenRhManagement(NONE), false);
  assert.equal(canOpenRhManagement(null), false);
  assert.equal(canOpenRhManagement({ ...NONE, teamRead: true }), true);
});
