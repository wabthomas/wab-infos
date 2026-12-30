'use client';
import { useRhNotice } from './use-rh-notice';

import { useEffect, useState } from 'react';
import { ArrowDownUp, CheckCircle2, Clock3, Eye, EyeOff, Loader2, ReceiptText, WalletCards, X } from 'lucide-react';
import { QUEUE_LIMIT, queueUrl, withdrawalAnchor, type QueueWithdrawal } from '@/lib/redaction/rh/queues';
import { RhQueueCard, RhQueueState, RhSegmentedTabs } from './rh-mobile-kit';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { formatMinorUnits, type RhCurrency } from '@/lib/redaction/rh/money';
import { validateOpeningBalance } from '@/lib/redaction/rh/opening-balances';
import { payoutKindForWithdrawal, validateWithdrawalDecision, type AdminPayoutMethodSummary, type AdminWithdrawal, type Balance, type Withdrawal } from '@/lib/redaction/rh/withdrawals';
import type { Collaborator } from '@/lib/redaction/rh/collaborator';
import { PaymentReceipt } from './payment-receipt';
import { BalanceHero } from './balance-hero';
import { ReleveButton } from './releve-button';
import { providerLabel } from '@/lib/redaction/rh/payouts';
import { repairLegacyMojibake } from '@/lib/redaction/rh/repair-text';

const labels = {
  pending: 'En attente',
  approved: 'Approuvée',
  processing: 'En cours',
  rejected: 'Refusée',
  cancelled: 'Annulée',
  paid: 'Payée',
} as const;
const methods = {
  mobile_money: 'Mobile Money',
  virement: 'Virement',
  crypto: 'Crypto',
  especes: 'Espèces',
  autre: 'Autre',
} as const;
const statusTones: Record<string, string> = {
  pending: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  approved: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  processing: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  paid: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  rejected: 'bg-rose-500/10 text-rose-700 dark:text-rose-400',
  cancelled: 'bg-muted text-muted-foreground',
};
const statusOrder: Record<string, number> = { pending: 0, approved: 1, processing: 2, paid: 3, rejected: 4, cancelled: 5 };
type SasPayAdminInfo = { provider?: 'saspay' | 'maishapay' | 'pawapay' | 'cryptomus' | 'kotanipay'; enabled: boolean; mode: 'sandbox' | 'live'; allowUsdToCdf: boolean; usdToCdfRate: number; supportsUsdNative?: boolean };

function withdrawalRef(withdrawal: Withdrawal): string {
  return withdrawal.paymentReference?.trim() || `#${withdrawal.id.slice(0, 8).toUpperCase()}`;
}

type Filter = 'all' | 'to_process' | 'paid';

export function WithdrawalReview({
  enabled,
  today,
  allowOpening,
  readOnly = false,
  initialCollaboratorId,
  initialCurrency,
}: {
  enabled: boolean;
  today: string;
  allowOpening: boolean;
  readOnly?: boolean;
  initialCollaboratorId?: string;
  initialCurrency?: RhCurrency;
}) {
  const [people, setPeople] = useState<Collaborator[]>([]);
  const [person, setPerson] = useState(initialCollaboratorId ?? '');
  const [balances, setBalances] = useState<Balance[]>([]);
  const [items, setItems] = useState<AdminWithdrawal[]>([]);
  const [payoutMethods, setPayoutMethods] = useState<AdminPayoutMethodSummary[]>([]);
  const [selectedMethods, setSelectedMethods] = useState<Record<string, string>>({});
  const [displayCurrency, setDisplayCurrency] = useState<RhCurrency>(initialCurrency ?? 'USD');
  const [filter, setFilter] = useState<Filter>('to_process');
  const [openingCurrency, setOpeningCurrency] = useState<RhCurrency>(initialCurrency ?? 'USD');
  const [openingMonth, setOpeningMonth] = useState(today.slice(0, 7));
  const [openingAmount, setOpeningAmount] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [dates, setDates] = useState<Record<string, string>>({});
  const [refs, setRefs] = useState<Record<string, string>>({});
  const [partialAmounts, setPartialAmounts] = useState<Record<string, string>>({});
  const [saspay, setSaspay] = useState<SasPayAdminInfo | null>(null);
  const [error, setError] = useRhNotice('error');
  const [message, setMessage] = useRhNotice('success');
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [receiptWithdrawal, setReceiptWithdrawal] = useState<Withdrawal | null>(null);
  // Révision 5b (mobile) : file « À traiter » de toute l’équipe ; toucher une carte ouvre le dossier existant
  // (décision, paiement, reçu inchangés), positionné sur la demande.
  const [tab, setTab] = useState<'queue' | 'person'>(initialCollaboratorId ? 'person' : 'queue');
  const [queue, setQueue] = useState<QueueWithdrawal[]>([]);
  const [queueLoading, setQueueLoading] = useState(true);
  const [queueFailed, setQueueFailed] = useState(false);
  const [showAmounts, setShowAmounts] = useState(true);
  const [focusId, setFocusId] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    fetchRedaction('/api/redaction/rh/collaborateurs', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        const active = data.collaborators.filter((entry: Collaborator) => !entry.archived);
        setPeople(active);
        setPerson((current) => {
          const candidate = initialCollaboratorId || current;
          return active.some((entry: Collaborator) => entry.id === candidate) ? candidate : '';
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Impossible de charger les collaborateurs.');
      });
    return () => controller.abort();
  }, [enabled, reload, initialCollaboratorId]);

  useEffect(() => {
    setItems([]);
    setPayoutMethods([]);
    setSelectedMethods({});
    setBalances([]);
    setFailed(false);
    setNotes({});
    setDates({});
    setRefs({});
    if (!enabled || !person) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError('');
    fetchRedaction(`/api/redaction/rh/retraits?${new URLSearchParams({ collaboratorId: person })}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        setItems(data.withdrawals ?? []);
        setPayoutMethods(data.payoutMethods ?? []);
        setBalances(data.balances ?? []);
        setSaspay(data.saspay ?? null);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFailed(true);
          setError('Impossible de charger les retraits.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [enabled, person, reload]);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setQueueLoading(true); setQueueFailed(false);
    fetchRedaction(queueUrl('/api/redaction/rh/retraits'), { cache: 'no-store', signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error(); setQueue((await response.json()).withdrawals ?? []); })
      .catch(() => { if (!controller.signal.aborted) setQueueFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setQueueLoading(false); });
    return () => controller.abort();
  }, [enabled, reload]);

  // Après ouverture depuis la file : défiler jusqu’à la demande une fois le dossier chargé.
  useEffect(() => {
    if (!focusId || loading) return;
    const node = document.getElementById(withdrawalAnchor(focusId));
    if (!node) return;
    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    node.classList.add('ring-2', 'ring-primary');
    const timer = window.setTimeout(() => { node.classList.remove('ring-2', 'ring-primary'); setFocusId(null); }, 2400);
    return () => window.clearTimeout(timer);
  }, [focusId, loading, items]);

  function openFromQueue(item: QueueWithdrawal) {
    setPerson(item.collaboratorId);
    setDisplayCurrency(item.currency);
    setFilter('to_process');
    setOpeningAmount(''); setConfirmed(false); setMessage('');
    setFocusId(item.id);
    setTab('person');
  }

  async function openBalance(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setMessage('');
    const body = { collaboratorId: person, currency: openingCurrency, throughMonth: openingMonth, amount: openingAmount, confirmed };
    if (!validateOpeningBalance(body, today.slice(0, 7))) {
      setError('Vérifiez le solde, le mois et la confirmation.');
      return;
    }
    if (
      !window.confirm(
        'Confirmer ce solde initial définitif ? Les rémunérations jusqu’au mois indiqué sont incluses dans ce montant et ne seront pas ajoutées à nouveau.'
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const response = await fetchRedaction('/api/redaction/rh/soldes-initiaux', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Initialisation impossible.');
      setOpeningAmount('');
      setConfirmed(false);
      setMessage('Solde initial établi.');
      setReload((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Initialisation impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function decide(item: Withdrawal, action: 'approve' | 'reject' | 'pay') {
    const raw = {
      action,
      note: notes[item.id] ?? '',
      paymentDate: dates[item.id] ?? '',
      paymentReference: refs[item.id] ?? '',
    };
    if (
      action === 'pay' &&
      (item.method === 'mobile_money' || item.method === 'virement') &&
      !raw.paymentReference.trim()
    ) {
      setError('La référence est obligatoire pour ce moyen de paiement.');
      return;
    }
    if (!validateWithdrawalDecision(raw, today)) {
      setError('Vérifiez les champs : motif obligatoire pour le refus, date valide pour le paiement.');
      return;
    }
    if (
      !window.confirm(
        action === 'pay'
          ? 'Confirmer que le paiement a déjà été effectué hors du système ? Cette action est définitive.'
          : action === 'approve'
            ? 'Approuver cette demande ?'
            : 'Refuser cette demande et libérer le montant réservé ?'
      )
    ) {
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/retraits', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...raw, id: item.id, version: item.version }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Opération impossible.');
      setMessage('Décision enregistrée.');
      setReload((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Opération impossible.');
    } finally {
      setBusy(false);
    }
  }

  const gatewayLabel = saspay?.provider === 'cryptomus' ? 'Cryptomus' : saspay?.provider === 'kotanipay' ? 'Kotani Pay' : saspay?.provider === 'pawapay' ? 'pawaPay' : saspay?.provider === 'maishapay' ? 'MaishaPay' : 'SasPay';
  async function payViaSasPay(item: AdminWithdrawal, overrideMethodId?: string | null) {
    const partialAmount = (partialAmounts[item.id] ?? '').trim();
    const label = partialAmount
      ? `Verser un montant partiel de ${partialAmount} ${item.currency} via ${gatewayLabel} (${saspay?.mode ?? 'sandbox'}) ? Le reste demeurera dans le solde du collaborateur.`
      : `Payer ${formatMinorUnits(BigInt(item.amountMinor), item.currency)} automatiquement via ${gatewayLabel} (${saspay?.mode ?? 'sandbox'}) ?`;
    if (!window.confirm(label)) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/retraits', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'pay_gateway',
          id: item.id,
          version: item.version,
          note: notes[item.id] ?? '',
          ...(partialAmount ? { partialAmount } : {}),
          ...(overrideMethodId ? { payoutMethodId: overrideMethodId } : {}),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Paiement ${gatewayLabel} impossible.`);
      setMessage(data.result?.message || `Paiement ${gatewayLabel} lancé.`);
      setReload((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : `Paiement ${gatewayLabel} impossible.`);
    } finally {
      setBusy(false);
    }
  }

  async function syncSasPay(item: AdminWithdrawal) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetchRedaction('/api/redaction/rh/retraits', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync_gateway', id: item.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Vérification impossible.');
      setMessage(data.result?.message || 'Statut actualisé.');
      setReload((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Vérification impossible.');
    } finally {
      setBusy(false);
    }
  }

  const selected = people.find((entry) => entry.id === person);
  const balance = balances.find((entry) => entry.currency === displayCurrency) ?? null;
  const available =
    !balance || balance.available === null ? null : formatMinorUnits(BigInt(balance.available), displayCurrency);
  const pendingCount = items.filter((item) => item.status === 'pending').length;
  const approvedCount = items.filter((item) => item.status === 'approved' || item.status === 'processing').length;
  const paidCount = items.filter((item) => item.status === 'paid').length;
  const visibleItems = items
    .filter((item) =>
      filter === 'all'
        ? true
        : filter === 'paid'
          ? item.status === 'paid'
          : item.status === 'pending' || item.status === 'approved' || item.status === 'processing'
    )
    .sort((a, b) => (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9));

  if (!enabled) {
    return (
      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="font-display text-lg font-bold">Demandes de retrait</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Retraits désactivés. Activez <code className="rounded bg-muted px-1">REDACTION_RH_WITHDRAWALS_ENABLED</code> pour
          les utiliser.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      <RhSegmentedTabs label="Affichage des retraits" className="lg:hidden" value={tab} onChange={setTab}
        tabs={[{ value: 'queue', label: 'À traiter', count: queueLoading || queueFailed ? null : queue.length }, { value: 'person', label: 'Par collaborateur' }]} />
      <section className={`${tab === 'queue' ? 'lg:hidden' : 'hidden'} space-y-3`} aria-label="Retraits à traiter dans l’équipe">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">En attente d’abord, puis approuvés non payés.</p>
          <button type="button" onClick={() => setShowAmounts((value) => !value)} aria-pressed={!showAmounts} aria-label={showAmounts ? 'Masquer les montants' : 'Afficher les montants'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border px-2.5 py-1.5 text-xs font-semibold text-muted-foreground">
            {showAmounts ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}{showAmounts ? 'Masquer' : 'Afficher'}
          </button>
        </div>
        <RhQueueState loading={queueLoading} failed={queueFailed} empty={queue.length === 0} emptyText="Aucun retrait à traiter dans l’équipe." onRetry={() => setReload((n) => n + 1)}>
          <ul className="space-y-2">
            {queue.map((item) => <RhQueueCard key={item.id} person={item}
              title={showAmounts ? formatMinorUnits(BigInt(item.amountMinor), item.currency) : `•••••• ${item.currency}`}
              detail={`${methods[item.method]}${item.payoutLabel ? ` · ${repairLegacyMojibake(item.payoutLabel)}` : ''} · demandé le ${new Date(item.createdAt).toLocaleDateString('fr-FR', { timeZone: 'Africa/Kinshasa' })}`}
              status={{ label: labels[item.status], tone: item.status === 'pending' ? 'amber' : 'green' }} onOpen={() => openFromQueue(item)} />)}
          </ul>
          {queue.length >= QUEUE_LIMIT && <p className="mt-2 text-xs text-muted-foreground">Les {QUEUE_LIMIT} retraits les plus anciens sont affichés.</p>}
        </RhQueueState>
      </section>
      <div className={tab === 'person' ? 'space-y-4' : 'space-y-4 max-lg:hidden'}>
      <section className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold">Demandes de retrait</h2>
            
          </div>
          <label className="w-full text-sm font-medium sm:w-80">
            Collaborateur
            <select
              disabled={busy}
              value={person}
              onChange={(event) => {
                setPerson(event.target.value);
                setOpeningAmount('');
                setConfirmed(false);
                setMessage('');
              }}
              className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2"
            >
              <option value="">Sélectionner…</option>
              {people.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.firstName} {entry.lastName} — {entry.team}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error && (
          <p role="alert" className="mt-3 rounded-lg bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </p>
        )}
        {message && <p role="status" className="mt-3 text-sm text-primary">{message}</p>}
      </section>

      {person && (
        <>
          <BalanceHero
            balances={balances}
            currency={displayCurrency}
            onCurrencyChange={setDisplayCurrency}
            withdrawalsEnabled
            loading={loading}
            personLabel={selected ? `${selected.firstName} ${selected.lastName}` : null}
            footer={
              <>
                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-300/20 px-2.5 py-1 text-amber-100">
                    <Clock3 className="h-3 w-3" /> {pendingCount} en attente
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-300/20 px-2.5 py-1 text-sky-100">
                    <ArrowDownUp className="h-3 w-3" /> {approvedCount} approuvée(s)
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-300/20 px-2.5 py-1 text-emerald-100">
                    <CheckCircle2 className="h-3 w-3" /> {paidCount} payée(s)
                  </span>
                </div>
                <ReleveButton collaboratorId={person} personLabel={selected ? `${selected.firstName} ${selected.lastName}` : null} />
              </>
            }
          />

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['to_process', 'À traiter'],
                ['paid', 'Payées'],
                ['all', 'Toutes'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setFilter(value)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  filter === value
                    ? 'bg-primary text-primary-foreground'
                    : 'border border-border bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                {label}
                {value === 'to_process' ? ` (${pendingCount + approvedCount})` : value === 'paid' ? ` (${paidCount})` : ` (${items.length})`}
              </button>
            ))}
          </div>

          {allowOpening && (
            <form
              onSubmit={openBalance}
              className="space-y-3 rounded-xl border border-amber-500/20 bg-amber-500/[0.06] p-4"
            >
              <div>
                <h3 className="text-sm font-bold">Établir un solde initial</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Montant encore dû jusqu’au mois choisi (définitif ; ajustement requis si correction).
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm">
                  Devise
                  <select
                    value={openingCurrency}
                    disabled={busy}
                    onChange={(event) => setOpeningCurrency(event.target.value as RhCurrency)}
                    className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2"
                  >
                    <option>CDF</option>
                    <option>USD</option>
                  </select>
                </label>
                <label className="text-sm">
                  Jusqu’au mois inclus
                  <input
                    type="month"
                    min="1900-01"
                    max={today.slice(0, 7)}
                    value={openingMonth}
                    disabled={busy}
                    onChange={(event) => setOpeningMonth(event.target.value)}
                    className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2"
                  />
                </label>
                <label className="text-sm">
                  Montant encore dû
                  <input
                    value={openingAmount}
                    disabled={busy}
                    required
                    inputMode="decimal"
                    maxLength={18}
                    onChange={(event) => setOpeningAmount(event.target.value)}
                    className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2"
                  />
                </label>
              </div>
              <label className="flex items-start gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={busy}
                  onChange={(event) => setConfirmed(event.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Je confirme avoir rapproché les paiements historiques et compris que ce solde ne peut pas être modifié ici.
                </span>
              </label>
              <button
                type="submit"
                disabled={busy || !confirmed}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
              >
                Établir le solde initial
              </button>
            </form>
          )}

          <section className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold">Demandes</h3>
            </div>
            {!readOnly && payoutMethods.length > 0 && (
              <div className="mt-2.5 rounded-xl border border-border/70 bg-muted/20 p-3 text-xs">
                <p className="font-semibold text-foreground">Moyens de paiement enregistrés sur le profil</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {payoutMethods.map((pm) => (
                    <span
                      key={pm.id}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] ${
                        pm.active
                          ? 'border-primary/25 bg-primary/[0.06] text-foreground'
                          : 'border-border bg-muted/40 text-muted-foreground line-through'
                      }`}
                    >
                      <span className="font-sans font-semibold">{providerLabel(pm.kind, pm.provider)}</span>
                      <span>· {repairLegacyMojibake(pm.accountName)} ·</span>
                      <span className="font-bold">{pm.accountNumber}</span>
                      <span>({pm.currency}{pm.isDefault ? ' · Défaut' : ''}{!pm.active ? ' · Inactif' : ''})</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
            <div className="mt-3 space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
              {loading ? (
                <p className="text-sm text-muted-foreground">Chargement…</p>
              ) : failed ? null : visibleItems.length === 0 ? (
                <p className="rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground lg:col-span-2">
                  Aucune demande dans cette vue.
                </p>
              ) : (
                visibleItems.map((item) => (
                  <article key={item.id} id={withdrawalAnchor(item.id)} className="scroll-mt-24 space-y-2 rounded-xl border border-border p-3 text-sm transition-shadow">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold">
                          Retrait {withdrawalRef(item)} ·{' '}
                          {formatMinorUnits(BigInt(item.amountMinor), item.currency)}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {methods[item.method]}
                          {item.payoutLabel ? ` · ${repairLegacyMojibake(item.payoutLabel)}` : ''}
                          {item.disbursedCurrency === 'CDF' && item.disbursedAmountMinor && item.currency !== 'CDF'
                            ? ` · versé : ${formatMinorUnits(BigInt(item.disbursedAmountMinor), 'CDF')}`
                            : ''}
                          {item.requestedAmountMinor && item.requestedAmountMinor !== item.amountMinor
                            ? ` · partiel sur ${formatMinorUnits(BigInt(item.requestedAmountMinor), item.currency)}`
                            : ''}
                          {item.paymentDate ? ` · payé le ${item.paymentDate}` : ''}
                          {item.paymentReference ? ` · référence : ${item.paymentReference}` : ''}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                          statusTones[item.status] ?? 'bg-muted'
                        }`}
                      >
                        {labels[item.status]}
                      </span>
                    </div>
                    {!readOnly && (item.method === 'mobile_money' || item.method === 'virement' || item.method === 'crypto') && (() => {
                      if (item.payoutDestination) {
                        return (
                          <div className="rounded-lg border border-primary/20 bg-primary/[0.05] p-2.5 text-xs">
                            <p className="font-bold">Destination · {methods[item.method]}</p>
                            <p className="mt-0.5">{providerLabel(item.payoutDestination.kind, item.payoutDestination.provider)} · {repairLegacyMojibake(item.payoutDestination.accountName)}</p>
                            <p className="mt-0.5 break-all font-mono text-sm font-bold tabular-nums">{item.payoutDestination.accountNumber} · {item.payoutDestination.currency}</p>
                          </div>
                        );
                      }
                      const expectedKind = payoutKindForWithdrawal(item.method);
                      const profileMatches = expectedKind
                        ? payoutMethods
                            .filter((pm) => pm.kind === expectedKind)
                            .sort((a, b) => Number(b.active) - Number(a.active) || Number(b.currency === item.currency) - Number(a.currency === item.currency) || Number(b.isDefault) - Number(a.isDefault))
                        : [];
                      if (profileMatches.length > 0) {
                        const activeMatches = profileMatches.filter((pm) => pm.active);
                        const chosen = activeMatches.find((pm) => pm.id === selectedMethods[item.id]) ?? activeMatches[0] ?? profileMatches[0];
                        return (
                          <div className="rounded-xl border border-amber-400/50 bg-amber-50 p-3 text-xs text-amber-950 dark:bg-amber-500/10 dark:text-amber-100">
                            <p className="font-bold">Moyen enregistré sur le profil (non rattaché lors de la demande)</p>
                            <p className="mt-1">{providerLabel(chosen.kind, chosen.provider)} · {repairLegacyMojibake(chosen.accountName)}{!chosen.active ? ' (Inactif)' : ''}</p>
                            <p className="mt-1 break-all font-mono text-sm font-bold tabular-nums">{chosen.accountNumber} · {chosen.currency}</p>
                            {activeMatches.length > 1 && (
                              <select
                                value={chosen.id}
                                onChange={(event) => setSelectedMethods({ ...selectedMethods, [item.id]: event.target.value })}
                                className="mt-2 block w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                              >
                                {activeMatches.map((pm) => (
                                  <option key={pm.id} value={pm.id}>
                                    {providerLabel(pm.kind, pm.provider)} · {pm.accountNumber} ({pm.currency})
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        );
                      }
                      return <p role="alert" className="rounded-lg border border-amber-400/50 bg-amber-50 p-2 text-xs text-amber-900">Destination non renseignée ou indisponible pour cette demande. Confirmez les coordonnées avec le collaborateur avant de payer.</p>;
                    })()}
                    {item.decisionNote && <p className="text-[11px] text-muted-foreground">Motif : {item.decisionNote}</p>}
                    {item.providerError && item.status !== 'paid' && (
                      <p role="alert" className="rounded-lg border border-amber-400/50 bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
                        {item.payoutProvider === 'cryptomus' ? 'Cryptomus' : item.payoutProvider === 'kotanipay' ? 'Kotani Pay' : item.payoutProvider === 'pawapay' ? 'pawaPay' : item.payoutProvider === 'maishapay' ? 'MaishaPay' : 'SasPay'} : {item.providerError}
                      </p>
                    )}
                    {!readOnly && item.status === 'processing' && (
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <span className="text-muted-foreground">
                          Paiement {item.payoutProvider === 'cryptomus' ? 'Cryptomus' : item.payoutProvider === 'kotanipay' ? 'Kotani Pay' : item.payoutProvider === 'pawapay' ? 'pawaPay' : item.payoutProvider === 'maishapay' ? 'MaishaPay' : 'SasPay'} en attente de confirmation {item.providerPayoutId ? `(${item.providerPayoutId})` : ''}
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void syncSasPay(item)}
                          className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 font-semibold text-primary hover:bg-primary/15 disabled:opacity-50"
                        >
                          Vérifier statut {item.payoutProvider === 'cryptomus' ? 'Cryptomus' : item.payoutProvider === 'kotanipay' ? 'Kotani Pay' : item.payoutProvider === 'pawapay' ? 'pawaPay' : item.payoutProvider === 'maishapay' ? 'MaishaPay' : 'SasPay'}
                        </button>
                      </div>
                    )}
                    {item.status === 'paid' && selected && <button type="button" onClick={() => setReceiptWithdrawal(item)} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/[0.05]"><ReceiptText className="h-3.5 w-3.5" />Voir / imprimer le reçu PDF</button>}
                    {!readOnly && (item.status === 'pending' || item.status === 'approved') && (
                      <>
                        {saspay?.enabled && ((item.method === 'mobile_money' && saspay.provider !== 'cryptomus') || (item.method === 'crypto' && saspay.provider === 'cryptomus')) && (item.currency === 'CDF' || saspay.allowUsdToCdf || saspay.supportsUsdNative) && (() => {
                          const targetKind = item.method === 'crypto' ? 'crypto' : 'mobile_money';
                          const activeFallback = item.payoutDestination
                            ? null
                            : payoutMethods
                                .filter((pm) => pm.active && pm.kind === targetKind)
                                .sort((a, b) => Number(b.currency === item.currency) - Number(a.currency === item.currency) || Number(b.isDefault) - Number(a.isDefault))
                                .find((pm) => pm.id === (selectedMethods[item.id] ?? '')) ??
                              payoutMethods.find((pm) => pm.active && pm.kind === targetKind) ??
                              null;
                          if (!item.payoutDestination && !activeFallback) return null;
                          return (
                          <div className="space-y-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] p-3 text-xs">
                            <div className="flex flex-wrap items-end justify-between gap-2">
                              <label className="min-w-44 flex-1">
                                Montant partiel {gatewayLabel} (optionnel, en {item.currency})
                                <input
                                  inputMode="decimal"
                                  maxLength={18}
                                  placeholder={`Total : ${formatMinorUnits(BigInt(item.amountMinor), item.currency)}`}
                                  value={partialAmounts[item.id] ?? ''}
                                  onChange={(event) => setPartialAmounts({ ...partialAmounts, [item.id]: event.target.value })}
                                  className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-1.5 text-sm"
                                />
                              </label>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void payViaSasPay(item, activeFallback?.id)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                Payer via {gatewayLabel} ({saspay.mode === 'live' ? 'Live' : 'Sandbox'})
                              </button>
                            </div>
                            {item.currency === 'USD' && saspay.allowUsdToCdf && (
                              <p className="text-[11px] text-muted-foreground">
                                Conversion automatique USD → CDF au taux configuré (1 USD = {saspay.usdToCdfRate} CDF).
                              </p>
                            )}
                            {item.currency === 'USD' && !saspay.allowUsdToCdf && saspay.supportsUsdNative && (
                              <p className="text-[11px] text-muted-foreground">
                                Envoi direct en USD natif sur Mobile Money via {gatewayLabel}.
                              </p>
                            )}
                          </div>
                          );
                        })()}
                        <label className="block text-xs">
                          Motif (obligatoire pour un refus)
                          <input
                            maxLength={500}
                            value={notes[item.id] ?? ''}
                            onChange={(event) => setNotes({ ...notes, [item.id]: event.target.value })}
                            className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2"
                          />
                        </label>
                        {item.status === 'approved' && (
                          <div className="grid gap-2 sm:grid-cols-2">
                            <label className="text-xs">
                              Date du paiement effectué
                              <input
                                type="date"
                                max={today}
                                value={dates[item.id] ?? ''}
                                onChange={(event) => setDates({ ...dates, [item.id]: event.target.value })}
                                className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2"
                              />
                            </label>
                            <label className="text-xs">
                              Référence (obligatoire pour Mobile Money et virement)
                              <input
                                maxLength={150}
                                value={refs[item.id] ?? ''}
                                onChange={(event) => setRefs({ ...refs, [item.id]: event.target.value })}
                                className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2"
                              />
                            </label>
                          </div>
                        )}
                        <div className="flex flex-wrap gap-4 text-xs">
                          {item.status === 'pending' && (
                            <button
                              disabled={busy}
                              type="button"
                              onClick={() => void decide(item, 'approve')}
                              className="font-semibold text-primary underline"
                            >
                              Approuver
                            </button>
                          )}
                          {item.status === 'approved' && (
                            <button
                              disabled={busy}
                              type="button"
                              onClick={() => void decide(item, 'pay')}
                              className="font-semibold text-primary underline"
                            >
                              Enregistrer le paiement
                            </button>
                          )}
                          <button
                            disabled={busy}
                            type="button"
                            onClick={() => void decide(item, 'reject')}
                            className="text-red-700 underline dark:text-red-300"
                          >
                            Refuser
                          </button>
                        </div>
                      </>
                    )}
                  </article>
                ))
              )}
              {items.length === 500 && (
                <p className="text-xs text-muted-foreground">Les 500 demandes les plus récentes sont affichées.</p>
              )}
            </div>
          </section>
        </>
      )}
      </div>
      {receiptWithdrawal && selected && <div className="payment-receipt-modal fixed inset-0 z-[90] flex items-end bg-black/55 sm:items-center sm:justify-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setReceiptWithdrawal(null); }}>
        <section role="dialog" aria-modal="true" aria-label="Reçu du paiement" className="payment-receipt-modal-panel relative max-h-[94dvh] w-full max-w-3xl overflow-y-auto rounded-t-3xl bg-background p-3 shadow-2xl sm:rounded-2xl sm:p-5">
          <button type="button" onClick={() => setReceiptWithdrawal(null)} aria-label="Fermer le reçu" className="print:hidden absolute right-3 top-3 z-[95] rounded-full border border-border bg-card p-2 text-muted-foreground"><X className="h-4 w-4" /></button>
          <PaymentReceipt person={selected} withdrawal={receiptWithdrawal} />
        </section>
      </div>}
    </div>
  );
}
