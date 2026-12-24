import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PREFERENCES_GROUP_TITLE, SPACE_GROUP_TITLE, adminRoleBadge, buildAdminAccountGroups, buildMyAccountGroups, buildPreferencesGroup } from '../apps/redaction/src/lib/redaction/rh/account-menu.ts';

const ON = Object.fromEntries(['rhEnabled', 'financeEnabled', 'withdrawalsEnabled', 'documentsEnabled', 'contractsEnabled', 'disputesEnabled',
  'notificationsEnabled', 'rolesEnabled', 'serviceCardsEnabled', 'chatEnabled', 'cvEnabled', 'paymentSheetsVisible', 'rhScreenshotsAllowed'].map((key) => [key, true]));
const OFF = Object.fromEntries(Object.keys(ON).map((key) => [key, false]));
const NONE = { teamRead: false, hrManage: false, financeRead: false, financeManage: false, accessManage: false };
const ADMIN = { teamRead: true, hrManage: true, financeRead: true, financeManage: true, accessManage: true };
const hrefs = (groups) => groups.flatMap((group) => group.items.map((item) => item.href));

test('onglet Vous (espace personnel) : groupes de la capture et filtrage par drapeaux', () => {
  const all = buildMyAccountGroups({ flags: ON, rhOnly: false });
  assert.deepEqual(all.map((group) => group.title), [SPACE_GROUP_TITLE, 'Mon profil', PREFERENCES_GROUP_TITLE, 'Mon travail', 'Finances', 'Documents et suivi']);
  for (const href of ['/mon-rh/fiche?edit=1', '/mon-rh/fiche', '/mon-rh/carte-service', '/profil', '/mon-rh/chat', '/mon-rh/retraits', '/mon-rh/contrats', '/mon-rh/cv'])
    assert.ok(hrefs(all).includes(href), href);

  const minimal = hrefs(buildMyAccountGroups({ flags: OFF, rhOnly: true }));
  for (const href of ['/mon-rh/carte-service', '/profil', '/mon-rh/chat', '/mon-rh/remunerations', '/mon-rh/retraits', '/mon-rh/contrats', '/mon-rh/documents', '/mon-rh/notifications', '/mon-rh/contestations'])
    assert.ok(!minimal.includes(href), `${href} doit être masqué`);
  assert.ok(minimal.includes('/mon-rh/presence') && minimal.includes('/mon-rh/fiche'));
});

test('onglet Vous (gestion RH) : rubriques selon les droits', () => {
  const admin = hrefs(buildAdminAccountGroups({ flags: ON, capabilities: ADMIN, rhOnly: false, hasPerson: true }));
  for (const href of ['/mon-rh', '/profil', '/rh/equipe', '/rh/remunerations', '/rh/rapports', '/rh/contrats', '/rh/parametres', '/rh/cv', '/compta', '/compta/rh']) assert.ok(admin.includes(href), href);

  const viewer = hrefs(buildAdminAccountGroups({ flags: ON, capabilities: NONE, rhOnly: true, hasPerson: false }));
  assert.deepEqual(viewer, ['/profil#notifications', '#apparence', '/profil', '/rh']);
  assert.equal(adminRoleBadge(ADMIN), 'Administrateur');
  assert.equal(adminRoleBadge(NONE), 'Consultation RH');
});

test('chaque ligne a une description, une icône et une teinte ; aucun lien en double', () => {
  for (const groups of [buildMyAccountGroups({ flags: ON, rhOnly: false }), buildAdminAccountGroups({ flags: ON, capabilities: ADMIN, rhOnly: false, hasPerson: true })]) {
    const items = groups.flatMap((group) => group.items);
    assert.equal(new Set(items.map((item) => item.href)).size, items.length);
    for (const item of items) assert.ok(item.text && item.icon && item.tone, item.href);
  }
});

test('barre basse RH : onglet « Vous » à la place de « Plus », capsule flottante', async () => {
  const shell = await readFile(new URL('../apps/redaction/src/components/redaction/redaction-shell.tsx', import.meta.url), 'utf8');
  assert.match(shell, /href: '\/rh\/plus', label: 'Vous', icon: User, avatar: true/);
  assert.match(shell, /href: '\/mon-rh\/plus', label: 'Vous', icon: User, avatar: true/);
  assert.doesNotMatch(shell, /label: 'Plus'/);
  assert.match(shell, /RH_FLOATING_NAV_POSITION = 'inset-x-6 bottom-\[max\(0\.75rem,env\(safe-area-inset-bottom\)\)\]'/);
  assert.match(shell, /rounded-\[50px\]/);
  assert.match(shell, /max-w-\[21\.5rem\]/);
  assert.match(shell, /aria-current=\{active \? 'page' : undefined\}/);
});

test('révision 2 : groupe « Notifications et préférences » sous « Changer d’espace » et le profil (3e groupe depuis la révision 4), sans doublon', () => {
  const spaces = {
    personnel: buildMyAccountGroups({ flags: ON, rhOnly: false, hasPerson: true }),
    gestion: buildAdminAccountGroups({ flags: ON, capabilities: ADMIN, rhOnly: false, hasPerson: true }),
    gestionSansFiche: buildAdminAccountGroups({ flags: ON, capabilities: ADMIN, rhOnly: false, hasPerson: false }),
  };
  for (const [name, groups] of Object.entries(spaces)) {
    assert.equal(groups[2].title, PREFERENCES_GROUP_TITLE, name);
    const labels = groups.flatMap((group) => group.items.map((item) => item.label));
    for (const label of ['Notifications push', 'Apparence', 'Préférences du compte']) assert.equal(labels.filter((value) => value === label).length, 1, `${name} : ${label}`);
    assert.ok(!labels.includes('Préférences') && !labels.includes('Mes notifications'), `${name} : anciens doublons retirés`);
    const items = groups.flatMap((group) => group.items);
    assert.equal(new Set(items.map((item) => item.href)).size, items.length, `${name} : liens uniques`);
  }

  const withFiche = buildPreferencesGroup({ flags: ON, hasPerson: true }).items;
  assert.deepEqual(withFiche.map((item) => item.label), ['Notifications', 'Notifications push', 'Apparence', 'Préférences du compte']);
  assert.equal(withFiche[0].href, '/mon-rh/notifications');
  assert.equal(withFiche[0].counter, 'rh-notifications');
  assert.equal(withFiche[1].href, '/mon-rh/parametres#notifications');
  assert.equal(withFiche[2].control, 'theme');
  assert.equal(withFiche[3].href, '/mon-rh/parametres');

  // Drapeau coupé : la liste RH disparaît, le réglage push reste ; sans fiche, tout passe par /profil.
  const flagOff = buildPreferencesGroup({ flags: OFF, hasPerson: true }).items.map((item) => item.label);
  assert.deepEqual(flagOff, ['Notifications push', 'Apparence', 'Préférences du compte']);
  const noFiche = buildPreferencesGroup({ flags: ON, hasPerson: false }).items;
  assert.deepEqual(noFiche.map((item) => item.href), ['/profil#notifications', '#apparence', '/profil']);
});

test('révision 2 : ancres des réglages push et pastille de non-lus', async () => {
  const read = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');
  assert.match(await read('components/redaction/rh/my-settings.tsx'), /<Group id="notifications"/);
  assert.match(await read('app/(editor)/profil/page.tsx'), /<div id="notifications"[^>]*><ProfilePushSettings \/>/);
  const page = await read('components/redaction/rh/rh-account-page.tsx');
  assert.match(page, /role="radiogroup" aria-label="Apparence"/);
  assert.match(page, /count > 99 \? '99\+' : count/);
  assert.match(page, /jamais de zéro inventé/);
});
