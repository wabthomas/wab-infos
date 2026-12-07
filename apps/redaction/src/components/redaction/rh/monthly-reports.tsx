'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileText, History, Loader2, Mail, Paperclip, RotateCcw, Save, ShieldCheck, Sparkles, XCircle } from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { loadCollaborators } from '@/lib/redaction/rh/collaborators-client';
import { deliverRhDocument } from '@/lib/redaction/rh/browser-document';
import type { Collaborator } from '@/lib/redaction/rh/collaborator';
import { amountForScore, type ScoreGrid, type ScoreKey } from '@/lib/redaction/rh/score-grids';
import {
  buildCollaboratorReportText, DELIVERY_CHANNEL_LABELS, DELIVERY_STATUS_LABELS, minorToDecimal, monthLabel, MONTHLY_REPORT_STATUS_LABELS, previousMonth,
  reportGrid, stripReportCaveats, totalForGrid,
  type ComponentStatus, type MonthlyReportRecord, type MonthlyReportSummary, type ReportDelivery,
} from '@/lib/redaction/rh/monthly-report';
import { BrowserDocumentLink } from './browser-document-link';
import { useRhNotice } from './use-rh-notice';

const input = 'mt-1.5 block w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm disabled:opacity-60';
const button = 'inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50';
const COMPONENT_STATUS_LABELS: Record<ComponentStatus, string> = {
  valide_humain: 'Note de l’évaluateur', propose_ia: 'Proposition IA (règle approuvée)', estimation_ia: 'Estimation IA indicative',
  a_completer: 'À compléter', non_applicable: 'Non applicable',
};
const AI_STATUS_LABELS = { complet: 'Analyse complète', incomplet: 'Analyse incomplète', bloque: 'Analyse bloquée' } as const;
const emptyScores = (grid: ScoreGrid | null): Partial<Record<ScoreKey, string>> => Object.fromEntries((grid?.components ?? []).map(({ key }) => [key, '']));
const amountText = (minor: string | null, currency: string | null) => minor !== null && currency ? `${minorToDecimal(minor).replace('.', ',')} ${currency}` : '—';
const shown = (value: number | string | null) => value === null ? 'non communiqué' : String(value);

async function readJson(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((data as { error?: string }).error || 'Service indisponible.');
  return data;
}

function DeliveryHistory({ deliveries }: { deliveries: ReportDelivery[] }) {
  if (deliveries.length === 0) return <div className="space-y-2 rounded-xl border border-border p-4">
    <p className="flex items-center gap-2 text-sm font-semibold"><History className="h-4 w-4 text-primary" />Historique des envois</p>
    <p className="text-xs text-muted-foreground">Aucune remise enregistrée pour ce collaborateur.</p>
  </div>;
  return <div className="space-y-2 rounded-xl border border-border p-4">
    <p className="flex items-center gap-2 text-sm font-semibold"><History className="h-4 w-4 text-primary" />Historique des envois <span className="font-normal text-muted-foreground">({deliveries.length})</span></p>
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-left text-xs">
        <thead className="text-muted-foreground">
          <tr><th className="py-1.5 pr-3 font-semibold">Date</th><th className="py-1.5 pr-3 font-semibold">Mois</th><th className="py-1.5 pr-3 font-semibold">Canal</th><th className="py-1.5 pr-3 font-semibold">Destinataire</th><th className="py-1.5 pr-3 font-semibold">Statut</th><th className="py-1.5 font-semibold">Par</th></tr>
        </thead>
        <tbody>
          {deliveries.map((item) => <tr key={item.id} className="border-t border-border/70 align-top">
            <td className="py-1.5 pr-3 whitespace-nowrap">{new Date(item.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</td>
            <td className="py-1.5 pr-3 whitespace-nowrap">{item.month}</td>
            <td className="py-1.5 pr-3 whitespace-nowrap">{DELIVERY_CHANNEL_LABELS[item.channel]}</td>
            <td className="py-1.5 pr-3 break-all">{item.recipient || '—'}</td>
            <td className="py-1.5 pr-3">{DELIVERY_STATUS_LABELS[item.status]}{item.error ? <span className="block text-red-700 dark:text-red-300">{item.error}</span> : null}</td>
            <td className="py-1.5 break-all">{item.actorEmail}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Paperclip className="h-3.5 w-3.5" />Les fichiers eux-mêmes ne sont pas conservés : seule la tentative et son empreinte sont journalisées.</p>
  </div>;
}

export function MonthlyReports({ today }: { today: string }) {
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [collaboratorId, setCollaboratorId] = useState('');
  const [month, setMonth] = useState(previousMonth(today));
  const [instructions, setInstructions] = useState('');
  const [history, setHistory] = useState<MonthlyReportSummary[]>([]);
  const [deliveries, setDeliveries] = useState<ReportDelivery[]>([]);
  const [emailOverride, setEmailOverride] = useState('');
  const [report, setReport] = useState<MonthlyReportRecord | null>(null);
  const [reportText, setReportText] = useState('');
  const [internalNote, setInternalNote] = useState('');
  const [scores, setScores] = useState<Partial<Record<ScoreKey, string>>>(emptyScores(null));
  const [notes, setNotes] = useState<Partial<Record<ScoreKey, string>>>(emptyScores(null));
  const [grid, setGrid] = useState<ScoreGrid | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [browserLink, setBrowserLink] = useState<string | null>(null);
  const [error, setError] = useRhNotice('error');
  const [message, setMessage] = useRhNotice('success');
  const savedFingerprint = useRef('');

  useEffect(() => {
    loadCollaborators().then((list) => setCollaborators(list.filter((item) => !item.archived))).catch(() => setError('Liste des collaborateurs indisponible.'));
  }, [setError]);

  const applyReport = useCallback((next: MonthlyReportRecord | null) => {
    setReport(next); setConfirm(false); setBrowserLink(null);
    setReportText(next ? stripReportCaveats(next.reportText) : ''); setInternalNote(next?.internalNote ?? '');
    const currentGrid = next ? reportGrid(next) : null;
    setGrid(currentGrid);
    const nextScores = emptyScores(currentGrid); const nextNotes = emptyScores(currentGrid);
    for (const { key } of currentGrid?.components ?? []) {
      const value = next?.scores?.[key];
      nextScores[key] = typeof value === 'number' ? String(value) : '';
      nextNotes[key] = next?.scoreNotes?.[key] ?? '';
    }
    setScores(nextScores); setNotes(nextNotes);
  }, []);

  const openReport = useCallback(async (id: string) => {
    setBusy('load'); setError('');
    try { applyReport((await readJson(await fetchRedaction(`/api/redaction/rh/rapports-mensuels/${id}`, { cache: 'no-store' }))).report); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Rapport indisponible.'); }
    finally { setBusy(null); }
  }, [applyReport, setError]);

  const refreshHistory = useCallback(async (person: string, selectMonth?: string) => {
    if (!person) { setHistory([]); applyReport(null); return; }
    try {
      const data = await readJson(await fetchRedaction(`/api/redaction/rh/rapports-mensuels?collaboratorId=${person}`, { cache: 'no-store' }));
      const list = (data.reports ?? []) as MonthlyReportSummary[];
      setHistory(list);
      const active = selectMonth ? list.find((item) => item.month === selectMonth && item.status !== 'cancelled') : undefined;
      if (active) await openReport(active.id); else if (selectMonth) applyReport(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Historique indisponible.'); }
  }, [applyReport, openReport, setError]);

  useEffect(() => { void refreshHistory(collaboratorId, month); }, [collaboratorId, month, refreshHistory]);

  const refreshDeliveries = useCallback(async (person: string) => {
    if (!person) { setDeliveries([]); return; }
    try {
      const data = await readJson(await fetchRedaction(`/api/redaction/rh/rapports-mensuels/historique?collaboratorId=${person}`, { cache: 'no-store' }));
      setDeliveries((data.deliveries ?? []) as ReportDelivery[]);
    } catch { setDeliveries([]); }
  }, []);

  useEffect(() => { void refreshDeliveries(collaboratorId); }, [collaboratorId, refreshDeliveries]);

  const analysis = report?.analysis;
  const editable = report?.status === 'draft';
  const liveTotal = useMemo(() => {
    if (!grid) return null;
    const values: Partial<Record<ScoreKey, number | null>> = {};
    for (const { key } of grid.components) {
      const raw = scores[key];
      values[key] = raw === '' || raw === undefined ? null : Number(raw);
    }
    return totalForGrid(grid, values);
  }, [grid, scores]);
  const liveAmount = grid && liveTotal !== null ? amountForScore(grid, liveTotal) : null;

  function payload() {
    const parsed: Partial<Record<ScoreKey, number | null>> = {};
    for (const { key } of grid?.components ?? []) {
      const raw = scores[key];
      parsed[key] = raw === '' || raw === undefined ? null : Number(raw);
    }
    return { reportText, internalNote, scores: parsed, notes };
  }

  async function generate() {
    if (!collaboratorId) { setError('Choisissez un collaborateur.'); return; }
    setBusy('generate'); setError(''); setMessage('');
    try {
      const data = await readJson(await fetchRedaction('/api/redaction/rh/rapports-mensuels', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ collaboratorId, month, instructions }),
      }));
      applyReport(data.report);
      setMessage('Analyse terminée : relisez, complétez les notes puis validez.');
      void refreshHistory(collaboratorId);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Analyse impossible.'); }
    finally { setBusy(null); }
  }

  function generateCollaboratorText() {
    if (!report || !editable || busy) return;
    const values: Partial<Record<ScoreKey, number | null>> = {};
    for (const { key } of grid?.components ?? []) {
      const raw = scores[key];
      values[key] = raw === '' || raw === undefined ? null : Number(raw);
    }
    setReportText(buildCollaboratorReportText({ previousText: reportText, grid, scores: values, notes }));
    setMessage('Texte destiné au collaborateur régénéré à partir des notes et justifications.');
  }

  async function act(action: 'save' | 'validate' | 'reopen' | 'cancel', silent = false) {
    if (!report) return;
    if (action === 'cancel' && !window.confirm('Annuler ce rapport ? Il restera consultable dans l’historique.')) return;
    setBusy(action); if (!silent) { setError(''); setMessage(''); }
    try {
      const body = action === 'save' || action === 'validate' ? { version: report.version, action, confirm, ...payload() } : { version: report.version, action };
      const data = await readJson(await fetchRedaction(`/api/redaction/rh/rapports-mensuels/${report.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      }));
      applyReport(action === 'cancel' ? null : data.report);
      if (!silent) setMessage({ save: 'Brouillon enregistré.', validate: 'Rapport validé. Vous pouvez le télécharger ou l’envoyer.', reopen: 'Rapport rouvert en brouillon.', cancel: 'Rapport annulé.' }[action]);
      void refreshHistory(collaboratorId);
    } catch (cause) { if (!silent) setError(cause instanceof Error ? cause.message : 'Action impossible.'); }
    finally { setBusy(null); }
  }

  // Enregistrement automatique des notes, appréciations et textes du rapport.
  useEffect(() => {
    if (!report || report.status !== 'draft' || busy) return;
    const fingerprint = JSON.stringify({ scores, notes, reportText, internalNote });
    if (fingerprint === savedFingerprint.current) return;
    const timer = window.setTimeout(() => {
      savedFingerprint.current = fingerprint;
      void act('save', true);
    }, 1_500);
    return () => window.clearTimeout(timer);
  }, [scores, notes, reportText, internalNote, report, busy]);

  async function pdf(): Promise<Blob> {
    const { buildMonthlyReportPdf } = await import('@/lib/redaction/rh/monthly-report-pdf');
    return buildMonthlyReportPdf(report as MonthlyReportRecord);
  }

  async function download() {
    if (!report) return;
    setBusy('pdf'); setError('');
    try {
      const content = await pdf();
      setBrowserLink(await deliverRhDocument(content, `rapport-activite-${report.month}.pdf`));
      await readJson(await fetchRedaction(`/api/redaction/rh/rapports-mensuels/${report.id}/remise`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: report.version, fileName: `rapport-activite-${report.month}.pdf`, byteSize: content.size }),
      })).catch(() => null);
      void refreshDeliveries(collaboratorId);
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'PDF impossible.'); }
    finally { setBusy(null); }
  }

  async function send() {
    if (!report) return;
    if (report.status === 'sent' && !window.confirm('Ce rapport a déjà été envoyé. Le renvoyer ?')) return;
    setBusy('send'); setError(''); setMessage('');
    try {
      const blob = await pdf();
      const pdfBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
      const data = await readJson(await fetchRedaction(`/api/redaction/rh/rapports-mensuels/${report.id}/envoyer`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version: report.version, pdfBase64 }),
      }));
      applyReport(data.report);
      setMessage(`Rapport envoyé à ${data.email}.`);
      setEmailOverride('');
      void refreshHistory(collaboratorId);
      void refreshDeliveries(collaboratorId);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Envoi impossible.'); }
    finally { setBusy(null); }
  }

  const facts = analysis?.faits;
  const alerts = analysis ? [...analysis.cadrage.motifs] : [];

  return <section className="space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-6">
    <div className="flex items-start gap-3">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/[0.07] text-primary"><Sparkles className="h-5 w-5" /></span>
      <div><h3 className="font-semibold">Rapport mensuel et rémunération</h3>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">L’assistant IA analyse les activités du mois, rédige le rapport et estime la rémunération selon le contrat. Vous relisez, saisissez les notes, validez, puis envoyez le rapport au collaborateur.</p></div>
    </div>
    <div className="flex gap-3 rounded-xl bg-amber-500/[0.08] p-4"><AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
      <p className="text-xs leading-5 text-muted-foreground">Les propositions de l’IA sont indicatives. Seules les notes saisies et justifiées par un responsable sont retenues ; le total et le montant sont recalculés par l’application selon le barème du contrat. Aucune retenue ni sanction n’est appliquée automatiquement, et le paiement reste traité séparément par Finance.</p></div>
    <BrowserDocumentLink url={browserLink} />
    {error && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
    {message && <p role="status" className="text-sm text-primary">{message}</p>}

    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <label className="block text-sm font-medium">Collaborateur
        <select value={collaboratorId} onChange={(e) => setCollaboratorId(e.target.value)} disabled={!!busy} className={input}>
          <option value="">Choisir…</option>
          {collaborators.map((item) => <option key={item.id} value={item.id}>{item.lastName} {item.firstName} — {item.jobTitle}</option>)}
        </select>
      </label>
      <label className="block text-sm font-medium">Mois
        <input type="month" value={month} max={today.slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} disabled={!!busy} className={input} />
      </label>
      <label className="block text-sm font-medium sm:col-span-2 lg:col-span-1">Consignes <span className="font-normal text-muted-foreground">(facultatif)</span>
        <input value={instructions} maxLength={1000} onChange={(e) => setInstructions(e.target.value)} disabled={!!busy} placeholder="Ex. insister sur les reportages terrain" className={input} />
      </label>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => void generate()} disabled={!!busy || !collaboratorId || (!!report && report.status !== 'draft')} className={`${button} bg-primary text-primary-foreground`}>
        {busy === 'generate' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
        {busy === 'generate' ? 'Analyse en cours (jusqu’à 1 min)…' : report ? 'Relancer l’analyse IA' : 'Analyser le mois avec l’IA'}
      </button>
      {history.length > 0 && <span className="text-xs text-muted-foreground">Historique : {history.slice(0, 6).map((item) => <button key={item.id} type="button" onClick={() => { setMonth(item.month); void openReport(item.id); }} className="ml-1 underline-offset-2 hover:underline">{item.month} ({MONTHLY_REPORT_STATUS_LABELS[item.status].toLowerCase()})</button>)}</span>}
    </div>

    {report && analysis && facts && <div className="space-y-5 border-t border-border pt-5">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-primary/10 px-2.5 py-1 font-semibold text-primary">{MONTHLY_REPORT_STATUS_LABELS[report.status]}</span>
        <span className="rounded-full bg-muted px-2.5 py-1">{AI_STATUS_LABELS[analysis.statut]}</span>
        <span className="rounded-full bg-muted px-2.5 py-1">Confiance {analysis.confiance.niveau}</span>
        <span className="text-muted-foreground">{report.collaborator.firstName} {report.collaborator.lastName} · {monthLabel(report.month)}{report.aiModel ? ` · ${report.aiProvider}/${report.aiModel}` : ''}</span>
        {report.sentAt && <span className="text-muted-foreground">· envoyé à {report.sentTo} le {new Date(report.sentAt).toLocaleDateString('fr-FR')}</span>}
      </div>
      {analysis.resume && <p className="text-sm leading-6">{analysis.resume}</p>}
      {alerts.length > 0 && <ul className="space-y-1 rounded-xl bg-amber-500/[0.08] p-4 text-xs leading-5 text-amber-900 dark:text-amber-200">{alerts.map((item) => <li key={item}>• {item}</li>)}</ul>}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {([
          ['Jours attendus', facts.joursAttendus], ['Prestations effectuées', facts.prestationsEffectuees], ['Déclarations validées', facts.declarationsValidees],
          ['Déclarations en attente', facts.declarationsEnAttente], ['Pointages complets', facts.pointagesComplets], ['Pointages incomplets', facts.pointagesIncomplets],
          ['Absences approuvées', facts.absencesApprouvees], ['Absences en attente', facts.absencesEnAttente], ['Jours à vérifier', facts.joursSansReleve.length],
          ...(analysis.grille?.youtube === false
            ? [['Vidéos en attente de validation', facts.youtube.contributionsEnAttente]] as Array<[string, number | string | null]>
            : [['Vidéos validées', facts.youtube.contributionsValidees], ['Vues cumulées', facts.youtube.vues], ['Vidéos en attente', facts.youtube.contributionsEnAttente]] as Array<[string, number | string | null]>),
        ] as Array<[string, number | string | null]>).map(([label, value]) => <div key={label} className="rounded-xl border border-border bg-background p-3">
          <p className="text-[11px] text-muted-foreground">{label}</p><p className="mt-0.5 text-base font-semibold">{shown(value)}</p></div>)}
      </div>
      {facts.joursSansReleve.length > 0 && <p className="text-xs text-muted-foreground">Jours sans relevé ni déclaration (à vérifier, ce ne sont pas des absences) : {facts.joursSansReleve.join(', ')}</p>}
      {facts.debats && <p className="text-xs text-muted-foreground">Débats du mois : {facts.debats.constates} constaté(s), {facts.debats.validees} validée(s) · {facts.debats.attendusIndicatifs} attendu(s) à titre indicatif ({facts.debats.semainesCouvertes} semaine(s) couverte(s) ; clause « une émission débat par semaine » à confirmer par la Direction).</p>}
      {facts.declarationsParType && facts.declarationsParType.length > 0 && <div className="flex flex-wrap gap-2">{facts.declarationsParType.map((item) => <span key={item.type} className="rounded-full border border-border px-2.5 py-1 text-xs">{item.label} : {item.total}{item.validees < item.total ? ` · ${item.validees} validée(s)` : ''}</span>)}</div>}

      {(analysis.activites.synthese || analysis.activites.repartition.length > 0) && <div className="space-y-2">
        <h4 className="text-sm font-semibold">Activités</h4>
        {analysis.activites.synthese && <p className="text-sm leading-6 text-muted-foreground">{analysis.activites.synthese}</p>}
        {analysis.activites.repartition.length > 0 && <div className="flex flex-wrap gap-2">{analysis.activites.repartition.map((item) => <span key={item.nature} title={item.exemples.join(' · ')} className="rounded-full border border-border px-2.5 py-1 text-xs">{item.nature} : {item.nombre}</span>)}</div>}
      </div>}

      {[['Points à vérifier', analysis.pointsAVerifier], ['Données manquantes', analysis.donneesManquantes], ['Corrections apportées par l’application à la réponse IA', analysis.correctionsServeur], ['Écarts de rémunération signalés', analysis.remuneration.ecarts]]
        .filter(([, list]) => (list as string[]).length > 0).map(([title, list]) => <details key={title as string} className="rounded-xl border border-border p-3 text-sm">
          <summary className="cursor-pointer font-semibold">{title as string} ({(list as string[]).length})</summary>
          <ul className="mt-2 space-y-1 text-xs leading-5 text-muted-foreground">{(list as string[]).map((item, index) => <li key={index}>• {item}</li>)}</ul>
        </details>)}

      {!grid && <div className="space-y-3 rounded-xl border border-border p-4">
        <h4 className="text-sm font-semibold">Rapport sans grille d’évaluation</h4>
        <p className="text-sm leading-6 text-muted-foreground">Aucune grille approuvée ne couvre la fonction « {report.collaborator.jobTitle} ». Le rapport est un compte rendu qualitatif : ni note, ni total, ni montant. Le cas échéant, la Direction arrête la rémunération séparément, et le paiement reste traité par Finance.</p>
        <p className="text-xs leading-5 text-muted-foreground">{analysis.remuneration.detailCalcul}</p>
      </div>}

      {grid && <div className="space-y-3">
        <h4 className="text-sm font-semibold">Évaluation selon la grille du contrat <span className="font-normal text-muted-foreground">— {grid.label}</span></h4>
        {analysis.evaluation.composantes.map((component) => <div key={component.cle} className="rounded-xl border border-border p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-semibold">{component.libelle} <span className="font-normal text-muted-foreground">/ {component.pointsMax}</span></p>
            <p className="text-xs text-muted-foreground">IA : {component.points !== null ? `${component.points}/${component.pointsMax}` : component.fourchette ? `${component.fourchette[0]}–${component.fourchette[1]}` : '—'} · {COMPONENT_STATUS_LABELS[component.statut]}</p>
          </div>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">{component.justification}</p>
          {(component.clause || component.preuves.length > 0 || component.aVerifier.length > 0) && <details className="mt-2 text-xs leading-5 text-muted-foreground">
            <summary className="cursor-pointer">Clause, preuves et vérifications</summary>
            {component.clause && <p className="mt-1"><strong>Clause :</strong> {component.clause}</p>}
            {component.regleAppliquee && <p><strong>Règle :</strong> {component.regleAppliquee}</p>}
            {component.preuves.map((item, index) => <p key={`p${index}`}>• {item}</p>)}
            {component.aVerifier.map((item, index) => <p key={`v${index}`}>⚠ {item}</p>)}
          </details>}
          <div className="mt-3 grid gap-3 sm:grid-cols-[120px_1fr]">
            <label className="block text-xs font-medium">Note retenue
              <input type="number" min={0} max={component.pointsMax} step={1} inputMode="numeric" value={scores[component.cle]} disabled={!editable || !!busy}
                onChange={(e) => setScores((prev) => ({ ...prev, [component.cle]: e.target.value }))} className={input} />
            </label>
            <label className="block text-xs font-medium">Justification de l’évaluateur
              <textarea rows={2} maxLength={2000} value={notes[component.cle]} disabled={!editable || !!busy}
                onChange={(e) => setNotes((prev) => ({ ...prev, [component.cle]: e.target.value }))} className={input} />
            </label>
          </div>
          {editable && component.points !== null && <button type="button" disabled={!!busy} className="mt-2 text-xs text-primary underline-offset-2 hover:underline"
            onClick={() => { setScores((prev) => ({ ...prev, [component.cle]: String(component.points) })); setNotes((prev) => ({ ...prev, [component.cle]: prev[component.cle] || component.justification })); }}>
            Reprendre la proposition IA comme point de départ</button>}
        </div>)}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/60 p-4 text-sm">
          <span>Total : <strong>{(report.status === 'draft' ? liveTotal : report.total) ?? '—'} / {analysis.evaluation.totalMax}</strong></span>
          <span>{grid.rate.kind === 'cap' ? 'Montant selon le plafond' : 'Montant selon le barème'} : <strong>{report.status === 'draft' ? (liveAmount ? amountText(liveAmount, 'USD') : analysis.cadrage.baremeApplicable ? 'notes incomplètes' : 'non applicable') : amountText(report.amountMinor, report.currency)}</strong></span>
          {analysis.remuneration.montantPropose && <span className="text-xs text-muted-foreground">Estimation IA : {amountText(analysis.remuneration.montantPropose, 'USD')}</span>}
          {!analysis.remuneration.montantPropose && analysis.remuneration.fourchetteMontant && <span className="text-xs text-muted-foreground">Fourchette IA : {amountText(analysis.remuneration.fourchetteMontant[0], 'USD')} à {amountText(analysis.remuneration.fourchetteMontant[1], 'USD')}</span>}
        </div>
        <p className="text-xs leading-5 text-muted-foreground">{analysis.remuneration.detailCalcul} {analysis.remuneration.reserve}</p>
      </div>}

      <div className="block text-sm font-medium">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>Rapport destiné au collaborateur</span>
          {editable && <button type="button" onClick={generateCollaboratorText} disabled={!!busy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-muted disabled:opacity-50">
            <Sparkles className="h-3.5 w-3.5" /> Générer le texte
          </button>}
        </div>
        <textarea rows={14} maxLength={8000} value={reportText} disabled={!editable || !!busy} onChange={(e) => setReportText(e.target.value)} className={`${input} leading-6`} />
        <span className="mt-1 block text-xs font-normal text-muted-foreground">{grid ? 'Le PDF ajoute l’en-tête, les chiffres clés, le tableau des notes validées, le montant retenu et la mention du délai de contestation.' : 'Le PDF ajoute l’en-tête, les chiffres clés et la mention du délai de contestation — sans note ni montant.'}</span>
      </div>
      <label className="block text-sm font-medium">Note interne <span className="font-normal text-muted-foreground">(jamais transmise au collaborateur)</span>
        <textarea rows={4} maxLength={4000} value={internalNote} disabled={!editable || !!busy} onChange={(e) => setInternalNote(e.target.value)} className={input} />
      </label>

      {editable && <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} className="mt-1" disabled={!!busy} />
        <span>J’ai relu le rapport, vérifié les preuves et je valide les {grid ? `${grid.components.length} notes` : 'appréciations'} au nom de la Direction.</span></label>}

      <div className="flex flex-wrap gap-2">
        {editable && <>
          <button type="button" onClick={() => void act('save')} disabled={!!busy} className={`${button} border border-border bg-card`}><Save className="h-4 w-4" />Enregistrer le brouillon</button>
          <button type="button" onClick={() => void act('validate')} disabled={!!busy || !confirm} className={`${button} bg-primary text-primary-foreground`}><CheckCircle2 className="h-4 w-4" />Valider le rapport</button>
        </>}
        {report.status === 'validated' && <button type="button" onClick={() => void act('reopen')} disabled={!!busy} className={`${button} border border-border bg-card`}><RotateCcw className="h-4 w-4" />Rouvrir</button>}
        <button type="button" onClick={() => void download()} disabled={!!busy} className={`${button} border border-border bg-card`}>{busy === 'pdf' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}{editable ? 'Aperçu PDF (brouillon)' : 'Télécharger le PDF'}</button>
        {(report.status === 'validated' || report.status === 'sent') && <button type="button" onClick={() => void send()} disabled={!!busy} className={`${button} bg-primary text-primary-foreground`}>{busy === 'send' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}{report.status === 'sent' ? 'Renvoyer par e-mail' : 'Envoyer au collaborateur'}</button>}
        <button type="button" onClick={() => void act('cancel')} disabled={!!busy} className={`${button} text-red-700 dark:text-red-300`}><XCircle className="h-4 w-4" />Annuler le rapport</button>
      </div>

      <div className="space-y-3 rounded-xl border border-border p-4">
        <p className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="h-4 w-4 text-primary" />Contrôle du document envoyé</p>
        <p className="text-xs leading-5 text-muted-foreground">Le PDF porte une empreinte calculée par le serveur à partir du texte et des notes enregistrés. S’il est retouché après validation, l’empreinte disparaît et l’envoi est refusé. Un PDF sans empreinte (ancien rapport, document modifié à la main) ne peut pas être transmis depuis cet écran.</p>
        <ul className="space-y-1 text-xs leading-5 text-muted-foreground">
          <li>• Empreinte de cette version : <span className="font-mono">{report.version}</span> — {report.documentProof ? <>scellée le {new Date(report.documentProof.verifiedAt).toLocaleString('fr-FR')} par {report.documentProof.verifiedBy}</> : 'pas encore scellée (scellement au premier envoi accepté).'}</li>
          <li>• Générations de PDF enregistrées : {deliveries.filter((item) => item.channel !== 'email').length}</li>
        </ul>
      </div>

      <DeliveryHistory deliveries={deliveries} />
    </div>}
    {!report && collaboratorId && busy !== 'generate' && <p className="flex items-center gap-2 text-xs text-muted-foreground"><FileText className="h-4 w-4" />Aucun rapport actif pour {monthLabel(month)}.</p>}
  </section>;
}
