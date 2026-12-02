import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { adminRoleBadge, buildAdminAccountGroups, buildMyAccountGroups } from '../apps/redaction/src/lib/redaction/rh/account-menu.ts';

const ON = Object.fromEntries(['rhEnabled', 'financeEnabled', 'withdrawalsEnabled', 'documentsEnabled', 'contractsEnabled', 'disputesEnabled',
  'notificationsEnabled', 'rolesEnabled', 'serviceCardsEnabled', 'chatEnabled', 'paymentSheetsVisible', 'rhScreenshotsAllowed'].map((key) => [key, true]));
const OFF = Object.fromEntries(Object.keys(ON).map((key) => [key, false]));
const NONE = { teamRead: false, hrManage: false, financeRead: false, financeManage: false, accessManage: false };
const ADMIN = { teamRead: true, hrManage: true, financeRead: true, financeManage: true, accessManage: true };
const hrefs = (groups) => groups.flatMap((group) => group.items.map((item) => item.href));

test('onglet Vous (espace personnel) : groupes de la capture et filtrage par drapeaux', () => {
  const all = buildMyAccountGroups({ flags: ON, rhOnly: false });
  assert.deepEqual(all.map((group) => group.title), ['Mon profil', 'Mon travail', 'Finances', 'Documents et suivi']);
  for (const href of ['/mon-rh/fiche?edit=1', '/mon-rh/fiche', '/mon-rh/carte-service', '/profil', '/mon-rh/chat', '/mon-rh/retraits', '/mon-rh/contrats'])
    assert.ok(hrefs(all).includes(href), href);

  const minimal = hrefs(buildMyAccountGroups({ flags: OFF, rhOnly: true }));
  for (const href of ['/mon-rh/carte-service', '/profil', '/mon-rh/chat', '/mon-rh/remunerations', '/mon-rh/retraits', '/mon-rh/contrats', '/mon-rh/documents', '/mon-rh/notifications', '/mon-rh/contestations'])
    assert.ok(!minimal.includes(href), `${href} doit être masqué`);
  assert.ok(minimal.includes('/mon-rh/presence') && minimal.includes('/mon-rh/fiche'));
});

test('onglet Vous (gestion RH) : rubriques selon les droits', () => {
  const admin = hrefs(buildAdminAccountGroups({ flags: ON, capabilities: ADMIN, rhOnly: false, hasPerson: true }));
  for (const href of ['/mon-rh', '/profil', '/rh/equipe', '/rh/remunerations', '/rh/rapports', '/rh/contrats', '/rh/parametres']) assert.ok(admin.includes(href), href);

  const viewer = hrefs(buildAdminAccountGroups({ flags: ON, capabilities: NONE, rhOnly: true, hasPerson: false }));
  assert.deepEqual(viewer, ['/rh']);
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
  assert.match(shell, /RH_FLOATING_NAV_POSITION = 'inset-x-3 bottom-\[max\(0\.75rem,env\(safe-area-inset-bottom\)\)\]'/);
  assert.match(shell, /rounded-\[1\.9rem\]/);
  assert.match(shell, /aria-current=\{active \? 'page' : undefined\}/);
});
