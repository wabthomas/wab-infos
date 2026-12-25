import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  PREFERENCES_GROUP_TITLE,
  SPACE_GROUP_TITLE,
  adminRoleBadge,
  buildAccountSettingsGroups,
  buildAdminAccountGroups,
  buildMyAccountGroups,
  buildPreferencesGroup,
} from '../apps/redaction/src/lib/redaction/rh/account-menu.ts';

const ON = Object.fromEntries(['rhEnabled', 'financeEnabled', 'withdrawalsEnabled', 'documentsEnabled', 'contractsEnabled', 'disputesEnabled',
  'notificationsEnabled', 'rolesEnabled', 'serviceCardsEnabled', 'chatEnabled', 'cvEnabled', 'paymentSheetsVisible', 'rhScreenshotsAllowed'].map((key) => [key, true]));
const OFF = Object.fromEntries(Object.keys(ON).map((key) => [key, false]));
const NONE = { teamRead: false, hrManage: false, financeRead: false, financeManage: false, accessManage: false };
const ADMIN = { teamRead: true, hrManage: true, financeRead: true, financeManage: true, accessManage: true };
const hrefs = (groups) => groups.flatMap((group) => group.items.map((item) => item.href));

test('onglet Outils RH (espace personnel) : groupes sans doublon et filtrage par drapeaux', () => {
  const all = buildMyAccountGroups({ flags: ON, rhOnly: false });
  assert.deepEqual(all.map((group) => group.title), ['Mon profil', 'Mon travail', 'Finances', 'Documents et suivi']);
  for (const href of ['/mon-rh/fiche?edit=1', '/mon-rh/fiche', '/mon-rh/carte-service', '/profil', '/mon-rh/chat', '/mon-rh/retraits', '/mon-rh/contrats', '/mon-rh/cv'])
    assert.ok(hrefs(all).includes(href), href);

  const minimal = hrefs(buildMyAccountGroups({ flags: OFF, rhOnly: true }));
  for (const href of ['/mon-rh/carte-service', '/profil', '/mon-rh/chat', '/mon-rh/remunerations', '/mon-rh/retraits', '/mon-rh/contrats', '/mon-rh/documents', '/mon-rh/notifications', '/mon-rh/contestations'])
    assert.ok(!minimal.includes(href), `${href} doit être masqué`);
  assert.ok(minimal.includes('/mon-rh/presence') && minimal.includes('/mon-rh/fiche'));
});

test('onglet Outils RH (gestion RH) : rubriques selon les droits', () => {
  const admin = hrefs(buildAdminAccountGroups({ flags: ON, capabilities: ADMIN, rhOnly: false, hasPerson: true }));
  for (const href of ['/profil', '/rh/equipe', '/rh/remunerations', '/rh/rapports', '/rh/contrats', '/rh/parametres', '/rh/cv', '/compta', '/compta/rh']) assert.ok(admin.includes(href), href);

  const viewer = hrefs(buildAdminAccountGroups({ flags: ON, capabilities: NONE, rhOnly: true, hasPerson: false }));
  assert.deepEqual(viewer, ['/rh']);
  assert.equal(adminRoleBadge(ADMIN), 'Administrateur');
  assert.equal(adminRoleBadge(NONE), 'Consultation RH');
});

test('onglet Paramètres : sections organisées (espace, sécurité, notifications, système) et pas de doublon', () => {
  const personalSettings = buildAccountSettingsGroups({
    current: 'mon-rh',
    flags: ON,
    rhOnly: false,
    hasPerson: true,
    canManage: true,
  });
  assert.deepEqual(personalSettings.map((g) => g.title), [
    SPACE_GROUP_TITLE,
    'Sécurité et connexion',
    PREFERENCES_GROUP_TITLE,
    'Système, affichage et langue',
  ]);
  for (const href of ['/mon-rh/parametres/pin', '/mon-rh/parametres/mot-de-passe', '/mon-rh/parametres/2fa', '/mon-rh/parametres/passkeys', '/mon-rh/parametres/biometrie', '/mon-rh/parametres/fuseau-horaire', '/mon-rh/parametres/cache', '/mon-rh/parametres', '/mon-rh/notifications']) {
    assert.ok(hrefs(personalSettings).includes(href), href);
  }

  for (const groups of [
    [...personalSettings, ...buildMyAccountGroups({ flags: ON, rhOnly: false })],
    [...buildAccountSettingsGroups({ current: 'rh', flags: ON, rhOnly: false, hasPerson: true, canManage: true }), ...buildAdminAccountGroups({ flags: ON, capabilities: ADMIN, rhOnly: false, hasPerson: true })],
  ]) {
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

test('groupe « Notifications et préférences » sans doublon ni anciens réglages déplacés', () => {
  const withFiche = buildPreferencesGroup({ flags: ON, hasPerson: true }).items;
  assert.deepEqual(withFiche.map((item) => item.label), ['Notifications', 'Notifications push', 'Préférences des alertes']);
  assert.equal(withFiche[0].href, '/mon-rh/notifications');
  assert.equal(withFiche[0].counter, 'rh-notifications');
  assert.equal(withFiche[1].href, '/mon-rh/parametres#notifications');
  assert.equal(withFiche[2].href, '/mon-rh/parametres');

  const flagOff = buildPreferencesGroup({ flags: OFF, hasPerson: true }).items.map((item) => item.label);
  assert.deepEqual(flagOff, ['Notifications push', 'Préférences des alertes']);
  const noFiche = buildPreferencesGroup({ flags: ON, hasPerson: false }).items;
  assert.deepEqual(noFiche.map((item) => item.href), ['/profil#notifications', '/profil']);
});

test('dashboard mobile, onglets Compte/Outils RH et ancres push', async () => {
  const read = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');
  const dashboard = await read('components/redaction/rh/my-rh-dashboard.tsx');
  assert.match(dashboard, /href="\/mon-rh\/plus"/);
  assert.match(dashboard, /<header className="sticky top-0/);
  assert.match(dashboard, /text-base font-bold/);
  assert.match(dashboard, /MyRhStatsChartsCard/);
  assert.doesNotMatch(dashboard, /Mes performances YouTube/);
  assert.ok(dashboard.indexOf('rhPhoto ?') < dashboard.indexOf('ID : {clientId}'), 'le nom et l’ID doivent être à droite de la photo');

  const settings = await read('components/redaction/rh/my-settings.tsx');
  assert.match(settings, /<Group id="notifications"/);
  assert.doesNotMatch(settings, /ProfilePhotoCropper/);

  assert.match(await read('app/(editor)/profil/page.tsx'), /<div id="notifications"[^>]*><ProfilePushSettings \/>/);
  const page = await read('components/redaction/rh/rh-account-page.tsx');
  assert.match(page, /role="radiogroup" aria-label="Apparence"/);
  assert.match(page, /defaultTab = 'settings'/);
  assert.match(page, /ProfilePhotoCropper/);
  assert.match(page, /RhProfileSheet/);
  assert.match(page, /<Settings className="h-4 w-4 shrink-0"/);
  assert.match(page, /<Briefcase className="h-4 w-4 shrink-0"/);
  assert.match(page, /count > 99 \? '99\+' : count/);
  assert.match(page, /jamais de zéro inventé/);

  const profileSheet = await read('components/redaction/rh/rh-profile-sheet.tsx');
  assert.match(profileSheet, /photoZoomed/);
  assert.match(profileSheet, /COVER_STYLES/);
  assert.match(profileSheet, /socialLinks/);
  assert.match(profileSheet, /createPortal/);
  assert.match(profileSheet, /profileSheetOpen/);
  assert.match(profileSheet, /copyValue/);
  assert.match(profileSheet, /onCoverFile/);

  const statsCharts = await read('components/redaction/rh/stats-charts.tsx');
  assert.match(statsCharts, /tab === 'youtube'/);
  assert.match(statsCharts, /youtubePerformances/);

  const notifications = await read('components/redaction/rh/my-notifications.tsx');
  assert.match(notifications, /RhFormModal/);
  assert.match(notifications, /openDetail/);
  assert.match(notifications, /BellDot/);
  assert.match(notifications, /CheckCircle2/);
});

test('thèmes applicatifs WAB (au moins 4 thèmes UI tech + sélecteur style WhatsApp sur Paramètres)', async () => {
  const { APP_THEMES } = await import('../apps/redaction/src/lib/redaction/app-themes.ts');
  assert.ok(APP_THEMES.length >= 4, `au moins 4 thèmes attendus, reçu ${APP_THEMES.length}`);
  const read = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');
  const css = await read('app/globals.css');
  for (const theme of APP_THEMES) {
    assert.ok(theme.light.primary && theme.dark.primary && theme.name);
    if (theme.id !== 'wab-signature') {
      assert.match(css, new RegExp(`data-wab-theme="${theme.id}"`));
    }
  }
  const picker = await read('components/redaction/app-theme-picker.tsx');
  assert.match(picker, /WhatsAppAppearancePicker/);
  const accountPage = await read('components/redaction/rh/rh-account-page.tsx');
  assert.match(accountPage, /WhatsAppAppearancePicker/);
  const mySettings = await read('components/redaction/rh/my-settings.tsx');
  assert.match(mySettings, /WhatsAppAppearancePicker/);
  const themeSettings = await read('components/redaction/theme-settings.tsx');
  assert.match(themeSettings, /WhatsAppAppearancePicker/);
  assert.match(themeSettings, /canManageGlobalDefault/);

  const pickerMod = await read('components/redaction/app-theme-picker.tsx');
  assert.match(pickerMod, /\/api\/redaction\/app-theme/);
  assert.match(pickerMod, /resetUserOverrides/);

  const adminDash = await read('components/redaction/rh/rh-dashboard.tsx');
  assert.match(adminDash, /wab-hero-gradient/);
  assert.match(adminDash, /href="\/rh\/plus"/);
  assert.match(adminDash, /ID : \{displayClientId\}/);
  assert.match(adminDash, /DashboardActivityChart/);

  const bell = await read('components/redaction/rh/management-bell.tsx');
  assert.match(bell, /RhFormModal/);
  assert.match(bell, /BellDot/);
  assert.match(bell, /CheckCircle2/);

  const rhParams = await read('app/(editor)/rh/parametres/page.tsx');
  assert.match(rhParams, /apparence/);
  assert.match(rhParams, /canManageGlobalDefault/);

  assert.ok(APP_THEMES.some((t) => t.id === 'christmas'), 'le thème Noël doit être présent');
  const profileSheet = await read('components/redaction/rh/rh-profile-sheet.tsx');
  assert.match(profileSheet, /Nom complet affiché/);
  assert.match(profileSheet, /displayName: fullName/);
  const photoRoute = await read('app/api/redaction/rh/mon-espace/fiche/photo/route.ts');
  assert.match(photoRoute, /saveAccountAvatar/);
});
