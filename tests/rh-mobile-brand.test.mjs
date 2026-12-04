import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { RH_GRADIENT_BAR, RH_GRADIENT_BUTTON, RH_GRADIENT_HERO, greetingFor, greetingText } from '../apps/redaction/src/lib/redaction/rh/brand.ts';
import { rhScreenInfo } from '../apps/redaction/src/lib/redaction/rh/rh-screens.ts';
import { SPACE_GROUP_TITLE, buildAdminAccountGroups, buildMyAccountGroups, buildSpaceGroup, canOpenRhManagement } from '../apps/redaction/src/lib/redaction/rh/account-menu.ts';

const src = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');
const ON = Object.fromEntries(['rhEnabled', 'financeEnabled', 'withdrawalsEnabled', 'documentsEnabled', 'contractsEnabled', 'disputesEnabled',
  'notificationsEnabled', 'rolesEnabled', 'serviceCardsEnabled', 'chatEnabled', 'paymentSheetsVisible', 'rhScreenshotsAllowed'].map((key) => [key, true]));
const NONE = { teamRead: false, hrManage: false, financeRead: false, financeManage: false, accessManage: false };
const ADMIN = { teamRead: true, hrManage: true, financeRead: true, financeManage: true, accessManage: true };
const hrefs = (group) => group.items.map((item) => item.href);

test('A : dégradé de la charte partagé (barre de titre, accueils, chat, bouton flottant)', async () => {
  for (const cls of [RH_GRADIENT_BAR, RH_GRADIENT_HERO]) assert.match(cls, /from-\[#c41e3a\] via-\[#9e172e\] to-\[#1d3557\]/);
  assert.match(RH_GRADIENT_BUTTON, /from-\[#c41e3a\] to-\[#1d3557\]/);
  const [header, myHome, adminHome, shell, fab, chat] = await Promise.all([
    src('components/redaction/rh/rh-mobile-header.tsx'), src('components/redaction/rh/my-rh-dashboard.tsx'), src('components/redaction/rh/rh-dashboard.tsx'),
    src('components/redaction/redaction-shell.tsx'), src('components/redaction/rh/rh-chat-fab.tsx'), src('components/redaction/rh/chat.tsx'),
  ]);
  assert.match(header, /\$\{RH_GRADIENT_BAR\}/);
  assert.doesNotMatch(header, /bg-primary/);
  assert.match(myHome, /\$\{RH_GRADIENT_HERO\}/);
  assert.match(adminHome, /\$\{RH_GRADIENT_HERO\}/);
  assert.match(shell, /inChat && `border-transparent \$\{RH_GRADIENT_BAR\} text-white`/);
  assert.match(fab, /\$\{RH_GRADIENT_BUTTON\}/);
  // Plus aucune couleur « messagerie verte » dans le Chat RH ni dans son bouton.
  for (const file of [chat, fab, shell]) assert.doesNotMatch(file, /#00a884|#075e54|#00866a|#128c7e|#d9fdd3|#005c4b|#efeae2|#172b28/i);
  assert.match(chat, /from-\[#c41e3a\] via-\[#9e172e\] to-\[#1d3557\] px-2 text-white/);
});

test('B : « Mon compte » titré, sans flèche, barre visible, retour téléphone vers l’accueil', async () => {
  for (const [path, parent] of [['/mon-rh/plus', '/mon-rh'], ['/rh/plus', '/rh']]) {
    const info = rhScreenInfo(path);
    assert.equal(info.title, 'Mon compte');
    assert.equal(info.showBack, false);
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
  const [myHome, greeting] = await Promise.all([src('components/redaction/rh/my-rh-dashboard.tsx'), src('components/redaction/rh/rh-greeting.tsx')]);
  assert.match(myHome, /<RhGreeting firstName=\{person\.firstName\}/);
  // Plus de grande photo dans la carte d’accueil.
  assert.doesNotMatch(myHome, /mon-espace\/fiche\/photo/);
  assert.match(greeting, /new Date\(\)\.getHours\(\)/);
});

test('D : accueil Gestion RH aligné sur l’accueil collaborateur', async () => {
  const [home, page, shell, team] = await Promise.all([
    src('components/redaction/rh/rh-dashboard.tsx'), src('app/(editor)/rh/page.tsx'),
    src('components/redaction/redaction-shell.tsx'), src('components/redaction/rh/collaborators.tsx'),
  ]);
  assert.match(home, /<RhGreeting firstName=\{firstName\}/);
  assert.match(home, /<SharedManagementBell tone="inverse" \/>/);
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

test('E : « Changer d’espace » en tête de « Mon compte », seulement les espaces autorisés', () => {
  const mine = buildMyAccountGroups({ flags: ON, rhOnly: false, hasPerson: true, canManage: true });
  assert.equal(mine[0].title, SPACE_GROUP_TITLE);
  assert.deepEqual(hrefs(mine[0]), ['/', '/rh']);
  assert.deepEqual(hrefs(buildMyAccountGroups({ flags: ON, rhOnly: false, hasPerson: true })[0]), ['/']);
  assert.deepEqual(hrefs(buildMyAccountGroups({ flags: ON, rhOnly: true, hasPerson: true })[0]), []);

  const admin = buildAdminAccountGroups({ flags: ON, capabilities: ADMIN, rhOnly: false, hasPerson: true });
  assert.equal(admin[0].title, SPACE_GROUP_TITLE);
  assert.deepEqual(hrefs(admin[0]), ['/', '/mon-rh']);
  const all = admin.flatMap(hrefs);
  assert.equal(all.filter((href) => href === '/').length, 1);
  assert.equal(all.filter((href) => href === '/mon-rh').length, 1);
  assert.deepEqual(hrefs(buildSpaceGroup({ current: 'rh', rhOnly: true, hasPerson: false, canManage: true })), []);

  assert.equal(canOpenRhManagement(NONE), false);
  assert.equal(canOpenRhManagement(null), false);
  assert.equal(canOpenRhManagement({ ...NONE, teamRead: true }), true);
});
