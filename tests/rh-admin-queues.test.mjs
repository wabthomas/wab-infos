import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { QUEUE_LIMIT, QUEUE_PARAM, QUEUE_VALUE, daysInclusive, formatDays, isQueueRequest, queueUrl, shortDate, STATUS_TONE } from '../apps/redaction/src/lib/redaction/rh/queues.ts';
import { rhScreenInfo } from '../apps/redaction/src/lib/redaction/rh/rh-screens.ts';

const src = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');

test('5a : paramètre de file, durées et dates (aucune valeur inventée)', () => {
  assert.equal(QUEUE_PARAM, 'file');
  assert.equal(QUEUE_VALUE, 'a-traiter');
  assert.equal(QUEUE_LIMIT, 100);
  assert.equal(isQueueRequest(new URLSearchParams('file=a-traiter')), true);
  for (const query of ['', 'file=tout', 'collaboratorId=x', 'file=A-TRAITER']) assert.equal(isQueueRequest(new URLSearchParams(query)), false, query);
  assert.equal(queueUrl('/api/redaction/rh/absences'), '/api/redaction/rh/absences?file=a-traiter');
  assert.equal(daysInclusive('2026-12-01', '2026-12-01'), 1);
  assert.equal(daysInclusive('2026-12-30', '2027-01-02'), 4);
  assert.equal(daysInclusive('2026-12-05', '2026-12-01'), null);
  assert.equal(daysInclusive('xx', '2026-12-01'), null);
  assert.equal(formatDays(null), 'Durée non établie');
  assert.equal(formatDays(1), '1 jour');
  assert.equal(formatDays(3), '3 jours');
  assert.equal(shortDate('2026-12-02'), '02/12/2026');
  assert.equal(STATUS_TONE.pending, 'amber');
});

test('5a : requêtes de file — dossiers actifs, en attente, plus anciennes d’abord, limitées', async () => {
  const database = await src('lib/redaction/rh/database.ts');
  for (const name of ['listPendingAbsences', 'listPendingSubmissions']) {
    const body = database.slice(database.indexOf(`export async function ${name}`), database.indexOf('\n}\n', database.indexOf(`export async function ${name}`)));
    assert.match(body, /status='pending' AND NOT c\.archived/, name);
    assert.match(body, /ORDER BY [a-z]\.(start_date|activity_date) ASC/, name);
    assert.match(body, /LIMIT \$\{QUEUE_LIMIT\}/, name);
    assert.match(body, /JOIN redaction_rh\.collaborators c/, name);
  }
});

test('5a : mêmes droits, même route PATCH ; la file ne remplace pas la vue par collaborateur', async () => {
  const [absencesRoute, declarationsRoute] = await Promise.all([src('app/api/redaction/rh/absences/route.ts'), src('app/api/redaction/rh/declarations/route.ts')]);
  for (const [route, fn] of [[absencesRoute, 'listPendingAbsences'], [declarationsRoute, 'listPendingSubmissions']]) {
    const get = route.slice(route.indexOf('export async function GET'), route.indexOf('export async function', route.indexOf('export async function GET') + 10));
    assert.ok(get.indexOf("requireRhPermission('hr_manage')") < get.indexOf('isQueueRequest'), 'droit vérifié avant la file');
    assert.match(get, new RegExp(`isQueueRequest\\(new URL\\(request\\.url\\)\\.searchParams\\)\\) return json\\(\\{ \\w+: await ${fn}\\(\\) \\}\\)`));
    assert.match(get, /isUuid\(collaboratorId\)/, 'comportement actuel conservé');
  }
});

test('5a : Congés — onglets mobiles, panneau de décision, formulaire en panneau', async () => {
  const absences = await src('components/redaction/rh/absences.tsx');
  assert.match(absences, /useState<'queue' \| 'person'>\('queue'\)/);
  assert.match(absences, /<RhSegmentedTabs label="Affichage des congés" className="lg:hidden"/);
  assert.match(absences, /tab === 'queue' \? 'lg:hidden' : 'hidden'/);
  assert.match(absences, /tab === 'person' \? 'space-y-4' : 'space-y-4 max-lg:hidden'/);
  assert.match(absences, /queueUrl\('\/api\/redaction\/rh\/absences'\)/);
  // La décision de la file réutilise la validation et la route PATCH existantes.
  assert.match(absences, /decideFromSheet[\s\S]*validateDecision\(\{ decision, note: sheetNote \}\)[\s\S]*send\('PATCH', \{ \.\.\.payload, id: selected\.id, version: selected\.version \}/);
  assert.match(absences, /<div className="hidden lg:block">\{requestForm\}<\/div>/);
  assert.match(absences, /<RhStickyAction label="Enregistrer une demande"/);
});

test('5a : Prestations — 3 onglets mobiles, file des déclarations, déclaration en panneau', async () => {
  const [tabs, page, review, kit] = await Promise.all([
    src('components/redaction/rh/rh-prestations-tabs.tsx'), src('app/(editor)/rh/prestations/page.tsx'),
    src('components/redaction/rh/submission-review.tsx'), src('components/redaction/rh/rh-mobile-kit.tsx'),
  ]);
  assert.match(tabs, /label: 'À valider'/);
  assert.match(tabs, /label: 'Relevés'/);
  assert.match(tabs, /label: 'YouTube'/);
  assert.match(tabs, /'#performances-youtube'\) setTab\('youtube'\)/);
  assert.match(tabs, /tab === value \? '' : 'max-lg:hidden'/);
  assert.match(page, /<RhPrestationsTabs/);
  assert.match(review, /queueUrl\('\/api\/redaction\/rh\/declarations'\)/);
  assert.match(review, /if \(await decide\(selected, decision, sheetNote\)\)/);
  assert.match(review, /<RhStickyAction label="Déclarer pour un collaborateur"/);
  assert.match(review, /hidden rounded-lg border border-dashed border-primary\/40 bg-primary\/\[0\.03\] p-3 lg:block/);
  // Refus impossible sans motif dans le panneau.
  assert.match(kit, /const rejectBlocked = !note\.trim\(\);/);
  assert.match(kit, /disabled=\{busy \|\| rejectBlocked\}/);
  // Écrans avec bouton fixé en bas : pas de bouton flottant par-dessus.
  for (const path of ['/rh/conges', '/rh/prestations']) assert.equal(rhScreenInfo(path).showFab, false, path);
});
