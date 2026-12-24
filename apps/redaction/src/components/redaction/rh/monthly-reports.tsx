'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, Download, FileText, History, Loader2, Mail, RotateCcw, Save, ShieldCheck, Sparkles, XCircle } from 'lucide-react';
import { RhTablePagination, RhTableSearch, matchesSearchQuery } from './rh-table-controls';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { loadCollaborators } from '@/lib/redaction/rh/collaborators-client';
import type { Collaborator } from '@/lib/redaction/rh/collaborator';
import { amountForScore, type ScoreGrid, type ScoreKey } from '@/lib/redaction/rh/score-grids';
import {
  DELIVERY_CHANNEL_LABELS, DELIVERY_STATUS_LABELS, minorToDecimal, monthLabel, MONTHLY_REPORT_STATUS_LABELS, previousMonth,
  reportGrid, stripReportCaveats, totalForGrid,
  type ComponentStatus, type MonthlyReportRecord, type MonthlyReportSummary, type ReportDelivery,
} from '@/lib/redaction/rh/monthly-report';
import { BrowserDocumentLink } from './browser-document-link';
import { useRhNotice } from './use-rh-notice';

const input = 'mt-1 block w-full rounded-lg border border-border bg-background px-2.5 py-2 text-xs disabled:opacity-60';
const button = 'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-50';
const COMPONENT_STATUS_LABELS: Record<ComponentStatus, string> = {
  valide_humain: 'Évaluateur', propose_ia: 'Proposition IA', estimation_ia: 'Estimation IA',
  a_completer: 'À compléter', non_applicable: 'Non applicable',
};
const AI_STATUS_LABELS = { complet: 'Analyse complète', incomplet: 'Analyse incomplète', bloque: 'Analyse bloquée' } as const;
const emptyScores = (grid: ScoreGrid | null): Partial<Record<ScoreKey, string>> => Object.fromEntries((grid?.components ?? []).map(({ key }) => [key, '']));
const amountText = (minor: string | null, currency: string | null) => minor !== null && currency ? `${minorToDecimal(minor).replace('.', ',')} ${currency}` : '—';
const shown = (value: number | string | null) => value === null ? 'Non comm.' : String(value);

async function readJson(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((data as { error?: string }).error || 'Service indisponible.');
  return data;
}

function DeliveryHistory({ deliveries }: { deliveries: ReportDelivery[] }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const filtered = deliveries.filter((item) =>
    matchesSearchQuery(search, [
      item.month,
      DELIVERY_CHANNEL_LABELS[item.channel],
      item.recipient,
      DELIVERY_STATUS_LABELS[item.status],
      item.actorEmail,
      item.error,
    ]),
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-2.5 rounded-xl border border-border bg-card p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-xs font-bold">
          <History className="h-3.5 w-3.5 text-primary" />
          Historique des envois <span className="font-normal text-muted-foreground">({deliveries.length})</span>
        </p>
        {deliveries.length > 0 && (
          <RhTableSearch
            value={search}
            onChange={(val) => { setSearch(val); setPage(1); }}
            placeholder="Rechercher mois, canal, destinataire…"
            ariaLabel="Rechercher dans les envois"
            className="w-60"
          />
        )}
      </div>
      {deliveries.length === 0 ? (
        <p className="text-xs text-muted-foreground">Aucune remise enregistrée pour ce collaborateur.</p>
      ) : filtered.length === 0 ? (
        <p className="text-xs text-muted-foreground">Aucun envoi pour cette recherche.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-semibold">Date</th>
                <th className="px-3 py-2 font-semibold">Mois</th>
                <th className="px-3 py-2 font-semibold">Canal</th>
                <th className="px-3 py-2 font-semibold">Destinataire</th>
                <th className="px-3 py-2 font-semibold">Statut</th>
                <th className="px-3 py-2 font-semibold">Par</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {paged.map((item) => (
                <tr key={item.id} className="align-top hover:bg-muted/25">
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums">{new Date(item.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</td>
                  <td className="whitespace-nowrap px-3 py-2 tabular-nums">{item.month}</td>
                  <td className="whitespace-nowrap px-3 py-2">{DELIVERY_CHANNEL_LABELS[item.channel]}</td>
                  <td className="break-all px-3 py-2 text-muted-foreground">{item.recipient || '—'}</td>
                  <td className="px-3 py-2">
                    <span>{DELIVERY_STATUS_LABELS[item.status]}</span>
                    {item.error && <span className="block text-[11px] text-red-700 dark:text-red-300">{item.error}</span>}
                  </td>
                  <td className="break-all px-3 py-2 text-muted-foreground">{item.actorEmail}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <RhTablePagination
            totalItems={filtered.length}
            page={safePage}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            ariaLabel="Pagination des envois"
          />
        </div>
      )}
    </div>
  );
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
  const [activeSubTab, setActiveSubTab] = useState<'evaluation' | 'diagnostics' | 'history'>('evaluation');
  const [openCompKey, setOpenCompKey] = useState<string | null>(null);
  const [historySearch, setHistorySearch] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(15);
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
    import('@/lib/redaction/rh/monthly-report').then(({ buildCollaboratorReportText }) => {
      setReportText(buildCollaboratorReportText({ previousText: reportText, grid, scores: values, notes }));
      setMessage('Texte destiné au collaborateur régénéré à partir des notes et justifications.');
    }).catch(() => undefined);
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
      const { deliverRhDocument } = await import('@/lib/redaction/rh/browser-document');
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
  const filteredHistory = history.filter((item) =>
    matchesSearchQuery(historySearch, [
      item.month,
      monthLabel(item.month),
      MONTHLY_REPORT_STATUS_LABELS[item.status],
      item.total,
      item.amountMinor ? amountText(item.amountMinor, item.currency) : '',
    ]),
  );
  const historyTotalPages = Math.max(1, Math.ceil(filteredHistory.length / historyPageSize));
  const safeHistoryPage = Math.min(historyPage, historyTotalPages);
  const pagedHistory = filteredHistory.slice((safeHistoryPage - 1) * historyPageSize, safeHistoryPage * historyPageSize);

  return <section className="space-y-4 rounded-xl border border-border bg-card p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/[0.08] text-primary"><Sparkles className="h-4 w-4" /></span>
        <div>
          <h3 className="text-sm font-bold">Rapports mensuels &amp; évaluation</h3>
          <p className="text-xs text-muted-foreground">Analyse IA, notation sur grille, PDF scellé et envoi e-mail.</p>
        </div>
      </div>
      {report && analysis && (
        <div role="tablist" aria-label="Onglets du rapport mensuel" className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
          {([
            ['evaluation', 'Évaluation & Texte'],
            ['diagnostics', 'Détails IA'],
            ['history', `Historique (${history.length})`],
          ] as const).map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={activeSubTab === key} onClick={() => setActiveSubTab(key)}
              className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${activeSubTab === key ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'}`}>
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
    <BrowserDocumentLink url={browserLink} />
    {error && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
    {message && <p role="status" className="text-sm text-primary">{message}</p>}

    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[240px_150px_minmax(0,1fr)_auto] lg:items-end">
      <label className="block text-xs font-semibold text-muted-foreground">Collaborateur
        <select value={collaboratorId} onChange={(e) => { setCollaboratorId(e.target.value); setHistoryPage(1); }} disabled={!!busy} className="mt-1 block h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs font-normal text-foreground">
          <option value="">Choisir…</option>
          {collaborators.map((item) => <option key={item.id} value={item.id}>{item.lastName} {item.firstName} — {item.jobTitle}</option>)}
        </select>
      </label>
      <label className="block text-xs font-semibold text-muted-foreground">Mois
        <input type="month" value={month} max={today.slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} disabled={!!busy} className="mt-1 block h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs font-normal text-foreground" />
      </label>
      <label className="block text-xs font-semibold text-muted-foreground">Consignes IA <span className="font-normal">(facultatif)</span>
        <input value={instructions} maxLength={1000} onChange={(e) => setInstructions(e.target.value)} disabled={!!busy} placeholder="Ex. insister sur les reportages terrain…" className="mt-1 block h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs font-normal text-foreground" />
      </label>
      <button type="button" onClick={() => void generate()} disabled={!!busy || !collaboratorId || (!!report && report.status !== 'draft')} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
        {busy === 'generate' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
        {busy === 'generate' ? 'Analyse…' : report ? 'Relancer IA' : 'Analyser le mois'}
      </button>
    </div>

    {report && analysis && facts && (
      <div className="space-y-4 border-t border-border pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-primary/10 px-2.5 py-0.5 font-semibold text-primary">{MONTHLY_REPORT_STATUS_LABELS[report.status]}</span>
            <span className="rounded-full bg-muted px-2.5 py-0.5">{AI_STATUS_LABELS[analysis.statut]}</span>
            <span className="rounded-full bg-muted px-2.5 py-0.5">Confiance {analysis.confiance.niveau}</span>
            <span className="font-medium text-foreground">{report.collaborator.firstName} {report.collaborator.lastName} · {monthLabel(report.month)}</span>
            {report.aiModel && <span className="text-muted-foreground">({report.aiProvider}/{report.aiModel})</span>}
            {report.sentAt && <span className="text-muted-foreground">· envoyé à {report.sentTo} le {new Date(report.sentAt).toLocaleDateString('fr-FR')}</span>}
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-primary" />
            v{report.version} · {report.documentProof ? 'Scellé' : 'Prêt pour scellement'}
          </span>
        </div>

        {activeSubTab === 'evaluation' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {([
                ['Jours attendus', facts.joursAttendus], ['Prestations', facts.prestationsEffectuees], ['Décl. validées', facts.declarationsValidees],
                ['Pointages complets', facts.pointagesComplets], ['Absences approuvées', facts.absencesApprouvees],
                ...(analysis.grille?.youtube === false
                  ? [['Vidéos à vérifier', facts.youtube.contributionsEnAttente]] as Array<[string, number | string | null]>
                  : [['Vidéos validées', facts.youtube.contributionsValidees]] as Array<[string, number | string | null]>),
              ] as Array<[string, number | string | null]>).map(([label, value]) => (
                <div key={label} className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                  <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
                  <p className="mt-0.5 text-sm font-bold tabular-nums">{shown(value)}</p>
                </div>
              ))}
            </div>

            {!grid ? (
              <div className="rounded-xl border border-border p-3 text-xs text-muted-foreground">
                <p className="font-semibold text-foreground">Rapport sans grille d’évaluation</p>
                <p className="mt-0.5">{analysis.remuneration.detailCalcul}</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Grille · {grid.label}</h4>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span>Total : <strong className="text-foreground">{(report.status === 'draft' ? liveTotal : report.total) ?? '—'} / {analysis.evaluation.totalMax}</strong></span>
                    <span>Montant retenu : <strong className="text-primary">{report.status === 'draft' ? (liveAmount ? amountText(liveAmount, 'USD') : analysis.cadrage.baremeApplicable ? 'à compléter' : 'n/a') : amountText(report.amountMinor, report.currency)}</strong></span>
                    {analysis.remuneration.montantPropose && <span className="text-muted-foreground">IA : {amountText(analysis.remuneration.montantPropose, 'USD')}</span>}
                  </div>
                </div>
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/60 text-[11px] uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Composante</th>
                        <th className="px-3 py-2 font-semibold">Suggestion IA</th>
                        <th className="w-24 px-3 py-2 font-semibold">Note</th>
                        <th className="px-3 py-2 font-semibold">Justification de l’évaluateur</th>
                        <th className="px-3 py-2 text-right font-semibold">Preuves / IA</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {analysis.evaluation.composantes.map((component) => {
                        const isOpen = openCompKey === component.cle;
                        return (
                          <Fragment key={component.cle}>
                            <tr className={`align-top transition-colors ${isOpen ? 'bg-primary/[0.04]' : 'hover:bg-muted/20'}`}>
                              <td className="px-3 py-2">
                                <p className="font-semibold text-foreground">{component.libelle}</p>
                                <p className="text-[11px] text-muted-foreground">Max {component.pointsMax} · {COMPONENT_STATUS_LABELS[component.statut]}</p>
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                                <p className="font-medium">{component.points !== null ? `${component.points}/${component.pointsMax}` : component.fourchette ? `${component.fourchette[0]}–${component.fourchette[1]}` : '—'}</p>
                                {editable && component.points !== null && (
                                  <button type="button" disabled={!!busy} onClick={() => { setScores((prev) => ({ ...prev, [component.cle]: String(component.points) })); setNotes((prev) => ({ ...prev, [component.cle]: prev[component.cle] || component.justification })); }} className="mt-0.5 text-[11px] font-semibold text-primary hover:underline">
                                    Appliquer
                                  </button>
                                )}
                              </td>
                              <td className="px-3 py-2">
                                <input type="number" min={0} max={component.pointsMax} step={1} inputMode="numeric" aria-label={`Note ${component.libelle}`} value={scores[component.cle]} disabled={!editable || !!busy}
                                  onChange={(e) => setScores((prev) => ({ ...prev, [component.cle]: e.target.value }))}
                                  className="h-8 w-20 rounded-lg border border-border bg-background px-2 text-xs font-semibold tabular-nums" />
                              </td>
                              <td className="px-3 py-2">
                                <textarea rows={2} maxLength={2000} aria-label={`Justification ${component.libelle}`} value={notes[component.cle]} disabled={!editable || !!busy}
                                  onChange={(e) => setNotes((prev) => ({ ...prev, [component.cle]: e.target.value }))}
                                  className="w-full min-w-52 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs" />
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-right">
                                <button type="button" aria-expanded={isOpen} onClick={() => setOpenCompKey(isOpen ? null : component.cle)}
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${isOpen ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-muted'}`}>
                                  {isOpen ? <>Fermer <ChevronUp className="h-3 w-3" /></> : <>Détails <ChevronDown className="h-3 w-3" /></>}
                                </button>
                              </td>
                            </tr>
                            {isOpen && (
                              <tr className="bg-muted/25">
                                <td colSpan={5} className="space-y-1.5 px-4 py-3 text-xs text-muted-foreground">
                                  <p className="text-foreground">{component.justification}</p>
                                  {component.clause && <p><strong>Clause :</strong> {component.clause}</p>}
                                  {component.regleAppliquee && <p><strong>Règle :</strong> {component.regleAppliquee}</p>}
                                  {component.preuves.map((item, index) => <p key={`p${index}`}>• {item}</p>)}
                                  {component.aVerifier.map((item, index) => <p key={`v${index}`} className="text-amber-700 dark:text-amber-300">⚠ {item}</p>)}
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] text-muted-foreground">{analysis.remuneration.detailCalcul}</p>
              </div>
            )}

            <div className="grid gap-3 lg:grid-cols-12">
              <div className="space-y-1.5 lg:col-span-8">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">Rapport destiné au collaborateur</span>
                  {editable && (
                    <button type="button" onClick={generateCollaboratorText} disabled={!!busy} className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-muted disabled:opacity-50">
                      <Sparkles className="h-3 w-3" /> Régénérer depuis les notes
                    </button>
                  )}
                </div>
                <textarea rows={11} maxLength={8000} value={reportText} disabled={!editable || !!busy} onChange={(e) => setReportText(e.target.value)} className={`${input} leading-5`} />
              </div>
              <div className="space-y-2 lg:col-span-4">
                <label className="block text-xs font-semibold">Note interne <span className="font-normal text-muted-foreground">(confidentielle)</span>
                  <textarea rows={7} maxLength={4000} value={internalNote} disabled={!editable || !!busy} onChange={(e) => setInternalNote(e.target.value)} className={input} />
                </label>
                {editable && (
                  <label className="flex items-start gap-2 rounded-lg border border-border bg-muted/20 p-2.5 text-xs">
                    <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} className="mt-0.5" disabled={!!busy} />
                    <span>Je valide les {grid ? `${grid.components.length} notes` : 'appréciations'} et le texte pour la Direction.</span>
                  </label>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
              {editable && <>
                <button type="button" onClick={() => void act('save')} disabled={!!busy} className={`${button} border border-border bg-card`}><Save className="h-3.5 w-3.5" />Enregistrer</button>
                <button type="button" onClick={() => void act('validate')} disabled={!!busy || !confirm} className={`${button} bg-primary text-primary-foreground`}><CheckCircle2 className="h-3.5 w-3.5" />Valider le rapport</button>
              </>}
              {report.status === 'validated' && <button type="button" onClick={() => void act('reopen')} disabled={!!busy} className={`${button} border border-border bg-card`}><RotateCcw className="h-3.5 w-3.5" />Rouvrir</button>}
              <button type="button" onClick={() => void download()} disabled={!!busy} className={`${button} border border-border bg-card`}>{busy === 'pdf' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}{editable ? 'Aperçu PDF' : 'Télécharger PDF'}</button>
              {(report.status === 'validated' || report.status === 'sent') && <button type="button" onClick={() => void send()} disabled={!!busy} className={`${button} bg-primary text-primary-foreground`}>{busy === 'send' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}{report.status === 'sent' ? 'Renvoyer par e-mail' : 'Envoyer au collaborateur'}</button>}
              <button type="button" onClick={() => void act('cancel')} disabled={!!busy} className={`${button} ml-auto text-red-700 dark:text-red-300`}><XCircle className="h-3.5 w-3.5" />Annuler</button>
            </div>
          </div>
        )}

        {activeSubTab === 'diagnostics' && (
          <div className="space-y-3 text-xs">
            {analysis.resume && <p className="rounded-lg border border-border bg-muted/20 p-3 text-sm leading-6">{analysis.resume}</p>}
            {alerts.length > 0 && <ul className="space-y-1 rounded-lg bg-amber-500/[0.08] p-3 text-amber-900 dark:text-amber-200">{alerts.map((item) => <li key={item}>• {item}</li>)}</ul>}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {([
                ['Déclarations en attente', facts.declarationsEnAttente],
                ['Pointages incomplets', facts.pointagesIncomplets],
                ['Absences en attente', facts.absencesEnAttente],
                ['Jours sans relevé', facts.joursSansReleve.length],
                ['Vidéos en attente', facts.youtube.contributionsEnAttente],
              ] as Array<[string, number | string | null]>).map(([label, value]) => (
                <div key={label} className="rounded-lg border border-border bg-background p-2.5">
                  <p className="text-[11px] text-muted-foreground">{label}</p>
                  <p className="mt-0.5 text-sm font-bold tabular-nums">{shown(value)}</p>
                </div>
              ))}
            </div>
            {facts.joursSansReleve.length > 0 && <p className="text-muted-foreground">Jours sans relevé ni déclaration : {facts.joursSansReleve.join(', ')}</p>}
            {facts.debats && <p className="text-muted-foreground">Débats : {facts.debats.constates} constaté(s), {facts.debats.validees} validée(s) · {facts.debats.attendusIndicatifs} attendu(s) indicatifs.</p>}
            {facts.declarationsParType && facts.declarationsParType.length > 0 && <div className="flex flex-wrap gap-1.5">{facts.declarationsParType.map((item) => <span key={item.type} className="rounded-full border border-border px-2.5 py-0.5">{item.label} : {item.total} ({item.validees} validées)</span>)}</div>}
            {(analysis.activites.synthese || analysis.activites.repartition.length > 0) && (
              <div className="space-y-1.5 rounded-lg border border-border p-3">
                <p className="font-semibold text-foreground">Activités synthétisées</p>
                {analysis.activites.synthese && <p className="text-muted-foreground">{analysis.activites.synthese}</p>}
                {analysis.activites.repartition.length > 0 && <div className="flex flex-wrap gap-1.5 pt-1">{analysis.activites.repartition.map((item) => <span key={item.nature} title={item.exemples.join(' · ')} className="rounded-full bg-muted px-2 py-0.5">{item.nature} : {item.nombre}</span>)}</div>}
              </div>
            )}
            <div className="grid gap-2.5 lg:grid-cols-2">
              {[['Points à vérifier', analysis.pointsAVerifier], ['Données manquantes', analysis.donneesManquantes], ['Corrections serveur', analysis.correctionsServeur], ['Écarts de rémunération', analysis.remuneration.ecarts]]
                .filter(([, list]) => (list as string[]).length > 0).map(([title, list]) => (
                  <div key={title as string} className="rounded-lg border border-border p-3">
                    <p className="font-semibold text-foreground">{title as string} ({(list as string[]).length})</p>
                    <ul className="mt-1.5 space-y-1 text-muted-foreground">{(list as string[]).map((item, index) => <li key={index}>• {item}</li>)}</ul>
                  </div>
                ))}
            </div>
            <p className="text-muted-foreground">{analysis.remuneration.reserve}</p>
          </div>
        )}
      </div>
    )}

    {!report && collaboratorId && busy !== 'generate' && (
      <p className="flex items-center gap-2 text-xs text-muted-foreground"><FileText className="h-4 w-4" />Aucun rapport actif pour {monthLabel(month)}.</p>
    )}

    {collaboratorId && (!report || activeSubTab === 'history') && (
      <div className="space-y-3 border-t border-border pt-3">
        <div className="space-y-2.5 rounded-xl border border-border bg-card p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold">Historique des rapports ({history.length})</p>
            {history.length > 0 && (
              <RhTableSearch
                value={historySearch}
                onChange={(val) => { setHistorySearch(val); setHistoryPage(1); }}
                placeholder="Rechercher mois, statut, montant…"
                ariaLabel="Rechercher dans l’historique des rapports"
                className="w-60"
              />
            )}
          </div>
          {history.length === 0 ? (
            <p className="text-xs text-muted-foreground">Aucun rapport enregistré pour ce collaborateur.</p>
          ) : filteredHistory.length === 0 ? (
            <p className="text-xs text-muted-foreground">Aucun rapport pour cette recherche.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Mois</th>
                    <th className="px-3 py-2 font-semibold">Statut</th>
                    <th className="px-3 py-2 font-semibold">Note</th>
                    <th className="px-3 py-2 font-semibold">Montant</th>
                    <th className="px-3 py-2 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {pagedHistory.map((item) => {
                    const isCurrent = report?.id === item.id;
                    return (
                      <tr key={item.id} className={isCurrent ? 'bg-primary/[0.05]' : 'hover:bg-muted/25'}>
                        <td className="whitespace-nowrap px-3 py-2 font-semibold tabular-nums">{item.month}</td>
                        <td className="whitespace-nowrap px-3 py-2">{MONTHLY_REPORT_STATUS_LABELS[item.status]}</td>
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums">{item.total ?? '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums">{item.amountMinor ? amountText(item.amountMinor, item.currency) : '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          <button type="button" onClick={() => { setMonth(item.month); setActiveSubTab('evaluation'); void openReport(item.id); }} className="rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-semibold hover:bg-muted">
                            {isCurrent ? 'Ouvert' : 'Ouvrir'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <RhTablePagination
                totalItems={filteredHistory.length}
                page={safeHistoryPage}
                pageSize={historyPageSize}
                onPageChange={setHistoryPage}
                onPageSizeChange={setHistoryPageSize}
                ariaLabel="Pagination de l’historique des rapports"
              />
            </div>
          )}
        </div>
        <DeliveryHistory deliveries={deliveries} />
      </div>
    )}
  </section>;
}
