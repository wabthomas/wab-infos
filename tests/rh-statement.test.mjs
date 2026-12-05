import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  buildStatement, lastDayOfMonth, monthName, statementFileName, statementForCurrency, statementRange,
} from '../apps/redaction/src/lib/redaction/rh/statement.ts';
import { RH_GRADIENT_BAR, RH_GRADIENT_FINANCE } from '../apps/redaction/src/lib/redaction/rh/brand.ts';

const src = (path) => readFile(new URL(`../apps/redaction/src/${path}`, import.meta.url), 'utf8');

const baseInput = (overrides = {}) => ({
  period: 'year',
  value: '2026',
  openingBalances: [{ currency: 'CDF', opening: '5000000', throughMonth: '2026-10' }],
  movements: [
    { kind: 'remuneration', date: '2026-09-01', currency: 'CDF', amountMinor: '450000', direction: 'credit', label: 'Rémunération de septembre 2026', reference: 'REM-202609-CDF' },
    { kind: 'remuneration', date: '2026-11-01', currency: 'CDF', amountMinor: '480000', direction: 'credit', label: 'Rémunération de novembre 2026', reference: 'REM-202611-CDF' },
    { kind: 'adjustment', date: '2026-12-05', currency: 'CDF', amountMinor: '75000', direction: 'credit', label: 'Prime exceptionnelle', reference: 'AJ-46B08B06' },
    { kind: 'adjustment', date: '2026-12-06', currency: 'CDF', amountMinor: '25000', direction: 'debit', label: 'Correction de trop-perçu', reference: 'AJ-99999999' },
    { kind: 'remuneration', date: '2025-12-01', currency: 'CDF', amountMinor: '100000', direction: 'credit', label: 'Hors période', reference: 'REM-202512-CDF' },
  ],
  withdrawals: [
    { date: '2026-11-20', currency: 'CDF', amountMinor: '300000', method: 'mobile_money', status: 'paid', reference: 'MM-1' },
    { date: '2026-12-04', currency: 'CDF', amountMinor: '1500000', method: 'mobile_money', status: 'pending', reference: '#FCB68585' },
    { date: '2026-09-10', currency: 'CDF', amountMinor: '900000', method: 'virement', status: 'paid', reference: 'VIR-1' },
  ],
  ...overrides,
});

test('périodes : bornes exactes et libellés français', () => {
  assert.deepEqual(statementRange('month', '2026-02'), { from: '2026-02-01', to: '2026-03-01', label: 'février 2026' });
  assert.deepEqual(statementRange('month', '2026-12'), { from: '2026-12-01', to: '2027-01-01', label: 'décembre 2026' });
  assert.deepEqual(statementRange('year', '2026'), { from: '2026-01-01', to: '2027-01-01', label: 'année 2026' });
  for (const invalid of ['2026-13', '2026-1', '20260', '1899-05', '2026-00']) assert.equal(statementRange('month', invalid), null, invalid);
  assert.equal(statementRange('year', '26'), null);
  assert.equal(statementRange('year', '1899'), null);
  assert.equal(lastDayOfMonth('2026-02'), '2026-02-28');
  assert.equal(lastDayOfMonth('2028-02'), '2028-02-29');
  assert.equal(monthName('2026-11'), 'novembre 2026');
});

test('ouverture couvrant une partie de la période : seuls les mois postérieurs comptent', () => {
  const statement = buildStatement(baseInput(), '2026-12-05');
  assert.deepEqual(statement.movements.map((row) => row.reference), ['REM-202611-CDF', 'AJ-46B08B06', 'AJ-99999999']);
  assert.deepEqual(statement.withdrawals.map((row) => row.reference), ['MM-1', '#FCB68585']);
  const total = statement.totals[0];
  assert.equal(total.remunerationCredits, '480000');
  assert.equal(total.adjustmentCredits, '75000');
  assert.equal(total.adjustmentDebits, '25000');
  assert.equal(total.withdrawnPaid, '300000');
  assert.equal(total.withdrawnReserved, '1500000');
  assert.equal(total.coveredBeyond, false);
  assert.equal(total.closing, String(5000000 + 480000 + 75000 - 25000 - 300000));
});

test('aucun solde initial : la clôture reste non établie, jamais un zéro inventé', () => {
  const statement = buildStatement(baseInput({ openingBalances: [{ currency: 'USD', opening: null, throughMonth: null }] }), '2026-12-05');
  const total = statement.totals[0];
  assert.equal(total.opening, null);
  assert.equal(total.closing, null);
  assert.equal(total.remunerationCredits, '0');
});

test('ouverture postérieure à la période : clôture non établie et période non couverte', () => {
  const statement = buildStatement(baseInput({ period: 'month', value: '2026-03' }), '2026-12-05');
  const total = statement.totals[0];
  assert.equal(total.coveredBeyond, true);
  assert.equal(total.closing, null);
  assert.equal(statement.movements.length, 0);
  assert.equal(statementForCurrency(statement, 'CDF').totals.length, 1);
  assert.equal(statementForCurrency(statement, 'USD').totals.length, 0);
});

test('nom de fichier et filtre par devise', () => {
  assert.equal(statementFileName('month', '2026-11', 'CDF'), 'releve-2026-11-cdf-mensuel.pdf');
  assert.equal(statementFileName('year', '2026', 'USD'), 'releve-2026-usd-annuel.pdf');
  const statement = buildStatement(baseInput(), '2026-12-05');
  const filtered = statementForCurrency(statement, 'USD');
  assert.deepEqual(filtered.movements, []);
  assert.deepEqual(filtered.totals, []);
  assert.equal(filtered.label, statement.label);
});

test('les bandeaux financiers passent au bleu dominant, les autres restent rouges', async () => {
  assert.match(RH_GRADIENT_FINANCE, /from-\[#2563eb\] via-\[#14213d\] to-\[#0b2545\]/);
  assert.ok(RH_GRADIENT_FINANCE.indexOf('2563eb') < RH_GRADIENT_FINANCE.indexOf('0b2545'));
  assert.doesNotMatch(RH_GRADIENT_FINANCE, /c41e3a/);
  assert.match(RH_GRADIENT_BAR, /from-\[#c41e3a\] via-\[#9e172e\] to-\[#1d3557\]/);
  const [remunerations, withdrawals, review] = await Promise.all([
    src('components/redaction/rh/my-remunerations.tsx'),
    src('components/redaction/rh/my-withdrawals.tsx'),
    src('components/redaction/rh/withdrawal-review.tsx'),
  ]);
  for (const view of [remunerations, withdrawals, review]) assert.match(view, /<BalanceHero/);
  const hero = await src('components/redaction/rh/balance-hero.tsx');
  assert.match(hero, /\$\{RH_GRADIENT_FINANCE\}/);
});

test('solde masqué par défaut, œil rond blanc, titre normal avec portefeuille', async () => {
  const hero = await src('components/redaction/rh/balance-hero.tsx');
  // Masqué par défaut : la visibilité n'est vraie que si l'utilisateur l'a explicitement demandée.
  assert.match(hero, /useState\(false\)/);
  assert.match(hero, /window\.localStorage\.getItem\(STORAGE_KEY\) === '1'/);
  // Le titre n'est plus en majuscules et porte l'icône portefeuille.
  assert.doesNotMatch(hero, /uppercase[^"']*Mon solde disponible/);
  assert.match(hero, /Mon solde disponible/);
  assert.match(hero, /<Wallet className="h-4 w-4 shrink-0"/);
  // Icône œil dans un cercle blanc, à côté du montant.
  assert.match(hero, /rounded-full bg-white text-slate-900/);
  assert.match(hero, /aria-label=\{visible \? `Masquer le \$\{label\}` : `Afficher le \$\{label\}`\}/);
  // Les tuiles de détail suivent le masquage : aucun montant ne fuit.
  assert.equal((hero.match(/'••••'/g) ?? []).length >= 4, true);
});

test('écrans de relevé : mensuel/annuel, impression et PDF avec sceau', async () => {
  const [view, pdf, adminPdf, selfPdf, page, headers] = await Promise.all([
    src('components/redaction/rh/statement-view.tsx'),
    src('lib/redaction/rh/statement-pdf.ts'),
    src('app/api/redaction/rh/releves/pdf/route.ts'),
    src('app/api/redaction/rh/mon-espace/releve/pdf/route.ts'),
    src('app/(editor)/mon-rh/releve/page.tsx'),
    src('lib/redaction/rh/statement-document.ts'),
  ]);
  // Tri mensuel ou annuel dans l'interface.
  assert.match(view, /'Mensuel' : 'Annuel'/);
  assert.match(view, /Télécharger le PDF/);
  assert.match(view, /Imprimer/);
  // Le PDF reprend l'entête et le pied de page de l'entreprise, le sceau et la signature.
  assert.match(pdf, /branding\.header/);
  assert.match(pdf, /branding\.footer/);
  assert.match(pdf, /image\(branding\.seal/);
  assert.match(pdf, /image\(branding\.signature/);
  assert.match(pdf, /RELEVÉ DE COMPTE/);
  assert.match(pdf, /ARRÊTÉ DU COMPTE/);
  // Chaque route exige ses droits et sert un PDF non mis en cache.
  assert.match(adminPdf, /requireRhPermission\('finance_read'\)/);
  assert.match(selfPdf, /requireRhPrincipal\(\)/);
  for (const route of [adminPdf, selfPdf]) assert.match(route, /statementPdfHeaders/);
  assert.match(headers, /'Cache-Control': 'private, no-store, max-age=0'/);
  assert.match(headers, /'Content-Type': 'application\/pdf'/);
  assert.match(headers, /'X-Robots-Tag': 'noindex, nofollow'/);
  assert.match(page, /StatementView variant="self"/);
});

test('onglet Paiement de la barre basse : page Rémunérations', async () => {
  const [shell, screens] = await Promise.all([
    src('components/redaction/redaction-shell.tsx'),
    src('lib/redaction/rh/rh-screens.ts'),
  ]);
  const tabs = [...shell.matchAll(/export const RH_MOBILE_(?:ADMIN|MY): NavItem\[\] = \[([\s\S]*?)\];/g)]
    .flatMap((match) => [...match[1].matchAll(/href: '([^']+)', label: '([^']+)'/g)].map((item) => [item[1], item[2]]));
  const payment = tabs.filter(([, label]) => label === 'Paiement');
  assert.equal(payment.length, 2);
  assert.deepEqual(payment.map(([href]) => href).sort(), ['/mon-rh/remunerations', '/rh/remunerations']);
  for (const route of ['/mon-rh/remunerations', '/rh/remunerations']) {
    assert.equal(screens.includes(`'${route}'`), true, route);
  }
  assert.equal(shell.includes("href: '/mon-rh/retraits', label: 'Paiement'"), false);
});
