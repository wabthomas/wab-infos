import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RH_BAR_SCREENS, RH_SCREENS, rhScreenInfo } from '../apps/redaction/src/lib/redaction/rh/rh-screens.ts';
import {
  NOTIFICATION_CATEGORIES, NOTIFICATION_CATEGORY_INFO, categoryForManagerEvent, categoryForType, parsePreferencesInput, visibleCategories, withDefaults,
} from '../apps/redaction/src/lib/redaction/rh/notification-preferences.ts';

const src = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');

async function pageRoutes(dir, prefix) {
  const routes = [];
  for (const name of await readdir(dir)) {
    const full = `${dir}/${name}`;
    if ((await stat(full)).isDirectory()) routes.push(...await pageRoutes(full, `${prefix}/${name}`));
    else if (name === 'page.tsx') routes.push(prefix);
  }
  return routes;
}

test('A : chaque écran RH a son propre titre (routes dynamiques comprises)', async () => {
  const root = fileURLToPath(new URL('../apps/redaction/src/app/(editor)', import.meta.url));
  const routes = [...await pageRoutes(join(root, 'rh'), '/rh'), ...await pageRoutes(join(root, 'mon-rh'), '/mon-rh')]
    .map((route) => route.replace(/\[[^\]]+\]/g, 'abc123'));
  assert.ok(routes.length > 30);
  for (const route of routes) {
    const info = rhScreenInfo(route);
    assert.ok(info, route);
    const isHome = route === '/rh' || route === '/mon-rh';
    // Aucun écran ne retombe sur le titre générique de l’espace.
    if (!isHome) assert.notEqual(info.title, RH_SCREENS[`/${info.space}`].title, `${route} : titre propre attendu`);
  }
  assert.equal(rhScreenInfo('/rh/documents').title, 'Documents');
  assert.equal(rhScreenInfo('/mon-rh/parametres').title, 'Préférences');
  assert.equal(rhScreenInfo('/rh/equipe/42/fiche').title, 'Fiche collaborateur');
  assert.equal(rhScreenInfo('/rh/equipe/42/carte').title, 'Carte de service');
  assert.equal(rhScreenInfo('/mon-rh/recu/9').title, 'Reçu de paiement');
  assert.equal(rhScreenInfo('/articles'), null);
});

test('A : flèche absente seulement sur l’accueil ; parents logiques', () => {
  assert.equal(rhScreenInfo('/mon-rh').showBack, false);
  assert.equal(rhScreenInfo('/rh').showBack, false);
  assert.equal(rhScreenInfo('/mon-rh').parent, null);
  const parents = {
    '/rh/equipe/42/fiche': '/rh/equipe', '/rh/equipe/42/carte': '/rh/equipe', '/mon-rh/recu/9': '/mon-rh/remunerations',
    '/mon-rh/parametres': '/mon-rh/plus', '/mon-rh/documents': '/mon-rh', '/rh/documents': '/rh', '/mon-rh/presence': '/mon-rh',
  };
  for (const [path, parent] of Object.entries(parents)) {
    assert.equal(rhScreenInfo(path).parent, parent, path);
    assert.equal(rhScreenInfo(path).showBack, true, path);
  }
  assert.equal(rhScreenInfo('/mon-rh/documents/').title, 'Mes documents');
});

test('A ter : barre basse sur l’accueil, « Vous » et ses onglets ; masquée ailleurs', async () => {
  for (const path of ['/mon-rh', '/rh', '/mon-rh/plus', '/rh/plus', '/mon-rh/presence', '/mon-rh/prestations', '/mon-rh/remunerations', '/rh/equipe', '/rh/presence', '/rh/remunerations'])
    assert.equal(rhScreenInfo(path).showBar, true, path);
  for (const path of ['/mon-rh/documents', '/rh/documents', '/mon-rh/parametres', '/mon-rh/notifications', '/rh/equipe/42/fiche', '/mon-rh/recu/9', '/mon-rh/conges', '/mon-rh/chat', '/mon-rh/retraits', '/rh/retraits', '/mon-rh/releve', '/rh/releves'])
    assert.equal(rhScreenInfo(path).showBar, false, path);
  // Les destinations de la barre sont exactement les onglets déclarés dans le shell.
  const shell = await src('components/redaction/redaction-shell.tsx');
  const tabs = [...shell.matchAll(/export const RH_MOBILE_(?:ADMIN|MY): NavItem\[\] = \[([\s\S]*?)\];/g)]
    .flatMap((match) => [...match[1].matchAll(/href: '([^']+)'/g)].map((item) => item[1]));
  assert.deepEqual([...tabs].sort(), [...RH_BAR_SCREENS].sort());
  assert.match(shell, /redaction-mobile-nav fixed z-40 lg:hidden \$\{rhBarHidden \? 'hidden' : ''\}/);
  assert.match(shell, /rhBarHidden \? 'pb-\[calc\(1\.5rem\+env\(safe-area-inset-bottom\)\)\]'/);
  assert.equal(rhScreenInfo('/mon-rh/parametres').showFab, false);
  assert.match(await src('components/redaction/rh/rh-chat-fab.tsx'), /screen\?\.showFab === false/);
});

test('A / A bis : en-tête par écran et même retour pour la flèche et le téléphone', async () => {
  const [shell, header, back, modal, sectionShell] = await Promise.all([
    src('components/redaction/redaction-shell.tsx'), src('components/redaction/rh/rh-mobile-header.tsx'),
    src('lib/redaction/rh/back-navigation.ts'), src('components/redaction/rh/rh-form-modal.tsx'), src('components/redaction/rh/rh-section-shell.tsx'),
  ]);
  assert.match(header, /aria-label="Retour"/);
  assert.match(header, /RH_GRADIENT_BAR/);
  assert.match(header, /text-center font-display/);
  assert.match(shell, /onBack=\{rhScreen\.showBack \? \(\) => goBackRh\(rhScreen\.parent/);
  assert.match(shell, /seedParentHistory\(/);
  assert.match(shell, /installNativeBackHandler\(/);
  assert.match(shell, /rhSubHeader && 'hidden'/);
  // L’entrée parente est inscrite hors état Next (rechargement propre), l’écran courant garde son état.
  assert.match(back, /replaceState\(\{ _N: true, __wabParent: true \}/);
  assert.match(back, /pushState\(\{ \.\.\.state, __wabSeeded: true \}/);
  assert.match(back, /window\.__wabHandleBack = \(\) =>/);
  assert.match(back, /export function goBackRh[\s\S]*window\.history\.back\(\)/);
  assert.match(back, /export function useUnsavedChangesGuard/);
  assert.match(modal, /useBackLayer\(open, \(\) => \{ if \(!busyRef\.current\) closeRef\.current\(\); \}\)/);
  assert.match(sectionShell, /rhScreenInfo\(pathname\)/);
  assert.doesNotMatch(sectionShell, /ADMIN_TITLES|MY_TITLES/);
});

test('B / C : catégories de notifications, valeurs par défaut et validation', async () => {
  const types = [...(await src('lib/redaction/rh/notifications.ts')).match(/export type RhNotificationType =([\s\S]*?);/)[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  assert.ok(types.length >= 15);
  for (const type of types) assert.ok(NOTIFICATION_CATEGORIES.includes(categoryForType(type)), type);
  assert.equal(categoryForManagerEvent('absence'), 'demandes_gestion');
  assert.deepEqual(Object.values(withDefaults({})), NOTIFICATION_CATEGORIES.map(() => true));
  assert.equal(withDefaults({ chat: false }).chat, false);
  assert.ok(!visibleCategories(false).some((info) => info.key === 'demandes_gestion'));
  assert.ok(visibleCategories(true).some((info) => info.key === 'demandes_gestion'));
  assert.deepEqual(parsePreferencesInput({ preferences: { chat: false, conges: true } }, false), { chat: false, conges: true });
  assert.equal(parsePreferencesInput({ preferences: { demandes_gestion: false } }, false), null);
  assert.equal(parsePreferencesInput({ preferences: { chat: 'non' } }, false), null);
  assert.equal(parsePreferencesInput({ preferences: { inconnu: true } }, true), null);
  assert.equal(parsePreferencesInput({ preferences: {} }, true), null);
  assert.equal(NOTIFICATION_CATEGORY_INFO.length, NOTIFICATION_CATEGORIES.length);

  const sql = await readFile(new URL('../docs/sql/rh-preferences-notifications.sql', import.meta.url), 'utf8');
  for (const key of NOTIFICATION_CATEGORIES) assert.match(sql, new RegExp(`'${key}'`));
  assert.match(sql, /absente de la table est ACTIVÉE/);
});

test('C : filtre d’envoi (push + e-mail) sans toucher à « Mes notifications »', async () => {
  const [database, chat, card, prefsDb, route] = await Promise.all([
    src('lib/redaction/rh/database.ts'), src('lib/redaction/rh/chat-push.ts'), src('app/api/redaction/rh/cartes/[id]/route.ts'),
    src('lib/redaction/rh/notification-preferences-db.ts'), src('app/api/redaction/rh/mon-espace/preferences/route.ts'),
  ]);
  // L’insertion in-app reste inconditionnelle ; le filtre est appliqué dans les fonctions d’envoi.
  assert.match(database, /INSERT INTO redaction_rh\.notifications[\s\S]*void pushRhDecisionForCollaborator/);
  assert.match(database, /if \(!\(await notificationAllowed\(email, categoryForType\(type\)\)\)\) return;/);
  assert.match(database, /filterAllowedEmails\(rows\.rows\.map/);
  assert.match(chat, /filterAllowedEmails\((?:allEmails|recipients), 'chat'\)/);
  assert.match(card, /notificationAllowed\(email,'documents'\)/);
  assert.match(prefsDb, /42P01/);
  assert.match(prefsDb, /notification_prefs_update/);
  assert.match(route, /export async function GET/);
  assert.match(route, /export async function PUT[\s\S]*validOrigin/);
});

test('B : page Préférences au style de la capture', async () => {
  const page = await src('components/redaction/rh/my-settings.tsx');
  for (const title of ['"Notifications"', '"Sécurité"', '"Apparence"', '"Langue"']) assert.match(page, new RegExp(`title=${title}`));
  assert.match(page, /role="switch" aria-checked=\{checked\}/);
  assert.match(page, /border-l-4 border-l-primary/);
  assert.match(page, /'Enregistrer'/);
  assert.match(page, /disabled=\{!dirty \|\| saving\}/);
  assert.match(page, /useUnsavedChangesGuard\(dirty\)/);
  assert.match(page, /const LANGUAGES = \[\{ value: 'fr', label: 'Français' \}\] as const;/);
  assert.match(page, /\{biometric && <>/);
  assert.match(page, /Changer le mot de passe/);
  for (const href of [
    '/mon-rh/parametres/fuseau-horaire',
    '/mon-rh/parametres/cache',
    '/mon-rh/parametres/pin',
    '/mon-rh/parametres/mot-de-passe',
    '/mon-rh/parametres/2fa',
    '/mon-rh/parametres/passkeys',
    '/mon-rh/parametres/biometrie',
  ]) {
    assert.match(page, new RegExp(href));
  }
  const myDash = await src('components/redaction/rh/my-rh-dashboard.tsx');
  assert.doesNotMatch(myDash, /WAB Infos · Mon RH/);
  assert.doesNotMatch(myDash, /Tableau de bord personnel/);
  assert.match(myDash, /href="\/mon-rh\/parametres"/);
  assert.match(myDash, /bellOnly/);
});

test('A bis niveau 2 : le retour Android délègue d’abord à la page (même contrat que la flèche)', async () => {
  const java = await readFile(new URL('../apps/reader-android/android/app/src/main/java/com/wabinfos/app/MainActivity.java', import.meta.url), 'utf8');
  assert.match(java, /getOnBackPressedDispatcher\(\)\.addCallback\(this, new OnBackPressedCallback\(true\)/);
  assert.match(java, /window\.__wabHandleBack\(\)\?'handled':'exit'/);
  assert.match(java, /if \("handled"\.equals\(result\)\) return;/);
  assert.match(java, /if \(!"exit"\.equals\(result\) && webView\.canGoBack\(\)\)/);
  assert.doesNotMatch(java, /public boolean onKeyDown/);
});

test('A ter niveau 3 : minimiser l’APK ne renvoie plus à l’accueil Rédaction', async () => {
  const java = await readFile(new URL('../apps/reader-android/android/app/src/main/java/com/wabinfos/app/MainActivity.java', import.meta.url), 'utf8');
  // La réouverture simple (singleTask, sans data ni notification) conserve la page courante.
  assert.match(java, /private boolean hasExplicitTarget\(Intent intent\) \{[\s\S]*?if \(intent\.getData\(\) != null\) return true;[\s\S]*?firstNotificationUrl\(intent\);[\s\S]*?\}/);
  const onNewIntent = java.match(/protected void onNewIntent\(Intent intent\) \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(onNewIntent, /if \(!hasExplicitTarget\(intent\)\) return;/);
  assert.doesNotMatch(onNewIntent, /resolveTargetUrl\(intent\)[\s\S]*?return;/);
  // Réouverture après recréation : Android restaure la page ; sinon l'URL mémorisée est reprise.
  const onCreate = java.match(/protected void onCreate\(Bundle savedInstanceState\) \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(onCreate, /savedInstanceState\.getString\(STATE_LAST_URL\)/);
  assert.match(onCreate, /showRestoredPage\(restoredUrl\)/);
  assert.match(java, /private void showRestoredPage\(String url\) \{\s*pendingRestoreUrl = url;/);
  assert.doesNotMatch(onCreate, /webView\.restoreState\(/);
  // Aucun rechargement de l'accueil sur une simple reprise.
  assert.doesNotMatch(onCreate, /loadUrlInWebView\(resolveTargetUrl\(getIntent\(\)\)\)/);
  assert.match(java, /protected void onSaveInstanceState\(Bundle outState\)/);
  assert.match(java, /getSharedPreferences\(PREFS_STATE, MODE_PRIVATE\)\.edit\(\)/);
  // La page de connexion, l'écran hors ligne et les hôtes tiers ne sont jamais restaurés.
  assert.match(java, /private boolean isLoginUrl\(String url\)/);
  assert.match(java, /url\.contains\("redaction-offline"\)/);
  assert.match(java, /private boolean isWabInfosPage\(String url\)/);
  assert.match(java, /lower\.endsWith\("\.wab-infos\.com"\)/);
  // La reprise disque est réservée à l'APK Rédaction (l'app Lecteurs reste sur l'accueil).
  assert.match(java, /String targetUrl = isRedactionProduct\(\) \? readLastPage\(\) : null;/);
});
