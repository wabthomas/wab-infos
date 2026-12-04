import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { CONTRACT_SCORE_MAXIMA, contractAmountForScore } from '../apps/redaction/src/lib/redaction/rh/contract-score.ts';
import { MONTHLY_REPORT_SYSTEM_PROMPT } from '../apps/redaction/src/lib/redaction/rh/monthly-report-prompt.ts';
import {
  assessFraming, buildGrid, computeMonthlyFacts, deriveBareme, humanScoresFrom, indicativeExpectedDays, isReportMonth,
  minorToDecimal, monthLabel, parseHumanDraft, previousMonth, validateAiAnalysis, validReportText,
} from '../apps/redaction/src/lib/redaction/rh/monthly-report.ts';

const contract = { type: 'CDD', statut: 'accepted', dateEffet: '2026-01-15', dateFin: '2027-01-14' };
const report = 'Synthèse\nAu cours du mois, vous avez assuré plusieurs émissions et reportages enregistrés dans votre dossier.\nActivités du mois\nDétail factuel.';

function baseInput(overrides = {}) {
  return {
    periode: '2026-11', dateGeneration: '2026-12-02',
    collaborateur: { prenom: 'Aline', nom: 'Kabongo', fonction: 'Journaliste', equipe: 'Rédaction', statutCollaboration: 'En poste', dateArrivee: '2026-01-15' },
    contrat: null,
    grille: buildGrid(CONTRACT_SCORE_MAXIMA, contractAmountForScore),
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
    cadrageServeur: assessFraming({ month: '2026-11', today: '2026-12-02', contract }),
    ...overrides,
  };
}
function context(overrides = {}) {
  const input = baseInput();
  return {
    month: '2026-11', framing: input.cadrageServeur, facts: computeMonthlyFacts(input), maxima: CONTRACT_SCORE_MAXIMA,
    amountForScore: contractAmountForScore, sourceJoursAttendus: 'indicatif', ...overrides,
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
  assert.equal(assessFraming({ month: '2026-11', today: '2026-12-02', contract }).baremeApplicable, true);
  assert.equal(assessFraming({ month: '2026-11', today: '2026-11-30', contract }).baremeApplicable, false);
  assert.equal(assessFraming({ month: '2026-11', today: '2026-12-02', contract: null }).baremeApplicable, false);
  assert.equal(assessFraming({ month: '2026-11', today: '2026-12-02', contract: { ...contract, statut: 'pending_approval' } }).baremeApplicable, false);
  const partial = assessFraming({ month: '2026-11', today: '2026-12-02', contract: { ...contract, dateEffet: '2026-11-10' } });
  assert.equal(partial.moisPartiel, true);
  assert.equal(partial.baremeApplicable, false);
  assert.match(partial.motifs.join(' '), /prorata/);
  assert.equal(assessFraming({ month: '2026-11', today: '2026-12-02', contract: { ...contract, type: 'CDI', dateFin: null } }).baremeApplicable, false);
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
      component('youtube', 30), component('qualite', 20, 'valide_humain'), component('production', 18), component('entretiens', 12),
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
  const draft = parseHumanDraft({ scores: { youtube: 30, quality: null }, notes: { youtube: ' Vérifié ' } }, CONTRACT_SCORE_MAXIMA);
  assert.deepEqual(draft.scores, { youtube: 30, quality: null, production: null, interviews: null });
  assert.equal(draft.notes.youtube, 'Vérifié');
  assert.equal(parseHumanDraft({ scores: { youtube: 41 } }, CONTRACT_SCORE_MAXIMA), null);
  assert.equal(parseHumanDraft({ scores: { interviews: 1.5 } }, CONTRACT_SCORE_MAXIMA), null);
  assert.equal(parseHumanDraft({ notes: { quality: 'a\u0007b' } }, CONTRACT_SCORE_MAXIMA), null);
  assert.deepEqual(humanScoresFrom({ scores: { youtube: 30, quality: 20 }, notes: { youtube: 'ok', quality: '' } }), { youtube: { points: 30, justification: 'ok' } });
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
