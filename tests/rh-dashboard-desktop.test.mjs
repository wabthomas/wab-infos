import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const readRh = (file) =>
  fs.readFileSync(path.join(process.cwd(), 'apps/redaction/src/components/redaction/rh', file), 'utf8');

const src = readRh('rh-dashboard.tsx');

test('RhDashboard separates mobile layout from desktop cockpit cleanly', () => {
  assert.match(src, /lg:hidden/);
  assert.match(src, /hidden space-y-6 lg:block/);
  assert.match(src, /aria-label="Indicateurs RH"/);
  assert.match(src, /aria-label="Statistiques RH"/);
  assert.match(src, /aria-label="Actions rapides RH"/);
  assert.match(src, /DashboardActivityChart/);
  assert.match(src, /DashboardDonutChart/);
  assert.match(src, /DashboardFinanceChart/);
  assert.match(src, /Activités récentes/);
  assert.match(src, /grid-cols-12 items-start gap-5/);
  assert.match(src, /Ouvrir la file complète/);
  assert.match(src, /Gestion &amp; administration/);
});

test('AuditJournal exposes smart search, domain filters, CSV export and pagination', () => {
  const audit = readRh('audit-journal.tsx');
  assert.match(audit, /RhTableSearch/);
  assert.match(audit, /RhTablePagination/);
  assert.match(audit, /describeAuditAction/);
  assert.match(audit, /Exporter CSV/);
});

test('RhDashboard desktop exposes prestations, absences, withdrawals, disputes and collaborators', () => {
  for (const label of [
    'Prestations à valider',
    'Congés & absences',
    'Retraits à traiter',
    'Contestations ouvertes',
    'Collaborateurs actifs',
  ]) {
    assert.match(src, new RegExp(label));
  }
});

test('Desktop RH pages use compact grids and concise copy without redundant hero banners', () => {
  const sectionShell = readRh('rh-section-shell.tsx');
  assert.doesNotMatch(sectionShell, /mode === 'admin' && pathname !== '\/rh'/);
  assert.doesNotMatch(sectionShell, /rounded-\[1\.75rem\]/);

  const collaborators = readRh('collaborators.tsx');
  assert.match(collaborators, /hidden overflow-x-auto rounded-xl border border-border lg:block/);
  assert.match(collaborators, /ariaLabel="Pagination des collaborateurs"/);
  assert.match(collaborators, /RhTableSearch/);
  assert.match(collaborators, /RhTablePagination/);
  assert.doesNotMatch(collaborators, /N’ajoutez pas ici de salaire/);

  const absences = readRh('absences.tsx');
  assert.match(absences, /overflow-x-auto rounded-xl border border-border/);
  assert.match(absences, /ariaLabel="Pagination des congés et absences"/);
  assert.doesNotMatch(absences, /Ne renseignez pas de données médicales/);

  const withdrawals = readRh('withdrawal-review.tsx');
  assert.match(withdrawals, /lg:grid lg:grid-cols-2 lg:gap-3/);
  assert.doesNotMatch(withdrawals, /Vérifiez le destinataire avant tout versement/);

  const attendance = readRh('attendance-review.tsx');
  assert.match(attendance, /grid gap-2\.5 lg:grid-cols-2/);
  assert.doesNotMatch(attendance, /Le repère « après 07:00 » est indicatif/);

  const activities = readRh('activities.tsx');
  assert.match(activities, /hidden overflow-x-auto rounded-xl border border-border lg:block/);
  assert.match(activities, /ariaLabel="Pagination des relevés journaliers"/);
  assert.doesNotMatch(activities, /Indicateur provisoire à partir de la date d’arrivée/);

  const prestationsTabs = readRh('rh-prestations-tabs.tsx');
  assert.match(prestationsTabs, /aria-label="Menu des prestations"/);
  assert.match(prestationsTabs, /lg:grid lg:grid-cols-\[220px_minmax\(0,1fr\)\]/);

  const ytAdmin = readRh('youtube-performance-admin.tsx');
  assert.match(ytAdmin, /hidden overflow-x-auto rounded-xl border border-border lg:block/);
  assert.match(ytAdmin, /openActionId === item\.id/);
  assert.match(ytAdmin, /RhTablePagination/);
  assert.match(ytAdmin, /RhTableSearch/);

  const controls = readRh('rh-table-controls.tsx');
  assert.match(controls, /aria-label="Lignes par page"/);
  assert.match(controls, /matchesSearchQuery/);

  assert.match(attendance, /ariaLabel="Pagination des pointages"/);
  assert.match(attendance, /aria-label="Onglets de présence"/);
  assert.match(attendance, /RhTableSearch/);

  const submissions = readRh('submission-review.tsx');
  assert.match(submissions, /RhTableSearch/);
  assert.match(submissions, /RhTablePagination/);

  const absencesSrc = readRh('absences.tsx');
  assert.match(absencesSrc, /RhTableSearch/);
  assert.match(absencesSrc, /RhTablePagination/);

  const activitiesSrc = readRh('activities.tsx');
  assert.match(activitiesSrc, /RhTableSearch/);
  assert.match(activitiesSrc, /RhTablePagination/);

  const rapportsTabs = readRh('rh-rapports-tabs.tsx');
  assert.match(rapportsTabs, /aria-label="Menu des rapports"/);
  assert.match(rapportsTabs, /lg:grid lg:grid-cols-\[220px_minmax\(0,1fr\)\]/);

  const monthlyReports = readRh('monthly-reports.tsx');
  assert.match(monthlyReports, /RhTableSearch/);
  assert.match(monthlyReports, /RhTablePagination/);
  assert.match(monthlyReports, /aria-label="Onglets du rapport mensuel"/);

  const recordSheets = readRh('record-sheets.tsx');
  assert.match(recordSheets, /RhTableSearch/);
  assert.match(recordSheets, /RhTablePagination/);
});
