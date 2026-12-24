'use client';
import { Fragment, useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, SlidersHorizontal } from 'lucide-react';
import { RhTablePagination, RhTableSearch, matchesSearchQuery } from './rh-table-controls';
import { YoutubeClaimAdmin } from './youtube-claim-admin';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { formatMinorUnits, parseMonthlyAmount, type RhCurrency } from '@/lib/redaction/rh/money';
import type { YoutubePerformance } from '@/lib/redaction/rh/youtube-performance';

const endpoint = '/api/redaction/rh/performances';
const statusLabels: Record<string, string> = { pending: 'En attente', approved: 'Validée', rejected: 'Refusée', cancelled: 'Annulée' };
function count(value: string | null) { return value === null ? '—' : BigInt(value).toLocaleString('fr-FR'); }
function csvCell(value: string) { const safe = /^[\s]*[=+@-]/.test(value) ? `'${value}` : value; return `"${safe.replaceAll('"', '""')}"`; }
export function YoutubePerformanceAdmin({ canManageBonus }: { canManageBonus: boolean }) {
  const [rows, setRows] = useState<YoutubePerformance[]>([]);
  const [showClaim, setShowClaim] = useState(false);
  const [openActionId, setOpenActionId] = useState<string | null>(null);
  const [filter, setFilter] = useState(''); const [month, setMonth] = useState('');
  const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(15);
  const [notes, setNotes] = useState<Record<string, string>>({}); const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [currencies, setCurrencies] = useState<Record<string, RhCurrency>>({});
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''); const [message, setMessage] = useState(''); const [reload, setReload] = useState(0);
  useEffect(() => {
    const refresh = () => setReload(n => n + 1);
    window.addEventListener('rh-performances-changed', refresh);
    return () => window.removeEventListener('rh-performances-changed', refresh);
  }, []);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true);
    fetchRedaction(endpoint, { cache: 'no-store', signal: controller.signal })
      .then(async r => { if (!r.ok) throw new Error(); setRows((await r.json()).performances); setError(''); })
      .catch(() => { if (!controller.signal.aborted) setError('Rapport YouTube indisponible. Vérifiez la migration et la clé YouTube côté serveur.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload]);
  const visible = rows.filter(item =>
    matchesSearchQuery(filter, [
      item.collaboratorName,
      item.title,
      item.role,
      item.submissionDate,
      statusLabels[item.status] ?? item.status,
      statusLabels[item.submissionStatus] ?? item.submissionStatus,
    ]) && (!month || item.submissionDate.startsWith(month))
  );
  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedVisible = visible.slice((safePage - 1) * pageSize, safePage * pageSize);
  const approved = visible.filter(row => row.status === 'approved' && row.submissionStatus === 'approved' && !row.unavailableAt);
  const uniqueVideos = [...new Map(approved.map(row => [row.videoId, row])).values()];
  function total(key: 'views' | 'likes' | 'comments') { const available = uniqueVideos.filter(row => row[key] !== null); return available.length ? count(available.reduce((sum, row) => sum + BigInt(row[key]!), BigInt(0)).toString()) : '—'; }
  async function request(url: string, method: 'POST' | 'PATCH', body?: object) {
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetchRedaction(url, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Action impossible.');
      setMessage('Décision enregistrée.'); setReload(n => n + 1); window.dispatchEvent(new Event('rh-submissions-changed'));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Action impossible.'); }
    finally { setBusy(false); }
  }
  function downloadCsv() {
    const columns = ['Date','Collaborateur','Rôle','Vidéo','Lien','Statut prestation','Statut contribution','Vues','J’aime','Commentaires','Relevé à','Prime évaluée','Devise','Justification'];
    const lines = [columns, ...visible.map(p => [p.submissionDate, p.collaboratorName || '', p.role, p.title, p.url, p.submissionStatus, p.status, p.status === 'approved' ? p.views ?? '' : '', p.status === 'approved' ? p.likes ?? '' : '', p.status === 'approved' ? p.comments ?? '' : '', p.checkedAt || '', p.status === 'approved' ? p.bonusMinor : '', p.bonusCurrency, p.bonusNote])];
    const blob = new Blob(['\uFEFF', lines.map(line => line.map(csvCell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const href = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = href; a.download = `performances-youtube-${month || 'toutes'}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  const renderActions = (item: YoutubePerformance) => (
    <div className="space-y-2 text-xs">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
        <span>Prestation : <strong className="text-foreground">{statusLabels[item.submissionStatus] ?? item.submissionStatus}</strong></span>
        <span>Relevé : {item.checkedAt ? new Date(item.checkedAt).toLocaleString('fr-FR') : 'inconnu'}</span>
        {item.unavailableAt && <span className="font-semibold text-amber-700 dark:text-amber-300">Vidéo indisponible</span>}
        {item.note && <span>Décision : {item.note}</span>}
        {item.bonusNote && <span>Motif prime : {item.bonusNote}</span>}
      </div>
      {item.status === 'pending' && <div className="space-y-2">
        {item.submissionStatus === 'pending' && <button type="button" disabled={busy || !!item.unavailableAt || Date.now() - new Date(item.checkedAt || 0).getTime() > 48 * 3600000} onClick={() => void request('/api/redaction/rh/declarations', 'PATCH', { id: item.submissionId, version: item.submissionVersion, decision: 'approve', note: notes[item.id] || '' })} className="rounded-lg border border-primary px-3 py-1.5 font-semibold text-primary disabled:opacity-50">Valider la prestation après vérification</button>}
        <label className="block">Note de décision (obligatoire en cas de refus)<input maxLength={500} className="mt-1 w-full rounded-lg border border-border bg-background p-2" value={notes[item.id] ?? ''} onChange={e => setNotes({ ...notes, [item.id]: e.target.value })} /></label>
        <div className="flex gap-2"><button type="button" disabled={busy || item.submissionStatus !== 'approved' || !!item.unavailableAt || Date.now() - new Date(item.checkedAt || 0).getTime() > 48 * 3600000} onClick={() => void request(endpoint, 'PATCH', { id: item.id, version: item.version, action: 'approve', note: notes[item.id] || '' })} className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground disabled:opacity-50">Valider la contribution</button><button type="button" disabled={busy || !notes[item.id]?.trim()} onClick={() => void request(endpoint, 'PATCH', { id: item.id, version: item.version, action: 'reject', note: notes[item.id] })} className="rounded-lg border border-rose-500 px-3 py-1.5 font-semibold text-rose-700 disabled:opacity-50">Refuser</button></div>
      </div>}
      {item.status === 'approved' && <div className="space-y-2">
        {canManageBonus && <button type="button" disabled={busy} aria-pressed={item.bonusVisible !== false} onClick={() => void request(endpoint, 'PATCH', { id: item.id, version: item.version, action: 'visibility', visible: item.bonusVisible !== false ? 'hide' : 'show' })} className="text-xs font-semibold text-primary underline disabled:opacity-50">{item.bonusVisible !== false ? 'Masquer la prime au collaborateur' : 'Afficher la prime au collaborateur'}</button>}
        {canManageBonus && <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); const value = parseMonthlyAmount(amounts[item.id] ?? ''); if (value === null) { setError('Montant de prime invalide.'); return; } void request(endpoint, 'PATCH', { id: item.id, version: item.version, action: 'bonus', amount: value.toString(), currency: currencies[item.id] || item.bonusCurrency, note: notes[item.id] || '' }); }}><label>Prime (montant décimal)<input required inputMode="decimal" className="mt-1 block w-28 rounded-lg border border-border bg-background p-1.5" value={amounts[item.id] ?? ''} onChange={e => setAmounts({ ...amounts, [item.id]: e.target.value })} placeholder="0,00" /></label><label>Devise<select className="mt-1 block rounded-lg border border-border bg-background p-1.5" value={currencies[item.id] || item.bonusCurrency} onChange={e => setCurrencies({ ...currencies, [item.id]: e.target.value as RhCurrency })}><option>CDF</option><option>USD</option></select></label><label>Justification / caisse<input maxLength={500} className="mt-1 block w-52 rounded-lg border border-border bg-background p-1.5" value={notes[item.id] ?? ''} onChange={e => setNotes({ ...notes, [item.id]: e.target.value })} /></label><button disabled={busy} className="rounded-lg border border-primary px-3 py-1.5 font-semibold text-primary disabled:opacity-50">Enregistrer l’évaluation</button></form>}
      </div>}
    </div>
  );
  return <section id="performances-youtube" className="scroll-mt-6 space-y-3.5 rounded-xl border border-border bg-card p-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-display text-lg font-bold">Performances YouTube · équipe</h2></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => setShowClaim(value => !value)} aria-expanded={showClaim} className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold">{showClaim ? 'Fermer' : '+ Ajouter une vidéo'}</button><button type="button" disabled={busy} onClick={() => void request(`${endpoint}/actualiser`, 'POST')} className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold disabled:opacity-50">Actualiser (6 h)</button><button type="button" disabled={!visible.length} onClick={downloadCsv} className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold disabled:opacity-50">Rapport CSV</button></div></div>
    {showClaim && <YoutubeClaimAdmin linkedSubmissionIds={rows.map(row => row.submissionId)} onAdded={() => { setReload(n => n + 1); window.dispatchEvent(new Event('rh-submissions-changed')); }} />}
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}{message && <p role="status" className="text-sm text-primary">{message}</p>}
    <div className="grid grid-cols-3 gap-2">{([['Vues', total('views')], ['J’aime', total('likes')], ['Commentaires', total('comments')]] as const).map(([label,value]) => <div key={label} className="rounded-lg bg-muted/60 px-3 py-2"><p className="text-[11px] text-muted-foreground">{label} · validées</p><p className="text-base font-bold tabular-nums">{value}</p></div>)}</div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <RhTableSearch
          value={filter}
          onChange={(val) => { setFilter(val); setPage(1); }}
          placeholder="Rechercher collaborateur, vidéo, rôle, statut…"
          ariaLabel="Filtrer collaborateurs et vidéos"
          className="w-64 sm:w-72"
        />
        <input aria-label="Mois de la prestation" type="month" className="h-9 rounded-lg border border-border bg-background px-3 text-xs" value={month} onChange={e => { setMonth(e.target.value); setPage(1); }} />
      </div>
      <span className="text-xs text-muted-foreground">{visible.length} contribution{visible.length !== 1 ? 's' : ''}</span>
    </div>
    {loading && <p role="status">Chargement…</p>}
    {!loading && !visible.length && <p className="text-sm text-muted-foreground">Aucune contribution pour ces filtres.</p>}

    {/* Mobile : cartes compactes */}
    {visible.length > 0 && <div className="max-h-[45rem] space-y-2.5 overflow-y-auto lg:hidden">{visible.map(item => {
      const actionsOpen = openActionId === item.id;
      return <article key={item.id} className="rounded-xl border border-border p-3 text-sm">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-bold">{item.collaboratorName} · {item.role}</p>
            <p className="text-xs text-muted-foreground">{item.submissionDate} · {statusLabels[item.status] ?? item.status}</p>
          </div>
          <button type="button" aria-expanded={actionsOpen} onClick={() => setOpenActionId(actionsOpen ? null : item.id)} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-semibold text-primary">
            <SlidersHorizontal className="h-3 w-3" /> {actionsOpen ? 'Fermer' : 'Actions'}
          </button>
        </div>
        <a href={item.url} rel="noopener noreferrer" target="_blank" className="mt-1 block truncate text-xs text-primary underline">{item.title} ↗</a>
        <p className="mt-1 text-xs tabular-nums text-muted-foreground">Vues {count(item.views)} · J’aime {count(item.likes)} · Comm. {count(item.comments)}{item.status === 'approved' ? ` · Prime ${formatMinorUnits(BigInt(item.bonusMinor), item.bonusCurrency)}` : ''}</p>
        {actionsOpen && <div className="mt-2.5 border-t border-border pt-2.5">{renderActions(item)}</div>}
      </article>;
    })}</div>}

    {/* Desktop (>= lg) : tableau compact avec actions en toggle */}
    {visible.length > 0 && <div className="hidden overflow-x-auto rounded-xl border border-border lg:block">
      <table className="w-full text-left text-xs">
        <thead className="bg-muted/60 text-[11px] uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-3 py-2.5 font-semibold">Date</th>
            <th className="px-3 py-2.5 font-semibold">Collaborateur</th>
            <th className="px-3 py-2.5 font-semibold">Vidéo</th>
            <th className="px-3 py-2.5 text-right font-semibold">Vues</th>
            <th className="px-3 py-2.5 text-right font-semibold">J’aime</th>
            <th className="px-3 py-2.5 text-right font-semibold">Comm.</th>
            <th className="px-3 py-2.5 font-semibold">Statut</th>
            <th className="px-3 py-2.5 text-right font-semibold">Prime</th>
            <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {pagedVisible.map((item) => {
            const actionsOpen = openActionId === item.id;
            const hasAction = item.status === 'pending' || (item.status === 'approved' && canManageBonus);
            return <Fragment key={item.id}>
              <tr className={`transition-colors ${actionsOpen ? 'bg-primary/[0.04]' : 'hover:bg-muted/30'}`}>
                <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted-foreground">{item.submissionDate}</td>
                <td className="px-3 py-2">
                  <p className="font-semibold text-foreground">{item.collaboratorName}</p>
                  <p className="text-[11px] text-muted-foreground">{item.role}</p>
                </td>
                <td className="max-w-[230px] px-3 py-2">
                  <a href={item.url} rel="noopener noreferrer" target="_blank" title={item.title} className="block truncate font-medium text-primary hover:underline">
                    {item.title} ↗
                  </a>
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums">{count(item.views)}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-muted-foreground">{count(item.likes)}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-muted-foreground">{count(item.comments)}</td>
                <td className="whitespace-nowrap px-3 py-2">
                  <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    item.status === 'approved'
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : item.status === 'rejected'
                        ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                        : 'bg-amber-500/10 text-amber-800 dark:text-amber-300'
                  }`}>
                    {statusLabels[item.status] ?? item.status}
                  </span>
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums">
                  {item.status === 'approved' ? formatMinorUnits(BigInt(item.bonusMinor), item.bonusCurrency) : '—'}
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  {hasAction ? (
                    <button
                      type="button"
                      aria-expanded={actionsOpen}
                      aria-label={`Actions pour ${item.collaboratorName}`}
                      onClick={() => setOpenActionId(actionsOpen ? null : item.id)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        actionsOpen
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-foreground hover:bg-muted'
                      }`}
                    >
                      {actionsOpen ? <>Fermer <ChevronUp className="h-3 w-3" /></> : <>Gérer <ChevronDown className="h-3 w-3" /></>}
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-expanded={actionsOpen}
                      onClick={() => setOpenActionId(actionsOpen ? null : item.id)}
                      className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      Détails {actionsOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    </button>
                  )}
                </td>
              </tr>
              {actionsOpen && <tr className="bg-muted/25">
                <td colSpan={9} className="px-4 py-3">{renderActions(item)}</td>
              </tr>}
            </Fragment>;
          })}
        </tbody>
      </table>
      <RhTablePagination
        totalItems={visible.length}
        page={safePage}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        ariaLabel="Pagination performances YouTube"
      />
    </div>}
    {rows.length === 500 && <p className="text-xs text-muted-foreground">500 dernières contributions affichées.</p>}
  </section>;
}
