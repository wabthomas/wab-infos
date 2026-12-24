import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { CONTRACT_SCORE_MAXIMA, contractAmountForScore } from '../apps/redaction/src/lib/redaction/rh/contract-score.ts';
import { JOURNALIST_GRID, TECHNICIAN_GRID, amountForScore, gridForRole, gridForKey } from '../apps/redaction/src/lib/redaction/rh/score-grids.ts';
import { MISSING_JUSTIFICATION } from '../apps/redaction/src/lib/redaction/rh/monthly-report.ts';
import { MONTHLY_REPORT_SYSTEM_PROMPT } from '../apps/redaction/src/lib/redaction/rh/monthly-report-prompt.ts';
import {
  assessFraming, buildGrid, computeMonthlyFacts, deriveBareme, humanScoresFrom, indicativeExpectedDays, isReportMonth,
  minorToDecimal, monthLabel, parseHumanDraft, previousMonth, reportContentHash, reportDocumentHash, reportGrid, totalForGrid,
  validateAiAnalysis, validReportText,
} from '../apps/redaction/src/lib/redaction/rh/monthly-report.ts';

const contract = { type: 'CDD', statut: 'accepted', dateEffet: '2026-01-15', dateFin: '2027-01-14' };
const report = 'Synthèse\nAu cours du mois, vous avez assuré plusieurs émissions et reportages enregistrés dans votre dossier.\nActivités du mois\nDétail factuel.';

function baseInput(overrides = {}) {
  return {
    periode: '2026-11', dateGeneration: '2026-12-02',
    collaborateur: { prenom: 'Aline', nom: 'Kabongo', fonction: 'Journaliste', equipe: 'Rédaction', statutCollaboration: 'En poste', dateArrivee: '2026-01-15' },
    contrat: null,
    grille: buildGrid(JOURNALIST_GRID),
    calendrier: { joursAttendus: indicativeExpectedDays('2026-11'), exceptions: [], source: 'indicatif' },
    activites: [
      { date: '2026-11-02', statut: 'effectuee', description: 'Émission' },
      { date: '2026-11-03', statut: 'absence_signalee', description: '' },
    ],
    declarations: [
      { date: '2026-11-04', description: 'Reportage', type: 'reportage', statut: 'approved', noteDecision: '' },
      { date: '2026-11-05', description: 'Montage', type: null, statut: 'pending', noteDecision: '' },
      { date: '2026-11-06', description: 'Doublon', type: null, statut: 'rejected', noteDecision: '' },
    ],
    pointages: [{ date: '2026-11-02', arrivee: '08:00', depart: '17:00', note: '' }, { date: '2026-11-04', arrivee: '08:10', depart: null, note: '' }],
    correctionsPointage: null,
    absences: [{ debut: '2026-11-09', fin: '2026-11-10', categorie: 'Congé', statut: 'approved', noteDecision: '' }],
    videos: [
      { titre: 'A', url: 'u', role: 'Présentatrice', datePrestation: '2026-11-02', statutContribution: 'approved', statutPrestation: 'approved', vues: '1500', jaime: '80', commentaires: '10', dateReleve: '2026-11-30', indisponible: false, prime: null },
      { titre: 'B', url: 'u', role: 'Présentatrice', datePrestation: '2026-11-04', statutContribution: 'approved', statutPrestation: 'approved', vues: '20', jaime: null, commentaires: '1', dateReleve: '2026-11-30', indisponible: false, prime: null },
      { titre: 'C', url: 'u', role: 'Présentatrice', datePrestation: '2026-11-05', statutContribution: 'pending', statutPrestation: 'pending', vues: null, jaime: null, commentaires: null, dateReleve: null, indisponible: false, prime: null },
    ],
    notesEvaluateur: {}, remunerationExistante: null, contestations: [], instructionsRH: '',
    cadrageServeur: assessFraming({ month: '2026-11', today: '2026-12-02', contract, grid: JOURNALIST_GRID }),
    ...overrides,
  };
}
function context(overrides = {}) {
  const input = baseInput();
  return {
    month: '2026-11', grid: JOURNALIST_GRID, framing: input.cadrageServeur, facts: computeMonthlyFacts(input),
    sourceJoursAttendus: 'indicatif', ...overrides,
  };
}
const component = (cle, points, statut = 'estimation_ia', extra = {}) => ({ cle, points, statut, justification: `Justification ${cle}`, clause: 'Article 9', preuves: ['02/11 émission'], ...extra });

test('le prompt du code est la copie exacte de la documentation', async () => {
  const md = (await readFile(new URL('../docs/rh-prompt-rapport-mensuel.md', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  assert.equal(MONTHLY_REPORT_SYSTEM_PROMPT, md.match(/```text\n([\s\S]*?)\n```/)[1]);
  assert.match(MONTHLY_REPORT_SYSTEM_PROMPT, /cadrageServeur/);
});

test('période, libellés et jours attendus indicatifs (lundi au samedi, bornés au contrat)', () => {
  assert.equal(isReportMonth('2026-11'), true);
  assert.equal(isReportMonth('2026-13'), false);
  assert.equal(previousMonth('2026-12-02'), '2026-11');
  assert.equal(previousMonth('2027-01-05'), '2026-12');
  assert.equal(monthLabel('2026-11'), 'novembre 2026');
  assert.equal(indicativeExpectedDays('2026-11').length, 25);
  assert.equal(indicativeExpectedDays('2026-11').includes('2026-11-01'), false); // dimanche
  assert.equal(indicativeExpectedDays('2026-11', { dateEffet: '2026-11-10', dateFin: null }).length, 18);
});

test('barème dérivé de contract-score.ts, sans saisie manuelle', () => {
  assert.equal(minorToDecimal('4000'), '40.00');
  assert.equal(minorToDecimal('5'), '0.05');
  assert.deepEqual(deriveBareme(contractAmountForScore).map((row) => [row.noteMin, row.noteMax, row.montant]), [
    [0, 59, '40.00'], [60, 69, '50.00'], [70, 79, '65.00'], [80, 89, '80.00'], [90, 100, '100.00'],
  ]);
});

test('cadrage : pas de montant sans contrat approuvé, mois terminé et complet, ni hors CDD', () => {
  const frame = (overrides = {}) => assessFraming({ month: '2026-11', today: '2026-12-02', contract, grid: JOURNALIST_GRID, ...overrides });
  assert.equal(frame().baremeApplicable, true);
  assert.equal(frame({ today: '2026-11-30' }).baremeApplicable, false);
  assert.equal(frame({ contract: null }).baremeApplicable, false);
  assert.equal(frame({ contract: { ...contract, statut: 'pending_approval' } }).baremeApplicable, false);
  const partial = frame({ contract: { ...contract, dateEffet: '2026-11-10' } });
  assert.equal(partial.moisPartiel, true);
  assert.equal(partial.baremeApplicable, false);
  assert.match(partial.motifs.join(' '), /prorata/);
  assert.equal(frame({ contract: { ...contract, type: 'CDI', dateFin: null } }).baremeApplicable, false);
  const uncovered = frame({ grid: null });
  assert.equal(uncovered.baremeApplicable, false);
  assert.match(uncovered.motifs.join(' '), /aucune grille|Aucune grille/);
});

test('faits calculés : une donnée manquante reste null, jamais 0', () => {
  const facts = computeMonthlyFacts(baseInput());
  assert.equal(facts.prestationsEffectuees, 1);
  assert.equal(facts.absencesSignalees, 1);
  assert.deepEqual([facts.declarationsValidees, facts.declarationsEnAttente, facts.declarationsRefusees], [1, 1, 1]);
  assert.deepEqual([facts.pointagesComplets, facts.pointagesIncomplets], [1, 1]);
  assert.equal(facts.correctionsApprouvees, null);
  assert.equal(facts.youtube.contributionsValidees, 2);
  assert.equal(facts.youtube.contributionsEnAttente, 1);
  assert.equal(facts.youtube.vues, '1520');
  assert.equal(facts.youtube.jaime, null); // une valeur manquante : total non communiqué
  // Jours couverts : relevés, déclarations non refusées, absences approuvées.
  for (const date of ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-09', '2026-11-10']) assert.equal(facts.joursSansReleve.includes(date), false);
  assert.equal(facts.joursSansReleve.includes('2026-11-06'), true); // déclaration refusée
  const empty = computeMonthlyFacts(baseInput({ activites: null, declarations: null, videos: null }));
  assert.equal(empty.prestationsEffectuees, null);
  assert.deepEqual(empty.joursSansReleve, []);
  assert.equal(empty.youtube.disponible, false);
  assert.equal(empty.youtube.vues, null);
  assert.equal(empty.declarationsParType, null); // aucune source : « non communiqué », jamais 0
  assert.equal(empty.debats, null);
});

test("faits : répartition par type d'émission et débats constatés vs attendus indicatifs", () => {
  const facts = computeMonthlyFacts(baseInput({ declarations: [
    { date: '2026-11-02', description: 'Débat finances publiques', type: 'debat', statut: 'approved', noteDecision: '' },
    { date: '2026-11-03', description: 'Décryptage', type: 'decryptage', statut: 'pending', noteDecision: '' },
    { date: '2026-11-04', description: 'Débat en attente de validation', type: 'debat', statut: 'pending', noteDecision: '' },
    { date: '2026-11-05', description: 'Reportage', type: 'reportage', statut: 'approved', noteDecision: '' },
    { date: '2026-11-06', description: 'Sans type précisé', type: null, statut: 'approved', noteDecision: '' },
    { date: '2026-11-09', description: 'Débat refusé', type: 'debat', statut: 'rejected', noteDecision: '' },
    { date: '2026-11-10', description: 'Débat annulé', type: 'debat', statut: 'cancelled', noteDecision: '' },
  ] }));
  // Refusées et annulées exclues ; les types sans déclaration sont omis.
  const parType = Object.fromEntries(facts.declarationsParType.map((item) => [item.type, item]));
  assert.deepEqual([parType.debat.total, parType.debat.validees], [2, 1]); // 1 approuvée + 1 en attente ; refusée et annulée exclues
  assert.equal(parType.decryptage.total, 1);
  assert.equal(parType.reportage.total, 1);
  assert.equal(parType.non_precise.total, 1);
  assert.equal(parType.actualite, undefined);
  // Novembre 2026 : 5 semaines couvertes (lundis 2, 9, 16, 23, 30) → 5 débats attendus à titre indicatif.
  assert.deepEqual(facts.debats, { constates: 2, validees: 1, attendusIndicatifs: 5, semainesCouvertes: 5 });
});

test('réponse IA : total et montant recalculés, faits du serveur, statuts corrigés', () => {
  const raw = {
    statut: 'complet', resume: 'Mois actif.', confiance: { niveau: 'moyenne', motif: 'Pas de calendrier.' },
    activites: { prestationsEffectuees: 99, repartition: [{ nature: 'Émission', nombre: 1, exemples: ['02/11'] }], synthese: 'Synthèse.' },
    evaluation: { total: 95, composantes: [
      component('youtube', 30), component('quality', 20), component('production', 18), component('interviews', 12),
    ] },
    remuneration: { montantPropose: '100.00', reserve: 'court' },
    rapportCollaborateur: `## Synthèse\n**Au cours du mois**, vous avez assuré plusieurs émissions et reportages enregistrés.\n- Détail factuel complémentaire.`,
  };
  const result = validateAiAnalysis(raw, context());
  assert.ok(result);
  assert.equal(result.faits.prestationsEffectuees, 1); // jamais le chiffre de l’IA
  assert.equal(result.evaluation.total, 80);
  assert.equal(result.remuneration.montantPropose, '8000');
  assert.deepEqual(result.remuneration.tranche, { noteMin: 80, noteMax: 89 });
  assert.equal(result.evaluation.composantes[1].statut, 'estimation_ia'); // l’IA ne peut pas se dire « humain »
  assert.ok(result.correctionsServeur.some((item) => /Total recalculé/.test(item)));
  assert.ok(result.remuneration.reserve.length > 40);
  assert.equal(result.statut, 'complet');
  assert.doesNotMatch(result.rapportCollaborateur, /[#*]|^- /m);
  assert.match(result.rapportCollaborateur, /^Synthèse\nAu cours du mois/);
});

test('réponse IA : notes hors grille ignorées, composantes manquantes à compléter, pas de montant hors cadrage', () => {
  const raw = {
    statut: 'complet',
    evaluation: { composantes: [component('youtube', 41), component('quality', 2.5), component('production', 10)] },
    remuneration: { montantPropose: '50.00' },
    rapportCollaborateur: report,
  };
  const framing = assessFraming({ month: '2026-11', today: '2026-12-02', contract: { ...contract, dateEffet: '2026-11-10' } });
  const result = validateAiAnalysis(raw, context({ framing }));
  assert.ok(result);
  assert.deepEqual(result.evaluation.composantes.map((item) => [item.points, item.statut]), [[null, 'a_completer'], [null, 'a_completer'], [10, 'estimation_ia'], [null, 'a_completer']]);
  assert.equal(result.evaluation.total, null);
  assert.equal(result.remuneration.montantPropose, null);
  assert.equal(result.remuneration.devise, null);
  assert.equal(result.remuneration.baremeConnu, false);
  assert.equal(result.statut, 'incomplet');
  assert.ok(result.correctionsServeur.some((item) => /Montant proposé par l’IA supprimé/.test(item)));
});

test('réponse IA : fourchette de montant issue des fourchettes de notes ; notes humaines prioritaires', () => {
  const raw = {
    statut: 'incomplet',
    evaluation: { composantes: [
      component('youtube', null, 'a_completer', { fourchette: [25, 35] }), component('quality', 20), component('production', 18), component('interviews', 12),
    ] },
    rapportCollaborateur: report,
  };
  const ranged = validateAiAnalysis(raw, context());
  assert.equal(ranged.evaluation.total, null);
  assert.deepEqual(ranged.remuneration.fourchetteMontant, ['6500', '8000']);
  const human = validateAiAnalysis(raw, context({ humanScores: { youtube: { points: 38, justification: 'Analytics vérifiés.' } } }));
  assert.equal(human.evaluation.composantes[0].statut, 'valide_humain');
  assert.equal(human.evaluation.total, 88);
  assert.equal(human.evaluation.sourceNotes, 'mixte');
  assert.equal(human.remuneration.montantPropose, '8000');
});

test('réponse IA inexploitable : refusée', () => {
  assert.equal(validateAiAnalysis(null, context()), null);
  assert.equal(validateAiAnalysis({ rapportCollaborateur: 'trop court' }, context()), null);
  assert.equal(validateAiAnalysis('texte', context()), null);
});

test('saisie humaine : notes facultatives en brouillon, plafonnées et entières', () => {
  const draft = parseHumanDraft({ scores: { youtube: 30, quality: null }, notes: { youtube: ' Vérifié ' } }, JOURNALIST_GRID);
  assert.deepEqual(draft.scores, { youtube: 30, quality: null, production: null, interviews: null });
  assert.equal(draft.notes.youtube, 'Vérifié');
  assert.equal(parseHumanDraft({ scores: { youtube: 41 } }, JOURNALIST_GRID), null);
  assert.equal(parseHumanDraft({ scores: { interviews: 1.5 } }, JOURNALIST_GRID), null);
  assert.equal(parseHumanDraft({ notes: { quality: 'a\u0007b' } }, JOURNALIST_GRID), null);
  assert.deepEqual(humanScoresFrom(JOURNALIST_GRID, { scores: { youtube: 30, quality: 20 }, notes: { youtube: 'ok', quality: '' } }), {
    youtube: { points: 30, justification: 'ok' }, quality: { points: 20, justification: MISSING_JUSTIFICATION },
  });
  assert.equal(validReportText('court'), null);
  assert.equal(validReportText(report), report);
});

test('schéma : un seul rapport actif par mois, validation et envoi traçables', async () => {
  const db = new PGlite();
  const person = '0d3c8f2e-5b1a-4c7d-9e8f-1a2b3c4d5e6f';
  try {
    await db.exec('CREATE SCHEMA redaction_rh; CREATE TABLE redaction_rh.collaborators(id uuid PRIMARY KEY); CREATE TABLE redaction_rh.contract_cases(id uuid PRIMARY KEY);');
    await db.query('INSERT INTO redaction_rh.collaborators(id) VALUES($1)', [person]);
    await db.exec(await readFile(new URL('../docs/sql/rh-rapports-mensuels.sql', import.meta.url), 'utf8'));
    const insert = (id, period = '2026-11-01') => db.query(`INSERT INTO redaction_rh.monthly_reports(id,collaborator_id,period,analysis,report_text,generated_by) VALUES($1,$2,$3,'{}','Rapport','admin@example.test')`, [id, person, period]);
    const first = '11111111-1111-4111-8111-111111111111';
    await insert(first);
    await assert.rejects(() => insert('22222222-2222-4222-8222-222222222222'));
    await assert.rejects(() => insert('33333333-3333-4333-8333-333333333333', '2026-11-02'));
    await assert.rejects(() => db.query("UPDATE redaction_rh.monthly_reports SET status='validated' WHERE id=$1", [first]));
    await assert.rejects(() => db.query("UPDATE redaction_rh.monthly_reports SET amount_minor=8000 WHERE id=$1", [first]));
    const validated = await db.query(`UPDATE redaction_rh.monthly_reports SET status='validated', scores='{"youtube":30}', score_notes='{}', total=80, amount_minor=8000, currency='USD', validated_by='dir@example.test', validated_at=now() WHERE id=$1 RETURNING id`, [first]);
    assert.equal(validated.rows.length, 1);
    await assert.rejects(() => db.query("UPDATE redaction_rh.monthly_reports SET status='sent' WHERE id=$1", [first]));
    await db.query("UPDATE redaction_rh.monthly_reports SET status='cancelled' WHERE id=$1", [first]);
    await insert('44444444-4444-4444-8444-444444444444'); // un rapport annulé libère le mois
    await db.query("INSERT INTO redaction_rh.monthly_report_events(report_id,actor_email,action) VALUES($1,'dir@example.test','reopen')", [first]);
    await assert.rejects(() => db.query("INSERT INTO redaction_rh.monthly_report_events(report_id,actor_email,action) VALUES($1,'dir@example.test','delete')", [first]));
  } finally { await db.close(); }
});

test("schéma : type d'émission facultatif, borné à la liste, migration rejouable", async () => {
  const db = new PGlite();
  const person = '0d3c8f2e-5b1a-4c7d-9e8f-1a2b3c4d5e6f';
  try {
    await db.exec("CREATE SCHEMA redaction_rh; CREATE TABLE redaction_rh.collaborators(id uuid PRIMARY KEY); CREATE TABLE redaction_rh.activity_submissions(id uuid PRIMARY KEY, collaborator_id uuid NOT NULL REFERENCES redaction_rh.collaborators(id), activity_date date NOT NULL, description varchar(500) NOT NULL, status varchar(20) NOT NULL DEFAULT 'pending', created_at timestamptz NOT NULL DEFAULT now());");
    await db.query('INSERT INTO redaction_rh.collaborators(id) VALUES($1)', [person]);
    const sql = await readFile(new URL('../docs/sql/rh-declaration-type-emission.sql', import.meta.url), 'utf8');
    await db.exec(sql);
    await db.exec(sql); // idempotente : rejouée sans erreur
    const insert = (id, type) => db.query('INSERT INTO redaction_rh.activity_submissions(id,collaborator_id,activity_date,description,type_emission) VALUES($1,$2,$3,$4,$5)', [id, person, '2026-11-02', 'Prestation', type]);
    await insert('11111111-1111-4111-8111-111111111111', 'debat');
    await insert('22222222-2222-4222-8222-222222222222', null);
    await assert.rejects(() => insert('33333333-3333-4333-8333-333333333333', 'interview_star'));
    await assert.rejects(() => insert('44444444-4444-4444-8444-444444444444', 'Débat')); // accentuée ≠ clé
    const rows = await db.query('SELECT type_emission FROM redaction_rh.activity_submissions ORDER BY type_emission NULLS FIRST');
    assert.deepEqual(rows.rows.map((row) => row.type_emission), [null, 'debat']);
  } finally { await db.close(); }
});

test('grilles par fonction : journaliste et technicien, aucune grille pour les autres', () => {
  assert.equal(gridForRole('Journaliste').key, 'cdd-journaliste');
  assert.equal(gridForRole('Journaliste reporter').key, 'cdd-journaliste');
  assert.equal(gridForRole('Technicien').key, 'cdd-technicien');
  assert.equal(gridForRole('Réalisateur').key, 'cdd-technicien');
  assert.equal(gridForRole(' ingénieur  du son ').key, 'cdd-technicien');
  assert.equal(gridForRole('Monteur').key, 'cdd-technicien');
  assert.equal(gridForRole(null), null);
  assert.equal(gridForRole('Chef de rubrique'), null);
  assert.equal(gridForRole('Directrice des ressources humaines'), null);
  assert.equal(gridForKey('cdd-technicien').key, 'cdd-technicien');
  assert.equal(gridForKey('inconnue'), null);
});

test('barème technicien : plafond de 80 USD au prorata, sans table de tranches', () => {
  assert.deepEqual(TECHNICIAN_GRID.components.map((item) => [item.key, item.label]), [
    ['volume', 'Respect du volume de production prévu'],
    ['technique', 'Qualité technique du son, de l’image et du montage'],
    ['publication', 'Respect des délais et qualité des publications'],
    ['discipline', 'Discipline, présence et communication professionnelle'],
  ]);
  assert.deepEqual(TECHNICIAN_GRID.maxima, { volume: 40, technique: 30, publication: 20, discipline: 10 });
  assert.equal(TECHNICIAN_GRID.totalMax, 100);
  for (const [score, amount] of [[0, '0'], [1, '80'], [50, '4000'], [89, '7120'], [99, '7920'], [100, '8000']]) {
    assert.equal(amountForScore(TECHNICIAN_GRID, score), amount, `note ${score}`);
  }
  assert.equal(amountForScore(TECHNICIAN_GRID, 101), null);
  assert.equal(amountForScore(TECHNICIAN_GRID, 12.5), null);
  assert.equal(TECHNICIAN_GRID.rate.kind, 'cap');
  const grid = buildGrid(TECHNICIAN_GRID);
  assert.equal(grid.cle, 'cdd-technicien');
  assert.equal(grid.composantes.length, 4);
  assert.equal(grid.bareme.length, 101);
  assert.deepEqual(grid.bareme.slice(0, 4).map((row) => [row.noteMin, row.noteMax, row.montant]), [[0, 0, '0.00'], [1, 1, '0.80'], [2, 2, '1.60'], [3, 3, '2.40']]);
  assert.deepEqual(grid.bareme[100], { noteMin: 100, noteMax: 100, montant: '80.00', devise: 'USD' });
  assert.equal(grid.composantes.every((item) => item.cle in TECHNICIAN_GRID.maxima), true);
});

test('rapport technicien : total recalculé sur la grille du contrat et montant au prorata', () => {
  const technician = { ...contract, fonction: 'Technicien', dateEffet: '2026-01-15', dateFin: '2027-05-15' };
  const framing = assessFraming({ month: '2026-11', today: '2026-12-02', contract: technician, grid: TECHNICIAN_GRID });
  assert.equal(framing.baremeApplicable, true);
  const input = baseInput({ cadrageServeur: framing, grille: buildGrid(TECHNICIAN_GRID) });
  const raw = {
    statut: 'complet',
    evaluation: { total: 100, composantes: [
      { cle: 'volume', points: 38, statut: 'estimation_ia', justification: '38 émissions montées sur 52 attendues.' },
      { cle: 'technique', points: 27, statut: 'estimation_ia', justification: 'Signalements techniques documentés.' },
      { cle: 'publication', points: 18, statut: 'estimation_ia', justification: 'Publications conformes.' },
      { cle: 'discipline', points: 9, statut: 'estimation_ia', justification: 'Pointages complets.' },
    ] },
    rapportCollaborateur: report,
  };
  const result = validateAiAnalysis(raw, { month: '2026-11', grid: TECHNICIAN_GRID, framing, facts: computeMonthlyFacts(input), sourceJoursAttendus: 'indicatif' });
  assert.ok(result);
  assert.equal(result.grille.cle, 'cdd-technicien');
  assert.equal(result.evaluation.total, 92);
  assert.equal(result.evaluation.totalMax, 100);
  assert.equal(result.remuneration.montantPropose, '7360');
  assert.deepEqual(result.remuneration.tranche, { noteMin: 92, noteMax: 92 });
  assert.match(result.remuneration.detailCalcul, /plafonne la rémunération à 80.00 USD/);
  assert.equal(result.statut, 'complet');
  assert.deepEqual(result.evaluation.composantes.map((item) => item.cle), ['volume', 'technique', 'publication', 'discipline']);
});

test('fonction sans grille : rapport qualitatif, aucune note, aucun montant', () => {
  const chef = { ...contract, fonction: 'Chef de rubrique' };
  const grid = gridForRole('Chef de rubrique');
  const framing = assessFraming({ month: '2026-11', today: '2026-12-02', contract: chef, grid });
  assert.equal(framing.baremeApplicable, false);
  const input = baseInput({ cadrageServeur: framing });
  const raw = {
    statut: 'complet',
    evaluation: { composantes: [{ cle: 'youtube', points: 30, statut: 'estimation_ia', justification: 'Ne devrait pas être retenu.' }] },
    remuneration: { montantPropose: '100.00' },
    rapportCollaborateur: report,
  };
  const result = validateAiAnalysis(raw, { month: '2026-11', grid, framing, facts: computeMonthlyFacts(input), sourceJoursAttendus: 'indicatif' });
  assert.ok(result);
  assert.equal(result.grille, null);
  assert.deepEqual(result.evaluation.composantes, []);
  assert.equal(result.evaluation.total, null);
  assert.equal(result.evaluation.totalMax, 0);
  assert.equal(result.remuneration.montantPropose, null);
  assert.match(result.remuneration.detailCalcul, /Aucune grille d’évaluation approuvée/);
  assert.ok(result.correctionsServeur.some((item) => /Montant proposé par l’IA supprimé/.test(item)));
});

test('un rapport validé reste lisible avec sa grille d’origine', () => {
  assert.equal(reportGrid({ analysis: { grille: { cle: 'cdd-technicien' } } }).key, 'cdd-technicien');
  assert.equal(reportGrid({ analysis: { grille: null } }), null);
  assert.equal(reportGrid({ analysis: {} }), null);
  assert.equal(totalForGrid(TECHNICIAN_GRID, { volume: 40, technique: 30, publication: 20, discipline: 10 }), 100);
  assert.equal(totalForGrid(TECHNICIAN_GRID, { volume: 41, technique: 30, publication: 20, discipline: 10 }), null);
  assert.equal(totalForGrid(null, { volume: 10 }), null);
});

test('une note d’évaluateur saisie sans justification n’est jamais perdue', () => {
  const scores = humanScoresFrom(TECHNICIAN_GRID, { scores: { volume: 30, technique: 20 }, notes: { volume: 'Vérifié.' } });
  assert.equal(scores.volume.points, 30);
  assert.equal(scores.technique.points, 20);
  assert.equal(scores.technique.justification, MISSING_JUSTIFICATION);
  assert.equal(scores.publication, undefined);
  const raw = {
    statut: 'incomplet',
    evaluation: { composantes: [
      { cle: 'volume', points: 10, statut: 'estimation_ia', justification: 'IA.' },
      { cle: 'technique', points: 10, statut: 'estimation_ia', justification: 'IA.' },
      { cle: 'publication', points: 10, statut: 'estimation_ia', justification: 'IA.' },
      { cle: 'discipline', points: 10, statut: 'estimation_ia', justification: 'IA.' },
    ] },
    rapportCollaborateur: report,
  };
  const framing = assessFraming({ month: '2026-11', today: '2026-12-02', contract: { ...contract, fonction: 'Technicien' }, grid: TECHNICIAN_GRID });
  const result = validateAiAnalysis(raw, {
    month: '2026-11', grid: TECHNICIAN_GRID, framing, facts: computeMonthlyFacts(baseInput({ cadrageServeur: framing })),
    sourceJoursAttendus: 'indicatif', humanScores: humanScoresFrom(TECHNICIAN_GRID, { scores: { technique: 27 }, notes: {} }),
  });
  assert.equal(result.evaluation.composantes[1].statut, 'valide_humain');
  assert.equal(result.evaluation.composantes[1].points, 27);
  assert.equal(result.evaluation.composantes[1].justification, MISSING_JUSTIFICATION);
  assert.equal(result.evaluation.total, 57);
});

test('la grille décide quelles tuiles et rubriques montrer au collaborateur', () => {
  assert.equal(JOURNALIST_GRID.showsYoutube, true);
  assert.equal(TECHNICIAN_GRID.showsYoutube, false);
  const framing = assessFraming({ month: '2026-11', today: '2026-12-02', contract: { ...contract, fonction: 'Technicien' }, grid: TECHNICIAN_GRID });
  const result = validateAiAnalysis({ statut: 'incomplet', rapportCollaborateur: report }, {
    month: '2026-11', grid: TECHNICIAN_GRID, framing, facts: computeMonthlyFacts(baseInput({ cadrageServeur: framing })), sourceJoursAttendus: 'indicatif',
  });
  assert.equal(result.grille.youtube, false);
  assert.equal(result.grille.cle, 'cdd-technicien');
});

test('l’empreinte du document change dès qu’un texte ou une note est retouché', () => {
  const base = {
    id: '11111111-1111-4111-8111-111111111111', version: 4, reportText: 'Synthèse\nTexte validé.',
    scores: { youtube: 30, quality: 21 }, scoreNotes: { youtube: 'Bonne audience', quality: 'Régulier' },
    total: 51, amountMinor: '6500', currency: 'USD',
  };
  const reference = reportDocumentHash(base);
  assert.equal(reportDocumentHash({ ...base }), reference);
  assert.match(reference, /^[0-9a-f]{64}$/);
  assert.notEqual(reportDocumentHash({ ...base, reportText: 'Synthèse\nTexte modifié.' }), reference);
  assert.notEqual(reportDocumentHash({ ...base, scores: { youtube: 31 } }), reference);
  assert.notEqual(reportDocumentHash({ ...base, amountMinor: '8000' }), reference);
  assert.notEqual(reportDocumentHash({ ...base, version: 5 }), reference);
  assert.match(reportContentHash(base), /^[0-9a-f]{64}$/);
  assert.notEqual(reportContentHash(base), reference);
});

test('le contenu seul ignore la version, ce qui permet de sceller la preuve après le changement de statut', () => {
  const content = { reportText: 'Texte', scores: { youtube: 20 }, scoreNotes: { youtube: 'Note' }, total: 20, amountMinor: '4000', currency: 'USD' };
  assert.equal(reportContentHash({ ...content, version: 2 }), reportContentHash({ ...content, version: 7 }));
});

test('le rapport déposé chez le collaborateur porte une catégorie dédiée et un titre unique par mois', async () => {
  const { isDocumentCategory } = await import('../apps/redaction/src/lib/redaction/rh/documents.ts');
  assert.equal(isDocumentCategory('rapport'), true);
  assert.equal(isDocumentCategory('contrat'), true);
  assert.equal(isDocumentCategory('facture'), false);
  const sql = await readFile(new URL('../docs/sql/rh-rapport-envoi-historique.sql', import.meta.url), 'utf8');
  assert.match(sql, /'autre','rapport'/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS document_id uuid/);
});

test('scellement PDF : un rapport validé sans preuve préalable porte déjà son empreinte au premier envoi', async () => {
  const { reportPdfProof } = await import('../apps/redaction/src/lib/redaction/rh/monthly-report-pdf.ts');
  const validated = {
    id: '11111111-1111-4111-8111-111111111111',
    version: 3,
    status: 'validated',
    reportText: 'Synthèse\nTexte validé.',
    scores: { youtube: 30, quality: 21 },
    scoreNotes: { youtube: 'OK', quality: 'OK' },
    total: 51,
    amountMinor: '6500',
    currency: 'USD',
    documentProof: null,
  };
  assert.equal(reportPdfProof(validated).sealed, true);
  assert.equal(reportPdfProof({ ...validated, status: 'draft' }).sealed, false);
  assert.equal(
    reportPdfProof({
      ...validated,
      documentProof: { contentSha256: 'deadbeef', verifiedAt: '2026-12-01T00:00:00Z', verifiedBy: 'a@b.c' },
    }).sealed,
    false,
  );
});
