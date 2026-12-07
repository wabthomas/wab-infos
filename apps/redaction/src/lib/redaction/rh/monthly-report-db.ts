import 'server-only';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { db } from './database';
import { gridForRole, type ScoreGrid, type ScoreKey } from './score-grids';
import {
  assessFraming, buildGrid, indicativeExpectedDays, minorToDecimal, monthBounds, monthLabel, reportContentHash, reportDocumentHash,
  type DeliveryChannel, type DeliveryStatus, type DocumentProof, type MonthlyAnalysis, type MonthlyReportInput,
  type MonthlyReportRecord, type MonthlyReportStatus, type MonthlyReportSummary, type ReportContract, type ReportDelivery,
} from './monthly-report';

async function optionalRows<T>(query: Promise<{ rows: T[] }>): Promise<T[] | null> {
  try { return (await query).rows; }
  catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (code === '42P01' || code === '42703') return null;
    throw error;
  }
}

export interface CollectedInput {
  input: MonthlyReportInput;
  contract: ReportContract | null;
  grid: ScoreGrid | null;
  activeReport: { id: string; status: MonthlyReportStatus; scores: Partial<Record<ScoreKey, number | null>> | null; scoreNotes: Partial<Record<ScoreKey, string>> | null } | null;
}

export async function collectMonthlyReportInput(collaboratorId: string, month: string, today: string, instructions: string): Promise<CollectedInput | null> {
  const { first, last } = monthBounds(month);
  const pool = db();
  const person = await pool.query(`SELECT first_name AS "firstName", last_name AS "lastName", job_title AS "jobTitle", team,
      contract_status AS "contractStatus", to_char(start_date,'YYYY-MM-DD') AS "startDate"
    FROM redaction_rh.collaborators WHERE id=$1 AND NOT archived`, [collaboratorId]);
  const collaborator = person.rows[0];
  if (!collaborator) return null;

  const params = [collaboratorId, first, last];
  const [contracts, activities, submissions, attendance, corrections, absences, videos, remunerations, disputes, reports] = await Promise.all([
    optionalRows<ReportContract>(pool.query(`SELECT id, version, kind AS type, status AS statut, job_title AS fonction, work_location AS lieu,
        to_char(start_date,'YYYY-MM-DD') AS "dateEffet", to_char(end_date,'YYYY-MM-DD') AS "dateFin",
        salary::text AS "remunerationDeclaree", currency AS devise, clauses
      FROM redaction_rh.contract_cases
      WHERE collaborator_id=$1 AND status IN ('accepted','pending_approval') AND start_date <= $3::date AND (end_date IS NULL OR end_date >= $2::date)
      ORDER BY (status='accepted') DESC, start_date DESC, updated_at DESC LIMIT 1`, params)),
    optionalRows<NonNullable<MonthlyReportInput['activites']>[number]>(pool.query(`SELECT to_char(activity_date,'YYYY-MM-DD') AS date, status AS statut, left(description,300) AS description
      FROM redaction_rh.daily_activities WHERE collaborator_id=$1 AND activity_date BETWEEN $2::date AND $3::date ORDER BY activity_date LIMIT 62`, params)),
    optionalRows<NonNullable<MonthlyReportInput['declarations']>[number]>(pool.query(`SELECT to_char(activity_date,'YYYY-MM-DD') AS date, left(description,300) AS description, type_emission AS "type", status AS statut, left(decision_note,200) AS "noteDecision"
      FROM redaction_rh.activity_submissions WHERE collaborator_id=$1 AND activity_date BETWEEN $2::date AND $3::date AND status <> 'cancelled'
      ORDER BY activity_date, created_at LIMIT 120`, params)),
    optionalRows<NonNullable<MonthlyReportInput['pointages']>[number]>(pool.query(`SELECT to_char(work_date,'YYYY-MM-DD') AS date,
        to_char(check_in AT TIME ZONE 'Africa/Kinshasa','HH24:MI') AS arrivee, to_char(check_out AT TIME ZONE 'Africa/Kinshasa','HH24:MI') AS depart, COALESCE(left(note,200),'') AS note
      FROM redaction_rh.attendance WHERE collaborator_id=$1 AND work_date BETWEEN $2::date AND $3::date ORDER BY work_date LIMIT 62`, params)),
    optionalRows<NonNullable<MonthlyReportInput['correctionsPointage']>[number]>(pool.query(`SELECT to_char(work_date,'YYYY-MM-DD') AS date,
        to_char(requested_check_in,'HH24:MI') AS arrivee, to_char(requested_check_out,'HH24:MI') AS depart, left(reason,200) AS motif, status AS statut
      FROM redaction_rh.attendance_corrections WHERE collaborator_id=$1 AND work_date BETWEEN $2::date AND $3::date ORDER BY work_date, created_at LIMIT 62`, params)),
    optionalRows<NonNullable<MonthlyReportInput['absences']>[number]>(pool.query(`SELECT to_char(start_date,'YYYY-MM-DD') AS debut, to_char(end_date,'YYYY-MM-DD') AS fin, category AS categorie, status AS statut, left(decision_note,200) AS "noteDecision"
      FROM redaction_rh.absence_requests WHERE collaborator_id=$1 AND start_date <= $3::date AND end_date >= $2::date AND status <> 'cancelled' ORDER BY start_date LIMIT 40`, params)),
    optionalRows<{ titre: string; url: string; role: string; datePrestation: string; statutContribution: 'pending' | 'approved' | 'rejected'; statutPrestation: string; vues: string | null; jaime: string | null; commentaires: string | null; dateReleve: string | null; indisponible: boolean; primeMinor: string; primeDevise: string; primeMotif: string }>(pool.query(`SELECT v.title AS titre, 'https://www.youtube.com/watch?v=' || p.video_id AS url, p.contribution_role AS role,
        to_char(s.activity_date,'YYYY-MM-DD') AS "datePrestation", p.status AS "statutContribution", s.status AS "statutPrestation",
        v.views::text AS vues, v.likes::text AS jaime, v.comments::text AS commentaires,
        to_char(v.checked_at AT TIME ZONE 'Africa/Kinshasa','YYYY-MM-DD') AS "dateReleve", v.unavailable_at IS NOT NULL AS indisponible,
        p.bonus_minor::text AS "primeMinor", p.bonus_currency AS "primeDevise", left(p.bonus_note,200) AS "primeMotif"
      FROM redaction_rh.youtube_contributions p
      JOIN redaction_rh.youtube_videos v ON v.video_id=p.video_id
      JOIN redaction_rh.activity_submissions s ON s.id=p.submission_id
      WHERE p.collaborator_id=$1 AND s.activity_date BETWEEN $2::date AND $3::date AND p.status <> 'rejected'
      ORDER BY s.activity_date, p.id LIMIT 80`, params)),
    optionalRows<{ statut: string; montantMinor: string; devise: string }>(pool.query(`SELECT status AS statut, amount_minor::text AS "montantMinor", currency AS devise
      FROM redaction_rh.remunerations WHERE collaborator_id=$1 AND period=$2::date AND status <> 'cancelled' ORDER BY created_at DESC LIMIT 2`, params.slice(0, 2))),
    optionalRows<NonNullable<MonthlyReportInput['contestations']>[number]>(pool.query(`SELECT to_char(created_at AT TIME ZONE 'Africa/Kinshasa','YYYY-MM-DD') AS date, category AS categorie, status AS statut, left(message,300) AS message
      FROM redaction_rh.disputes WHERE collaborator_id=$1 AND (status='open' OR created_at >= $2::date) AND status <> 'cancelled' ORDER BY created_at DESC LIMIT 10`, params.slice(0, 2))),
    optionalRows<{ id: string; status: MonthlyReportStatus; scores: Partial<Record<ScoreKey, number | null>> | null; scoreNotes: Partial<Record<ScoreKey, string>> | null }>(pool.query(`SELECT id, status, scores, score_notes AS "scoreNotes"
      FROM redaction_rh.monthly_reports WHERE collaborator_id=$1 AND period=$2::date AND status <> 'cancelled' LIMIT 1`, params.slice(0, 2))),
  ]);

  const contract = contracts?.[0] ?? null;
  const grid = gridForRole(contract?.fonction ?? collaborator.jobTitle);
  const framing = assessFraming({ month, today, contract, grid });
  const activeReport = reports?.[0] ?? null;
  const notesEvaluateur: MonthlyReportInput['notesEvaluateur'] = {};
  for (const { key } of grid?.components ?? []) {
    const value = activeReport?.scores?.[key];
    const justification = activeReport?.scoreNotes?.[key]?.trim() ?? '';
    notesEvaluateur[key] = { points: typeof value === 'number' ? value : null, justification: typeof value === 'number' ? justification : '' };
  }
  const remuneration = remunerations?.[0] ?? null;

  const input: MonthlyReportInput = {
    periode: month,
    dateGeneration: today,
    collaborateur: {
      prenom: collaborator.firstName, nom: collaborator.lastName, fonction: collaborator.jobTitle, equipe: collaborator.team,
      statutCollaboration: collaborator.contractStatus, dateArrivee: collaborator.startDate,
    },
    contrat: contract,
    grille: grid
      ? buildGrid(grid)
      : {
          cle: '', libelle: 'Aucune grille approuvée', source: 'Aucune grille d’évaluation approuvée ne couvre cette fonction',
          composantes: [], bareme: [], regles: null,
        },
    calendrier: {
      joursAttendus: indicativeExpectedDays(month, contract),
      exceptions: [],
      source: 'Règle indicative du lundi au samedi (clause « une émission par jour, du lundi au samedi » du CDD journaliste), limitée aux dates du contrat. Aucun calendrier communiqué ni exception n’est enregistré dans Wab-Redaction : à confirmer par la Direction.',
    },
    activites: activities,
    declarations: submissions,
    pointages: attendance,
    correctionsPointage: corrections,
    absences,
    videos: videos === null ? null : videos.map(({ primeMinor, primeDevise, primeMotif, ...video }) => ({
      ...video,
      prime: primeMinor && primeMinor !== '0' ? { montant: minorToDecimal(primeMinor), devise: primeDevise, motif: primeMotif } : null,
    })),
    notesEvaluateur,
    remunerationExistante: remuneration ? { statut: remuneration.statut, montant: minorToDecimal(remuneration.montantMinor), devise: remuneration.devise } : null,
    contestations: disputes,
    instructionsRH: instructions,
    cadrageServeur: framing,
  };
  return {
    input, contract, grid,
    activeReport: activeReport ? { id: activeReport.id, status: activeReport.status, scores: activeReport.scores, scoreNotes: activeReport.scoreNotes } : null,
  };
}

const reportColumns = `r.id, r.collaborator_id AS "collaboratorId",
  json_build_object('firstName',c.first_name,'lastName',c.last_name,'jobTitle',c.job_title,'team',c.team) AS collaborator,
  to_char(r.period,'YYYY-MM') AS month, r.status, r.analysis, r.ai_provider AS "aiProvider", r.ai_model AS "aiModel",
  r.report_text AS "reportText", r.internal_note AS "internalNote", r.scores, r.score_notes AS "scoreNotes", r.total,
  r.amount_minor::text AS "amountMinor", r.currency, r.generated_by AS "generatedBy", r.validated_by AS "validatedBy",
  r.validated_at AS "validatedAt", r.sent_to AS "sentTo", r.sent_at AS "sentAt", r.sent_by AS "sentBy",
  r.document_proof AS "documentProof", r.remuneration_id AS "remunerationId", r.remuneration_action AS "remunerationAction",
  r.version, r.created_at AS "createdAt", r.updated_at AS "updatedAt"`;
const reportFrom = `FROM redaction_rh.monthly_reports r JOIN redaction_rh.collaborators c ON c.id=r.collaborator_id`;

export async function listMonthlyReports(collaboratorId: string): Promise<MonthlyReportSummary[]> {
  return (await db().query(`SELECT id, to_char(period,'YYYY-MM') AS month, status, total, amount_minor::text AS "amountMinor", currency, version, updated_at AS "updatedAt"
    FROM redaction_rh.monthly_reports WHERE collaborator_id=$1 ORDER BY period DESC, created_at DESC LIMIT 60`, [collaboratorId])).rows;
}

export async function getMonthlyReport(id: string): Promise<MonthlyReportRecord | null> {
  return (await db().query(`SELECT ${reportColumns} ${reportFrom} WHERE r.id=$1`, [id])).rows[0] ?? null;
}

async function event(client: PoolClient, reportId: string, actor: string, action: string) {
  await client.query('INSERT INTO redaction_rh.monthly_report_events (report_id,actor_email,action) VALUES ($1,$2,$3)', [reportId, actor, action]);
}

export async function saveGeneratedReport(args: {
  collaboratorId: string; month: string; contract: ReportContract | null; analysis: MonthlyAnalysis; provider: string; model: string;
}, actor: string): Promise<{ result: 'ok'; report: MonthlyReportRecord } | { result: 'locked' | 'missing' }> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const person = await client.query('SELECT id FROM redaction_rh.collaborators WHERE id=$1 AND NOT archived FOR UPDATE', [args.collaboratorId]);
    if (!person.rowCount) { await client.query('ROLLBACK'); return { result: 'missing' }; }
    const period = `${args.month}-01`;
    const existing = await client.query(`SELECT id, status FROM redaction_rh.monthly_reports WHERE collaborator_id=$1 AND period=$2::date AND status <> 'cancelled' FOR UPDATE`, [args.collaboratorId, period]);
    const row = existing.rows[0];
    if (row && row.status !== 'draft') { await client.query('ROLLBACK'); return { result: 'locked' }; }
    const note = args.analysis.noteInterne.slice(0, 4000);
    let id: string;
    if (row) {
      id = row.id;
      await client.query(`UPDATE redaction_rh.monthly_reports SET analysis=$2, report_text=$3, internal_note=$4, ai_provider=$5, ai_model=$6,
          contract_id=$7, contract_version=$8, version=version+1, updated_at=now() WHERE id=$1`,
        [id, JSON.stringify(args.analysis), args.analysis.rapportCollaborateur, note, args.provider.slice(0, 40), args.model.slice(0, 120), args.contract?.id ?? null, args.contract?.version ?? null]);
      await event(client, id, actor, 'regenerate');
    } else {
      id = randomUUID();
      await client.query(`INSERT INTO redaction_rh.monthly_reports (id,collaborator_id,period,contract_id,contract_version,analysis,ai_provider,ai_model,report_text,internal_note,generated_by)
          VALUES ($1,$2,$3::date,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [id, args.collaboratorId, period, args.contract?.id ?? null, args.contract?.version ?? null, JSON.stringify(args.analysis), args.provider.slice(0, 40), args.model.slice(0, 120), args.analysis.rapportCollaborateur, note, actor]);
      await event(client, id, actor, 'generate');
    }
    const report = (await client.query(`SELECT ${reportColumns} ${reportFrom} WHERE r.id=$1`, [id])).rows[0];
    await client.query('COMMIT');
    return { result: 'ok', report };
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export type ReportUpdate =
  | { action: 'save'; reportText: string; internalNote: string; scores: Partial<Record<ScoreKey, number | null>>; notes: Partial<Record<ScoreKey, string>> }
  | { action: 'validate'; reportText: string; internalNote: string; scores: Partial<Record<ScoreKey, number>>; notes: Partial<Record<ScoreKey, string>>; total: number; amountMinor: string | null; currency: 'USD' | null }
  | { action: 'reopen' }
  | { action: 'cancel' };

const allowedFrom: Record<ReportUpdate['action'], MonthlyReportStatus[]> = {
  save: ['draft'], validate: ['draft'], reopen: ['validated'], cancel: ['draft', 'validated', 'sent'],
};

/**
 * Alimente le brouillon de rémunération du mois à partir du montant validé.
 * - aucune ligne : création en brouillon ;
 * - brouillon existant : montant mis à jour ;
 * - rémunération déjà validée : intouchée, le rapport le signale ;
 * - période déjà couverte par un solde initial : rien n'est écrit.
 */
async function transferToRemuneration(
  client: PoolClient,
  args: { id: string; actor: string; amountMinor: string; currency: 'CDF' | 'USD' },
): Promise<{ id: string | null; action: 'created' | 'updated' | 'skipped_validated' | 'none' }> {
  const owner = await client.query(`SELECT collaborator_id, to_char(period,'YYYY-MM') AS month FROM redaction_rh.monthly_reports WHERE id=$1`, [args.id]);
  if (!owner.rowCount) return { id: null, action: 'none' };
  const { collaborator_id: collaboratorId, month } = owner.rows[0] as { collaborator_id: string; month: string };
  const period = `${month}-01`;
  const existing = await client.query(`SELECT id, status, currency, amount_minor::text AS "amountMinor", version FROM redaction_rh.remunerations
    WHERE collaborator_id=$1 AND period=$2::date AND status IN ('draft','validated') ORDER BY (status='validated') DESC, created_at DESC LIMIT 1`, [collaboratorId, period]);
  const row = existing.rows[0];
  if (row) {
    if (row.status === 'validated') return { id: row.id, action: 'skipped_validated' };
    if (row.currency !== args.currency) return { id: row.id, action: 'skipped_validated' };
    const updated = await client.query(`UPDATE redaction_rh.remunerations SET amount_minor=$2, version=version+1, updated_at=now()
      WHERE id=$1 AND version=$3`, [row.id, args.amountMinor, row.version]);
    if (!updated.rowCount) return { id: row.id, action: 'none' };
    await client.query('INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,remuneration_id) VALUES ($1,$2,$3,$4)',
      [args.actor, 'remuneration_from_report', collaboratorId, row.id]);
    return { id: row.id, action: 'updated' };
  }
  const opened = await client.query(`SELECT 1 FROM redaction_rh.opening_balances WHERE collaborator_id=$1 AND currency=$2 AND through_month >= $3::date`, [collaboratorId, args.currency, period]).catch(() => null);
  if (opened?.rowCount) return { id: null, action: 'none' };
  const created = await client.query(`INSERT INTO redaction_rh.remunerations (id,collaborator_id,period,currency,amount_minor)
    VALUES ($1,$2,$3::date,$4,$5) ON CONFLICT (collaborator_id,period,currency) WHERE status IN ('draft','validated') DO NOTHING RETURNING id`,
    [randomUUID(), collaboratorId, period, args.currency, args.amountMinor]);
  if (!created.rowCount) return { id: null, action: 'none' };
  await client.query('INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,remuneration_id) VALUES ($1,$2,$3,$4)',
    [args.actor, 'remuneration_from_report', collaboratorId, created.rows[0].id]);
  return { id: created.rows[0].id, action: 'created' };
}

export async function updateMonthlyReport(id: string, version: number, update: ReportUpdate, actor: string): Promise<MonthlyReportRecord | null> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const found = await client.query(`SELECT r.status, r.version FROM redaction_rh.monthly_reports r JOIN redaction_rh.collaborators c ON c.id=r.collaborator_id
      WHERE r.id=$1 AND NOT c.archived FOR UPDATE OF r`, [id]);
    const row = found.rows[0];
    if (!row || row.version !== version || !allowedFrom[update.action].includes(row.status)) { await client.query('ROLLBACK'); return null; }
    if (update.action === 'save') {
      await client.query(`UPDATE redaction_rh.monthly_reports SET report_text=$2, internal_note=$3, scores=$4, score_notes=$5, version=version+1, updated_at=now() WHERE id=$1`,
        [id, update.reportText, update.internalNote, JSON.stringify(update.scores), JSON.stringify(update.notes)]);
      await event(client, id, actor, 'update');
    } else if (update.action === 'validate') {
      const linked = update.amountMinor && update.currency
        ? await transferToRemuneration(client, { id, actor, amountMinor: update.amountMinor, currency: update.currency })
        : { id: null, action: 'none' as const };
      // Le sceau atteste du contenu validé : il est posé ici, avant tout envoi.
      const sealed = {
        reportText: update.reportText, scores: update.scores, scoreNotes: update.notes,
        total: update.total, amountMinor: update.amountMinor, currency: update.currency,
      };
      const proof = {
        contentSha256: reportContentHash(sealed),
        sha256: '',
        byteSize: 0, pageCount: 0,
        verifiedAt: new Date().toISOString(),
        verifiedBy: actor,
      };
      await client.query(`UPDATE redaction_rh.monthly_reports SET status='validated', report_text=$2, internal_note=$3, scores=$4, score_notes=$5, total=$6,
          amount_minor=$7, currency=$8, validated_by=$9, validated_at=now(), remuneration_id=$10, remuneration_action=$11,
          version=version+1, updated_at=now() WHERE id=$1`,
        [id, update.reportText, update.internalNote, JSON.stringify(update.scores), JSON.stringify(update.notes), update.total, update.amountMinor, update.currency, actor,
          linked.id, linked.action]);
      await client.query(`UPDATE redaction_rh.monthly_reports SET document_proof=$2::jsonb WHERE id=$1`, [id, JSON.stringify(proof)]);
      await event(client, id, actor, 'validate');
    } else if (update.action === 'reopen') {
      await client.query(`UPDATE redaction_rh.monthly_reports SET status='draft', total=NULL, amount_minor=NULL, currency=NULL, validated_by=NULL, validated_at=NULL,
          document_proof=NULL, remuneration_id=NULL, remuneration_action=NULL, version=version+1, updated_at=now() WHERE id=$1`, [id]);
      await event(client, id, actor, 'reopen');
    } else {
      await client.query(`UPDATE redaction_rh.monthly_reports SET status='cancelled', version=version+1, updated_at=now() WHERE id=$1`, [id]);
      await event(client, id, actor, 'cancel');
    }
    const report = (await client.query(`SELECT ${reportColumns} ${reportFrom} WHERE r.id=$1`, [id])).rows[0];
    await client.query('COMMIT');
    return report;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export async function monthlyReportRecipient(collaboratorId: string): Promise<{ email: string; firstName: string } | null> {
  const result = await db().query(`SELECT COALESCE(NULLIF(p.work_email,''), l.account_email) AS email, c.first_name AS "firstName"
    FROM redaction_rh.collaborators c
    LEFT JOIN redaction_rh.employee_profiles p ON p.collaborator_id=c.id
    LEFT JOIN redaction_rh.account_links l ON l.collaborator_id=c.id
    WHERE c.id=$1 AND NOT c.archived`, [collaboratorId]);
  const row = result.rows[0];
  return row?.email ? { email: row.email, firstName: row.firstName } : null;
}

/**
 * Dépose le PDF exact remis au collaborateur dans ses documents RH partagés,
 * pour qu'il le retrouve aussi dans son espace. Une nouvelle version archvie la précédente.
 */
export async function storeReportDocument(
  client: PoolClient,
  args: { reportId: string; bytes: Buffer; month: string },
  actor: string,
): Promise<string | null> {
  const owner = await client.query('SELECT collaborator_id FROM redaction_rh.monthly_reports WHERE id=$1', [args.reportId]);
  if (!owner.rowCount) return null;
  const collaboratorId = owner.rows[0].collaborator_id as string;
  const title = `Rapport d’activité ${monthLabel(args.month)}`;
  await client.query(`UPDATE redaction_rh.documents SET archived=true, version=version+1
    WHERE collaborator_id=$1 AND category='rapport' AND NOT archived AND title=$2`, [collaboratorId, title]);
  const link = await client.query('SELECT account_id, account_email FROM redaction_rh.account_links WHERE collaborator_id=$1', [collaboratorId]);
  const documentId = randomUUID();
  await client.query(`INSERT INTO redaction_rh.documents (id,collaborator_id,title,category,file_type,file_bytes) VALUES ($1,$2,$3,'rapport','pdf',$4)`,
    [documentId, collaboratorId, title, args.bytes]);
  if (link.rowCount) {
    await client.query('INSERT INTO redaction_rh.document_shares (document_id,collaborator_id,account_id,account_email) VALUES ($1,$2,$3,$4)',
      [documentId, collaboratorId, link.rows[0].account_id, link.rows[0].account_email]);
    await client.query(`INSERT INTO redaction_rh.notifications (id,collaborator_id,account_id,account_email,event_type,source_id,source_version)
      SELECT $1,l.collaborator_id,l.account_id,l.account_email,'document_available',$3,1 FROM redaction_rh.account_links l
      WHERE l.collaborator_id=$2 ON CONFLICT (collaborator_id,event_type,source_id,source_version) DO NOTHING`,
      [randomUUID(), collaboratorId, documentId]);
  }
  await client.query('INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id,document_id) VALUES ($1,$2,$3,$4)',
    [actor, 'document_create', collaboratorId, documentId]);
  return documentId;
}

export async function storeMonthlyReportDocument(reportId: string, bytes: Buffer, actor: string): Promise<string | null> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const month = (await client.query(`SELECT to_char(period,'YYYY-MM') AS month FROM redaction_rh.monthly_reports WHERE id=$1`, [reportId])).rows[0]?.month;
    if (!month) { await client.query('ROLLBACK'); return null; }
    const id = await storeReportDocument(client, { reportId, bytes, month }, actor);
    if (id) await client.query('UPDATE redaction_rh.monthly_reports SET document_id=$2 WHERE id=$1', [reportId, id]);
    await client.query('COMMIT');
    return id;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export interface DeliveryInput {
  reportId: string;
  channel: DeliveryChannel;
  recipient: string;
  status: DeliveryStatus;
  error?: string;
  fileName: string;
  byteSize: number;
  reportVersion: number;
  amountMinor: string | null;
  currency: 'CDF' | 'USD' | null;
  total: number | null;
}

/** Journalise une tentative de remise (envoyée, échouée ou simple fichier généré). */
export async function recordMonthlyReportDelivery(input: DeliveryInput, actor: string): Promise<ReportDelivery | null> {
  const client = await db().connect();
  try {
    const owner = await client.query('SELECT collaborator_id, to_char(period,\'YYYY-MM\') AS month FROM redaction_rh.monthly_reports WHERE id=$1', [input.reportId]);
    if (!owner.rowCount) return null;
    const result = await client.query(`INSERT INTO redaction_rh.monthly_report_deliveries
      (id,report_id,collaborator_id,period,channel,recipient,status,error,file_name,byte_size,report_version,amount_minor,currency,total,actor_email)
      VALUES ($1,$2,$3,$4::date,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING ${deliveryColumns}`,
      [randomUUID(), input.reportId, owner.rows[0].collaborator_id, `${owner.rows[0].month}-01`, input.channel, input.recipient.slice(0, 320),
        input.status, (input.error ?? '').slice(0, 500), input.fileName.slice(0, 160), input.byteSize, input.reportVersion,
        input.amountMinor, input.currency, input.total, actor]);
    return result.rows[0];
  } finally { client.release(); }
}

const deliveryColumns = `id, report_id AS "reportId", to_char(period,'YYYY-MM') AS month, channel, recipient, status, error,
  file_name AS "fileName", byte_size AS "byteSize", report_version AS "reportVersion", amount_minor::text AS "amountMinor",
  currency, total, actor_email AS "actorEmail", created_at AS "createdAt"`;

export async function listMonthlyReportDeliveries(collaboratorId: string, reportId?: string | null): Promise<ReportDelivery[]> {
  return (await db().query(`SELECT ${deliveryColumns} FROM redaction_rh.monthly_report_deliveries
    WHERE collaborator_id=$1 AND ($2::uuid IS NULL OR report_id=$2::uuid) ORDER BY created_at DESC LIMIT 80`, [collaboratorId, reportId ?? null])).rows;
}

export async function setMonthlyReportDocumentProof(id: string, version: number, proof: DocumentProof): Promise<boolean> {
  const result = await db().query(`UPDATE redaction_rh.monthly_reports SET document_proof=$3::jsonb WHERE id=$1 AND version=$2`, [id, version, JSON.stringify(proof)]);
  return (result.rowCount ?? 0) > 0;
}

export interface RemunerationLink { id: string; action: 'created' | 'updated' | 'skipped_validated' | 'none' }

/** La colonne action est limitée à 12 caractères : codes courts et explicites. */
function eventForRemuneration(action: RemunerationLink['action']): string {
  return { created: 'remu_creat', updated: 'remu_updat', skipped_validated: 'remu_skip', none: 'remu_none' }[action];
}

export async function markMonthlyReportRemuneration(id: string, version: number, link: RemunerationLink, actor: string): Promise<MonthlyReportRecord | null> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const updated = await client.query(`UPDATE redaction_rh.monthly_reports SET remuneration_id=$3, remuneration_action=$4, version=version+1, updated_at=now()
      WHERE id=$1 AND version=$2 AND status='validated' RETURNING id`, [id, version, link.id, link.action]);
    if (!updated.rowCount) { await client.query('ROLLBACK'); return null; }
    await event(client, id, actor, eventForRemuneration(link.action));
    const report = (await client.query(`SELECT ${reportColumns} ${reportFrom} WHERE r.id=$1`, [id])).rows[0];
    await client.query('COMMIT');
    return report;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

export async function markMonthlyReportSent(id: string, version: number, email: string, actor: string): Promise<MonthlyReportRecord | null> {
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const updated = await client.query(`UPDATE redaction_rh.monthly_reports SET status='sent', sent_by=$3, sent_to=$4, sent_at=now(), version=version+1, updated_at=now()
      WHERE id=$1 AND version=$2 AND status IN ('validated','sent') RETURNING id`, [id, version, actor, email]);
    if (!updated.rowCount) { await client.query('ROLLBACK'); return null; }
    await event(client, id, actor, 'send');
    const report = (await client.query(`SELECT ${reportColumns} ${reportFrom} WHERE r.id=$1`, [id])).rows[0];
    await client.query('COMMIT');
    return report;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}
