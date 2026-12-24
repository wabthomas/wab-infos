'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Plus, Save, Trash2 } from 'lucide-react';
import type { ComptaAccount, ComptaCurrency, ComptaJournal } from '@/lib/redaction/compta/types';
import { amountToInput, classLabel, formatMinorUnits, parseAmountInput } from '@/lib/redaction/compta/display';

type LineState = {
  key: string;
  accountId: string;
  label: string;
  debit: string;
  credit: string;
};

const newLine = (): LineState => ({
  key: crypto.randomUUID(),
  accountId: '',
  label: '',
  debit: '',
  credit: '',
});

export interface ComptaEntryFormInitial {
  entryDate: string;
  journalId: string;
  currency: ComptaCurrency;
  description: string;
  reference: string | null;
  lines: Array<{ accountId: string; label: string | null; debitMinor: string; creditMinor: string }>;
}

export function ComptaEntryForm({
  accounts,
  journals,
  currencies,
  defaultCurrency,
  defaultDate,
  entryId,
  initial,
}: {
  accounts: ComptaAccount[];
  journals: ComptaJournal[];
  currencies: ComptaCurrency[];
  defaultCurrency: ComptaCurrency;
  defaultDate: string;
  entryId?: string;
  initial?: ComptaEntryFormInitial;
}) {
  const router = useRouter();
  const [entryDate, setEntryDate] = useState(initial?.entryDate ?? defaultDate);
  const [journalId, setJournalId] = useState(initial?.journalId ?? journals.find((journal) => journal.isActive)?.id ?? '');
  const [currency, setCurrency] = useState<ComptaCurrency>(initial?.currency ?? defaultCurrency);
  const [description, setDescription] = useState(initial?.description ?? '');
  const [reference, setReference] = useState(initial?.reference ?? '');
  const [lines, setLines] = useState<LineState[]>(
    initial && initial.lines.length > 0
      ? initial.lines.map((line) => ({
          key: crypto.randomUUID(),
          accountId: line.accountId,
          label: line.label ?? '',
          debit: BigInt(line.debitMinor) > BigInt(0) ? amountToInput(line.debitMinor) : '',
          credit: BigInt(line.creditMinor) > BigInt(0) ? amountToInput(line.creditMinor) : '',
        }))
      : [newLine(), newLine()],
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const accountsByClass = useMemo(() => {
    const groups = new Map<number, ComptaAccount[]>();
    for (const account of accounts) {
      if (!account.isActive) continue;
      const list = groups.get(account.class) ?? [];
      list.push(account);
      groups.set(account.class, list);
    }
    return [...groups.entries()].sort((a, b) => a[0] - b[0]);
  }, [accounts]);

  const totals = useMemo(() => {
    let debit = BigInt(0);
    let credit = BigInt(0);
    for (const line of lines) {
      const debitValue = parseAmountInput(line.debit);
      const creditValue = parseAmountInput(line.credit);
      if (debitValue) debit += debitValue;
      if (creditValue) credit += creditValue;
    }
    return { debit, credit, balanced: debit > BigInt(0) && debit === credit };
  }, [lines]);

  const updateLine = (key: string, patch: Partial<LineState>) => {
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...patch } : line));
  };

  const removeLine = (key: string) => {
    setLines((current) => current.length <= 2 ? current : current.filter((line) => line.key !== key));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!journalId) return setError('Choisissez un journal.');
    if (!description.trim()) return setError('Le libellé de l’écriture est obligatoire.');
    if (lines.length < 2) return setError('Une écriture doit comporter au moins deux lignes.');
    if (!totals.balanced) return setError('Le total débit doit être égal au total crédit et supérieur à zéro.');
    if (lines.some((line) => !line.accountId)) return setError('Chaque ligne doit avoir un compte.');
    if (lines.some((line) => !parseAmountInput(line.debit) && !parseAmountInput(line.credit))) return setError('Chaque ligne doit porter un montant.');
    if (lines.some((line) => parseAmountInput(line.debit) && parseAmountInput(line.credit))) return setError('Une ligne ne peut pas porter à la fois un débit et un crédit.');

    setSubmitting(true);
    try {
      const response = await fetch(entryId ? `/api/redaction/compta/entries/${entryId}` : '/api/redaction/compta/entries', {
        method: entryId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entryDate,
          journalId,
          currency,
          description,
          reference: reference.trim() || null,
          lines: lines.map((line) => ({
            accountId: line.accountId,
            label: line.label.trim() || null,
            debitMinor: (parseAmountInput(line.debit) ?? BigInt(0)).toString(),
            creditMinor: (parseAmountInput(line.credit) ?? BigInt(0)).toString(),
          })),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Enregistrement impossible.');
      router.push(`/compta/ecritures/${data.id ?? entryId}`);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Enregistrement impossible.');
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      {error ? (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <label className="block text-xs font-semibold text-muted-foreground">
          Date de l’écriture
          <input type="date" value={entryDate} onChange={(event) => setEntryDate(event.target.value)} required className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" />
        </label>
        <label className="block text-xs font-semibold text-muted-foreground">
          Journal
          <select value={journalId} onChange={(event) => setJournalId(event.target.value)} required className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground">
            <option value="">Choisir un journal</option>
            {journals.filter((journal) => journal.isActive).map((journal) => (
              <option key={journal.id} value={journal.id}>{journal.code} — {journal.label}</option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-semibold text-muted-foreground">
          Devise de l’écriture
          <select value={currency} onChange={(event) => setCurrency(event.target.value as ComptaCurrency)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground">
            {currencies.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label className="block text-xs font-semibold text-muted-foreground">
          Référence (facultatif)
          <input value={reference} onChange={(event) => setReference(event.target.value)} maxLength={80} placeholder="Pièce, bordereau…" className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" />
        </label>
        <label className="block text-xs font-semibold text-muted-foreground md:col-span-2 lg:col-span-4">
          Libellé de l’écriture
          <input value={description} onChange={(event) => setDescription(event.target.value)} required maxLength={500} placeholder="Ex. Remboursement frais de mission — mars 2026" className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" />
        </label>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-muted/40">
            <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
              <th className="px-3 py-2 font-semibold">Compte</th>
              <th className="px-3 py-2 font-semibold">Libellé de ligne</th>
              <th className="px-3 py-2 text-right font-semibold">Débit</th>
              <th className="px-3 py-2 text-right font-semibold">Crédit</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => (
              <tr key={line.key} className="border-t border-border/70">
                <td className="px-3 py-2 align-top">
                  <select value={line.accountId} onChange={(event) => updateLine(line.key, { accountId: event.target.value })} required className="w-full min-w-[260px] rounded-lg border border-border bg-background px-2 py-1.5 text-xs text-foreground">
                    <option value="">Choisir un compte</option>
                    {accountsByClass.map(([classValue, list]) => (
                      <optgroup key={classValue} label={`${classValue} — ${classLabel(classValue)}`}>
                        {list.map((account) => (
                          <option key={account.id} value={account.id}>{account.code} — {account.label}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-2 align-top">
                  <input value={line.label} onChange={(event) => updateLine(line.key, { label: event.target.value })} maxLength={300} placeholder="Facultatif" className="w-full min-w-[180px] rounded-lg border border-border bg-background px-2 py-1.5 text-xs text-foreground" />
                </td>
                <td className="px-3 py-2 align-top">
                  <input inputMode="decimal" value={line.debit} onChange={(event) => updateLine(line.key, { debit: event.target.value, credit: event.target.value ? '' : line.credit })} placeholder="0,00" className="w-28 rounded-lg border border-border bg-background px-2 py-1.5 text-right text-xs tabular-nums text-foreground" />
                </td>
                <td className="px-3 py-2 align-top">
                  <input inputMode="decimal" value={line.credit} onChange={(event) => updateLine(line.key, { credit: event.target.value, debit: event.target.value ? '' : line.debit })} placeholder="0,00" className="w-28 rounded-lg border border-border bg-background px-2 py-1.5 text-right text-xs tabular-nums text-foreground" />
                </td>
                <td className="px-3 py-2 align-top text-right">
                  <button type="button" onClick={() => removeLine(line.key)} disabled={lines.length <= 2} className="rounded-lg border border-border p-1.5 text-muted-foreground transition-colors hover:bg-muted disabled:opacity-30" aria-label={`Supprimer la ligne ${index + 1}`}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-muted/40">
            <tr className="text-xs">
              <td colSpan={2} className="px-3 py-2 text-right font-semibold text-muted-foreground">Totaux</td>
              <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatMinorUnits(totals.debit, currency)}</td>
              <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatMinorUnits(totals.credit, currency)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={() => setLines((current) => [...current, newLine()])} disabled={lines.length >= 200} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted disabled:opacity-40">
          <Plus className="h-3.5 w-3.5" />
          Ajouter une ligne
        </button>
        <div className="flex items-center gap-3">
          <span className={`text-xs font-semibold ${totals.balanced ? 'text-emerald-600' : 'text-amber-600'}`}>
            {totals.balanced ? 'Écriture équilibrée' : 'Écriture non équilibrée'}
          </span>
          <button type="submit" disabled={submitting} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50">
            <Save className="h-3.5 w-3.5" />
            {submitting ? 'Enregistrement…' : entryId ? 'Enregistrer les modifications' : 'Enregistrer le brouillon'}
          </button>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Montants saisis en unités monétaires, stockés en centimes. Une écriture ne mélange jamais le CDF et l’USD.
      </p>
    </form>
  );
}
