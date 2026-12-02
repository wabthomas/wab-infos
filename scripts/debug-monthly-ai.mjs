import { completeJson } from '../apps/redaction/src/lib/ai/complete-json.ts';
import { MONTHLY_REPORT_SYSTEM_PROMPT } from '../apps/redaction/src/lib/redaction/rh/monthly-report-prompt.ts';

const input = {
  periode: '2026-11', dateGeneration: '2026-12-03',
  collaborateur: { prenom: 'Aline', nom: 'Kabongo', fonction: 'Journaliste', equipe: 'Rédaction', statutCollaboration: 'En poste', dateArrivee: '2026-01-15' },
  contrat: { type: 'CDD', statut: 'accepted', version: 1, fonction: 'Journaliste', lieu: 'Kinshasa', dateEffet: '2026-01-15', dateFin: '2027-01-14', remunerationDeclaree: '500', devise: 'USD', clauses: 'Article 9 : évaluation mensuelle.' },
  grille: { composantes: [{ cle: 'youtube', libelle: 'YouTube', pointsMax: 30 }, { cle: 'quality', libelle: 'Qualité', pointsMax: 30 }, { cle: 'production', libelle: 'Production', pointsMax: 20 }, { cle: 'interviews', libelle: 'Interviews', pointsMax: 20 }], bareme: [{ noteMin: 0, noteMax: 59, montant: '400.00', devise: 'USD' }, { noteMin: 90, noteMax: 100, montant: '1000.00', devise: 'USD' }], regles: null },
  calendrier: { joursAttendus: 25, exceptions: [], source: 'indicatif' },
  activites: [{ date: '2026-11-02', statut: 'effectuee', description: 'Émission' }],
  declarations: [{ date: '2026-11-04', description: 'Reportage', statut: 'approved', noteDecision: '' }],
  pointages: [{ date: '2026-11-02', arrivee: '08:00', depart: '17:00', note: '' }],
  correctionsPointage: [], absences: [], videos: [], notesEvaluateur: {}, remunerationExistante: null, contestations: [], instructionsRH: '',
  cadrageServeur: { moisTermine: true, moisPartiel: false, contratApprouve: true, baremeApplicable: true, motifs: [] },
};
const started = Date.now();
try {
  const result = await completeJson({ system: MONTHLY_REPORT_SYSTEM_PROMPT, user: JSON.stringify(input), temperature: 0.2, maxTokens: 4000, timeoutMs: 90000 });
  console.log('OK', Date.now() - started, result.provider, result.model);
  console.log('RAW_START', result.raw.slice(0, 300).replace(/\s+/g, ' '));
  console.log('RAW_END', result.raw.slice(-200).replace(/\s+/g, ' '));
} catch (error) {
  console.log('FAIL', Date.now() - started, error instanceof Error ? error.message : String(error));
}
