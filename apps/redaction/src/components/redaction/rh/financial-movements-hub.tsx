'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Coins,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Loader2,
  Printer,
  RefreshCw,
  Search,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  WalletCards,
} from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { deliverRhDocument, inNativeRhApp } from '@/lib/redaction/rh/browser-document';
import { formatMinorUnits, type RhCurrency } from '@/lib/redaction/rh/money';
import type {
  FinancialLedgerSnapshot,
  FinancialMovementEntry,
  LedgerKindFilter,
  LedgerProviderFilter,
  LedgerStatusBucket,
} from '@/lib/redaction/rh/financial-ledger';

type PresetRange = 'month' | '30d' | 'prev_month' | 'year' | 'all' | 'custom';

function computePresetDates(preset: PresetRange): { from: string; to: string } {
  const now = new Date();
  const today = now.toLocaleDateString('en-CA', { timeZone: 'Africa/Kinshasa' });
  const [y, m] = today.split('-').map(Number);

  if (preset === 'month') {
    return {
      from: `${y}-${String(m).padStart(2, '0')}-01`,
      to: today,
    };
  }
  if (preset === '30d') {
    const start = new Date(now.getTime() - 29 * 86_400_000).toLocaleDateString('en-CA', {
      timeZone: 'Africa/Kinshasa',
    });
    return { from: start, to: today };
  }
  if (preset === 'prev_month') {
    const prevYear = m === 1 ? y - 1 : y;
    const prevMonth = m === 1 ? 12 : m - 1;
    const lastDay = new Date(Date.UTC(prevYear, prevMonth, 0)).getUTCDate();
    return {
      from: `${prevYear}-${String(prevMonth).padStart(2, '0')}-01`,
      to: `${prevYear}-${String(prevMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
    };
  }
  if (preset === 'year') {
    return { from: `${y}-01-01`, to: today };
  }
  return { from: '', to: '' };
}

function money(minor: string, currency: RhCurrency) {
  try {
    return formatMinorUnits(BigInt(minor), currency);
  } catch {
    return `0,00 ${currency}`;
  }
}

function signedMoney(minor: string, currency: RhCurrency, positive: boolean) {
  return `${positive ? '+' : '−'} ${money(minor, currency)}`;
}

function kindBadge(entry: FinancialMovementEntry) {
  if (entry.kind === 'deposit') {
    return { label: 'Dépôt', tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300', isIn: true };
  }
  if (entry.kind === 'withdrawal') {
    return { label: 'Retrait', tone: 'bg-sky-500/15 text-sky-700 dark:text-sky-300', isIn: false };
  }
  if (entry.kind === 'remuneration') {
    return { label: 'Rémunération', tone: 'bg-violet-500/15 text-violet-700 dark:text-violet-300', isIn: true };
  }
  if (entry.direction === 'debit') {
    return { label: 'Débit RH', tone: 'bg-rose-500/15 text-rose-700 dark:text-rose-300', isIn: false };
  }
  return { label: 'Crédit RH', tone: 'bg-amber-500/15 text-amber-800 dark:text-amber-300', isIn: true };
}

function providerBadge(provider: FinancialMovementEntry['provider']) {
  if (provider === 'pawapay') return 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30';
  if (provider === 'maishapay') return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
  if (provider === 'saspay') return 'bg-primary/10 text-primary border-primary/30';
  return 'bg-muted text-muted-foreground border-border';
}

export function FinancialMovementsHub({
  canManage = false,
  defaultKind = 'all',
  compactHeader = false,
}: {
  canManage?: boolean;
  defaultKind?: LedgerKindFilter;
  compactHeader?: boolean;
}) {
  const initialDates = computePresetDates('month');
  const [preset, setPreset] = useState<PresetRange>('month');
  const [kind, setKind] = useState<LedgerKindFilter>(defaultKind);
  const [provider, setProvider] = useState<LedgerProviderFilter>('all');
  const [currency, setCurrency] = useState<'all' | RhCurrency>('all');
  const [status, setStatus] = useState<LedgerStatusBucket>('all');
  const [from, setFrom] = useState(initialDates.from);
  const [to, setTo] = useState(initialDates.to);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const [snapshot, setSnapshot] = useState<FinancialLedgerSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState<'pdf' | 'csv' | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setSearch(searchInput.trim()), 260);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const buildParams = useCallback(() => {
    const params = new URLSearchParams({
      kind,
      provider,
      currency,
      status,
    });
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (search) params.set('search', search);
    return params;
  }, [kind, provider, currency, status, from, to, search]);

  const loadLedger = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = buildParams();
      const res = await fetchRedaction(`/api/redaction/rh/mouvements?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ledger) {
        throw new Error(data?.error || 'Impossible de charger les mouvements financiers.');
      }
      setSnapshot(data.ledger as FinancialLedgerSnapshot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur réseau lors du chargement.');
    } finally {
      setLoading(false);
    }
  }, [buildParams]);

  useEffect(() => {
    void loadLedger();
  }, [loadLedger]);

  function applyPreset(next: PresetRange) {
    setPreset(next);
    if (next !== 'custom') {
      const dates = computePresetDates(next);
      setFrom(dates.from);
      setTo(dates.to);
    }
  }

  async function downloadPdf(printMode = false) {
    setDownloading('pdf');
    setError(null);
    setNotice(null);
    const tab = !inNativeRhApp() && printMode ? window.open('about:blank', '_blank') : null;
    if (tab) tab.document.body.textContent = 'Préparation du relevé financier PDF…';
    try {
      const params = buildParams();
      const res = await fetchRedaction(`/api/redaction/rh/mouvements/pdf?${params.toString()}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || 'Export PDF impossible.');
      }
      const blob = await res.blob();
      if (tab && !tab.closed) {
        const url = URL.createObjectURL(blob);
        tab.location.replace(url);
        window.setTimeout(() => URL.revokeObjectURL(url), 300_000);
        setNotice('Relevé PDF ouvert dans un nouvel onglet.');
      } else {
        const stamp = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Kinshasa' });
        await deliverRhDocument(blob, `releve-financier-${stamp}.pdf`);
        setNotice('Relevé financier PDF téléchargé.');
      }
    } catch (err) {
      tab?.close();
      setError(err instanceof Error ? err.message : 'Export PDF impossible.');
    } finally {
      setDownloading(null);
    }
  }

  async function downloadCsv() {
    setDownloading('csv');
    setError(null);
    setNotice(null);
    try {
      const params = buildParams();
      params.set('format', 'csv');
      const res = await fetchRedaction(`/api/redaction/rh/mouvements?${params.toString()}`, {
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('Export CSV impossible.');
      const blob = await res.blob();
      const stamp = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Kinshasa' });
      await deliverRhDocument(blob, `mouvements-financiers-${stamp}.csv`);
      setNotice('Journal CSV téléchargé.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export CSV impossible.');
    } finally {
      setDownloading(null);
    }
  }

  async function syncRow(entry: FinancialMovementEntry) {
    if (!canManage) return;
    setSyncingId(entry.id);
    setError(null);
    setNotice(null);
    try {
      const payload =
        entry.kind === 'deposit'
          ? { kind: 'deposit', reference: entry.reference }
          : { kind: 'withdrawal', withdrawalId: entry.id.replace(/^withdrawal:/, '') };
      const res = await fetchRedaction('/api/redaction/rh/mouvements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Synchronisation impossible.');
      setNotice('Statut vérifié auprès de la passerelle.');
      void loadLedger();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Synchronisation impossible.');
    } finally {
      setSyncingId(null);
    }
  }

  const currenciesToShow: RhCurrency[] = currency === 'all' ? ['USD', 'CDF'] : [currency];

  return (
    <div className="space-y-5">
      {/* En-tête & Actions export */}
      {!compactHeader && (
        <section className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/[0.08] via-card to-card p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
                <WalletCards className="h-5 w-5" />
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">
                  Trésorerie & Comptabilité RH
                </p>
                <h2 className="mt-0.5 font-display text-xl font-bold">Mouvements financiers & Relevés</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Historique unifié des dépôts (`/soutenir` & Admin RH), retraits collaborateurs (pawaPay, MaishaPay, SasPay, manuel), rémunérations et ajustements.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/rh/releves"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-semibold hover:bg-muted"
              >
                <FileText className="h-3.5 w-3.5" /> Relevés individuels
              </Link>
              <Link
                href="/rh/retraits"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-semibold hover:bg-muted"
              >
                <Coins className="h-3.5 w-3.5" /> File des retraits
              </Link>
            </div>
          </div>
        </section>
      )}

      {notice && (
        <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-900 dark:text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs font-medium text-red-900 dark:text-red-200">
          {error}
        </div>
      )}

      {/* Filtres & Exports */}
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['month', 'Ce mois'],
                ['30d', '30 jours'],
                ['prev_month', 'Mois dernier'],
                ['year', 'Cette année'],
                ['all', 'Tout'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => applyPreset(id)}
                className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                  preset === id
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'border border-border bg-background text-muted-foreground hover:text-foreground'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadLedger()}
              disabled={loading}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold hover:bg-muted disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Actualiser
            </button>
            <button
              type="button"
              onClick={() => void downloadCsv()}
              disabled={downloading !== null}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold hover:bg-muted disabled:opacity-50"
            >
              {downloading === 'csv' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />}
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => void downloadPdf(false)}
              disabled={downloading !== null}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-bold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {downloading === 'pdf' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              Relevé PDF
            </button>
            {!inNativeRhApp() && (
              <button
                type="button"
                onClick={() => void downloadPdf(true)}
                disabled={downloading !== null}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold hover:bg-muted disabled:opacity-50"
              >
                <Printer className="h-3.5 w-3.5" /> Imprimer
              </button>
            )}
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
          <div className="space-y-1">
            <label className="flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
              <Filter className="h-3 w-3" /> Type de mouvement
            </label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as LedgerKindFilter)}
              className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs font-medium"
            >
              <option value="all">Tous mouvements</option>
              <option value="treasury">Trésorerie (Dépôts & Retraits)</option>
              <option value="deposit">Dépôts / Encaissements</option>
              <option value="withdrawal">Retraits / Décaissements</option>
              <option value="remuneration">Rémunérations validées</option>
              <option value="adjustment">Ajustements RH</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
              <SlidersHorizontal className="h-3 w-3" /> Passerelle / Canal
            </label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as LedgerProviderFilter)}
              className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs font-medium"
            >
              <option value="all">Toutes</option>
              <option value="pawapay">pawaPay</option>
              <option value="maishapay">MaishaPay</option>
              <option value="saspay">SasPay</option>
              <option value="manual">Manuel / RH</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-muted-foreground">Devise</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value === 'USD' || e.target.value === 'CDF' ? e.target.value : 'all')}
              className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs font-medium"
            >
              <option value="all">USD & CDF</option>
              <option value="USD">USD uniquement</option>
              <option value="CDF">CDF uniquement</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-muted-foreground">Statut</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as LedgerStatusBucket)}
              className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs font-medium"
            >
              <option value="all">Tous statuts</option>
              <option value="settled">Confirmés / Payés</option>
              <option value="pending">En attente / En cours</option>
              <option value="failed">Échoués / Refusés</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-muted-foreground">Du</label>
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setPreset('custom');
                setFrom(e.target.value);
              }}
              className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-muted-foreground">Au</label>
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setPreset('custom');
                setTo(e.target.value);
              }}
              className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs"
            />
          </div>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Rechercher par référence, nom, numéro de téléphone, opérateur ou motif..."
            className="h-9 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-xs"
          />
        </div>
      </section>

      {/* KPI Synthèse par devise */}
      {snapshot && (
        <section className="grid gap-4 lg:grid-cols-2">
          {currenciesToShow.map((cur) => {
            const s = snapshot.totalsByCurrency[cur];
            const netBig = BigInt(s.netCashflowMinor);
            const pendingOut = s.withdrawalsPendingMinor;
            const pendingIn = s.depositsPendingMinor;
            return (
              <div key={cur} className="rounded-2xl border border-border bg-card p-4 sm:p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between border-b border-border pb-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-primary">
                    Balance des flux · {cur}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      netBig >= BigInt(0)
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {netBig >= BigInt(0) ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                    Flux net : {netBig >= BigInt(0) ? '+' : '−'} {money((netBig < BigInt(0) ? -netBig : netBig).toString(), cur)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
                  <div className="rounded-xl border border-border bg-background/70 p-2.5">
                    <p className="text-[10px] font-semibold text-muted-foreground">Dépôts confirmés</p>
                    <p className="mt-1 font-bold text-emerald-700 dark:text-emerald-400">
                      +{money(s.depositsPaidMinor, cur)}
                    </p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">{s.depositsCount} op.</p>
                  </div>

                  <div className="rounded-xl border border-border bg-background/70 p-2.5">
                    <p className="text-[10px] font-semibold text-muted-foreground">Retraits payés</p>
                    <p className="mt-1 font-bold text-foreground">−{money(s.withdrawalsPaidMinor, cur)}</p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">{s.withdrawalsCount} op.</p>
                  </div>

                  <div className="rounded-xl border border-border bg-background/70 p-2.5">
                    <p className="text-[10px] font-semibold text-muted-foreground">En cours / Attente</p>
                    <p className="mt-1 font-bold text-amber-700 dark:text-amber-400">
                      {money((BigInt(pendingIn) + BigInt(pendingOut)).toString(), cur)}
                    </p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      Dép. {money(pendingIn, cur)} · Ret. {money(pendingOut, cur)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-background/70 p-2.5">
                    <p className="text-[10px] font-semibold text-muted-foreground">Rémun. & Frais</p>
                    <p className="mt-1 font-bold text-violet-700 dark:text-violet-300">
                      {money(s.remunerationsValidatedMinor, cur)}
                    </p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      Frais : {money(s.gatewayFeesMinor, cur)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Ventilation par passerelle */}
      {snapshot && (
        <section className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {snapshot.byGateway.map((gw) => {
            const active = provider === gw.provider;
            return (
              <button
                key={gw.provider}
                type="button"
                onClick={() => setProvider(active ? 'all' : gw.provider)}
                className={`rounded-2xl border p-3.5 text-left transition ${
                  active
                    ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/30'
                    : 'border-border bg-card hover:bg-muted/40'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">{gw.label}</span>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                    {gw.settledCount} OK · {gw.pendingCount} en cours
                  </span>
                </div>
                <div className="mt-2 space-y-0.5 text-[11px]">
                  <p className="text-emerald-700 dark:text-emerald-400">
                    Entrées : {money(gw.depositsUsdMinor, 'USD')} · {money(gw.depositsCdfMinor, 'CDF')}
                  </p>
                  <p className="text-muted-foreground">
                    Sorties : {money(gw.payoutsUsdMinor, 'USD')} · {money(gw.payoutsCdfMinor, 'CDF')}
                  </p>
                </div>
              </button>
            );
          })}
        </section>
      )}

      {/* Journal des mouvements */}
      <section className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
          <h3 className="text-sm font-bold">
            Journal des opérations ({snapshot?.totalMatchedCount ?? 0})
          </h3>
          {snapshot && snapshot.totalMatchedCount > snapshot.movements.length && (
            <span className="text-[11px] text-muted-foreground">
              Affichage des {snapshot.movements.length} plus récentes (export CSV/PDF complet disponible)
            </span>
          )}
        </div>

        {loading && !snapshot ? (
          <div className="flex items-center gap-2 p-6 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Chargement des mouvements financiers...
          </div>
        ) : !snapshot || snapshot.movements.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            Aucun mouvement financier ne correspond aux filtres sélectionnés.
          </div>
        ) : (
          <>
            {/* Cartes Mobile */}
            <div className="divide-y divide-border md:hidden">
              {snapshot.movements.map((m) => {
                const badge = kindBadge(m);
                return (
                  <article key={m.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.tone}`}>
                          {badge.isIn ? <ArrowDownLeft className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
                          {badge.label}
                        </span>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${providerBadge(m.provider)}`}>
                          {m.provider}
                        </span>
                        {m.gatewayMode && (
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">
                            {m.gatewayMode}
                          </span>
                        )}
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          m.statusBucket === 'settled'
                            ? 'bg-emerald-600 text-white'
                            : m.statusBucket === 'failed'
                              ? 'bg-red-600 text-white'
                              : 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                        }`}
                      >
                        {m.statusBucket === 'settled' ? 'Confirmé' : m.statusBucket === 'failed' ? 'Échoué' : 'En cours'}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-sm truncate">{m.counterparty}</p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          {m.channelLabel}{m.accountHint ? ` · ${m.accountHint}` : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className={`text-sm font-bold ${badge.isIn ? 'text-emerald-700 dark:text-emerald-400' : 'text-foreground'}`}>
                          {signedMoney(m.amountMinor, m.currency, badge.isIn)}
                        </p>
                        {m.requestedAmountMinor && m.requestedCurrency && (
                          <p className="text-[10px] text-muted-foreground">
                            Dem. {money(m.requestedAmountMinor, m.requestedCurrency)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-muted-foreground">
                      <span className="font-mono">{m.reference} · {new Date(m.occurredAt).toLocaleString('fr-FR')}</span>
                      <div className="flex items-center gap-2">
                        {m.collaboratorId && (
                          <Link
                            href={`/rh/releves?collaboratorId=${m.collaboratorId}`}
                            className="font-semibold text-primary underline"
                          >
                            Relevé
                          </Link>
                        )}
                        {m.canSyncGateway && canManage && (
                          <button
                            type="button"
                            onClick={() => void syncRow(m)}
                            disabled={syncingId === m.id}
                            className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-0.5 text-[10px] font-semibold text-foreground hover:bg-muted"
                          >
                            {syncingId === m.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                            Sync
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Tableau Desktop */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-xs">
                <thead className="bg-muted/50 text-left">
                  <tr>
                    <th className="p-3">Date</th>
                    <th className="p-3">Type / Passerelle</th>
                    <th className="p-3">Tiers / Origine</th>
                    <th className="p-3">Référence / Canal</th>
                    <th className="p-3 text-right">Montant</th>
                    <th className="p-3">Statut</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.movements.map((m) => {
                    const badge = kindBadge(m);
                    return (
                      <tr key={m.id} className="border-t border-border hover:bg-muted/20">
                        <td className="p-3 whitespace-nowrap text-muted-foreground">
                          <p className="font-medium text-foreground">{m.dateYmd}</p>
                          <p className="text-[10px]">{new Date(m.occurredAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>
                        </td>
                        <td className="p-3">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${badge.tone}`}>
                              {badge.isIn ? <ArrowDownLeft className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
                              {badge.label}
                            </span>
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${providerBadge(m.provider)}`}>
                              {m.provider}
                            </span>
                            {m.gatewayMode && (
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">
                                {m.gatewayMode}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-3">
                          <p className="font-semibold text-foreground">{m.counterparty}</p>
                          <p className="text-[11px] text-muted-foreground">{m.sourceLabel}</p>
                          {m.note && (
                            <p className="mt-0.5 max-w-[240px] truncate text-[10px] text-muted-foreground" title={m.note}>
                              {m.note}
                            </p>
                          )}
                        </td>
                        <td className="p-3">
                          <p className="font-mono font-semibold">{m.reference}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {m.channelLabel}{m.accountHint ? ` · ${m.accountHint}` : ''}
                          </p>
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          <p className={`font-bold ${badge.isIn ? 'text-emerald-700 dark:text-emerald-400' : 'text-foreground'}`}>
                            {signedMoney(m.amountMinor, m.currency, badge.isIn)}
                          </p>
                          {m.requestedAmountMinor && m.requestedCurrency && (
                            <p className="text-[10px] text-muted-foreground">
                              Dem. {money(m.requestedAmountMinor, m.requestedCurrency)}
                              {m.fxRateUsed ? ` @ ${m.fxRateUsed}` : ''}
                            </p>
                          )}
                          {m.feeMinor && Number(m.feeMinor) > 0 && (
                            <p className="text-[10px] text-muted-foreground">Frais : {money(m.feeMinor, m.currency)}</p>
                          )}
                        </td>
                        <td className="p-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              m.statusBucket === 'settled'
                                ? 'bg-emerald-600 text-white'
                                : m.statusBucket === 'failed'
                                  ? 'bg-red-600 text-white'
                                  : 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                            }`}
                          >
                            {m.statusBucket === 'settled' ? 'Confirmé' : m.statusBucket === 'failed' ? 'Échoué' : 'En cours'}
                          </span>
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {m.canSyncGateway && canManage && (
                              <button
                                type="button"
                                onClick={() => void syncRow(m)}
                                disabled={syncingId === m.id}
                                className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-semibold hover:bg-muted disabled:opacity-50"
                              >
                                {syncingId === m.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                                Sync
                              </button>
                            )}
                            {m.collaboratorId && (
                              <Link
                                href={`/rh/releves?collaboratorId=${m.collaboratorId}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] font-semibold hover:bg-muted"
                              >
                                <FileText className="h-3 w-3" /> Relevé
                              </Link>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
