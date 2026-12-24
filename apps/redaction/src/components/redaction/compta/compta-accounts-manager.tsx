'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Pencil, Plus, Save, X } from 'lucide-react';
import type { ComptaAccount, ComptaAccountType, ComptaNormalSide } from '@/lib/redaction/compta/types';
import { classLabel, typeLabel } from '@/lib/redaction/compta/display';

const empty = { code: '', label: '', class: '3', type: 'asset' as ComptaAccountType, normalSide: 'debit' as ComptaNormalSide, isReconcilable: false, isActive: true };

export function ComptaAccountsManager({ accounts, canEdit }: { accounts: ComptaAccount[]; canEdit: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState<ComptaAccount | null>(null);
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const reset = () => { setEditing(null); setForm(empty); setError(null); };

  const startEdit = (account: ComptaAccount) => {
    setEditing(account);
    setError(null);
    setMessage(null);
    setForm({
      code: account.code,
      label: account.label,
      class: String(account.class),
      type: account.type,
      normalSide: account.normalSide,
      isReconcilable: account.isReconcilable,
      isActive: account.isActive,
    });
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(editing ? `/api/redaction/compta/accounts/${editing.id}` : '/api/redaction/compta/accounts', {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: form.code,
          label: form.label,
          class: Number(form.class),
          type: form.type,
          normalSide: form.normalSide,
          isReconcilable: form.isReconcilable,
          isActive: form.isActive,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Enregistrement refusé.');
      setMessage(editing ? 'Compte mis à jour.' : 'Compte créé.');
      reset();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Enregistrement refusé.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {canEdit ? (
        <form onSubmit={submit} className="rounded-xl border border-border bg-muted/30 p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-foreground">{editing ? `Modifier ${editing.code}` : 'Ajouter un compte'}</h3>
            {editing ? (
              <button type="button" onClick={reset} className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground">
                <X className="h-3.5 w-3.5" />
                Annuler
              </button>
            ) : null}
          </div>
          {error ? <p className="mt-3 flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800"><AlertTriangle className="h-3.5 w-3.5" />{error}</p> : null}
          {message ? <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{message}</p> : null}
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs font-semibold text-muted-foreground">Numéro
              <input value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} required maxLength={24} placeholder="Ex. 4711" className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" />
            </label>
            <label className="text-xs font-semibold text-muted-foreground sm:col-span-2">Intitulé
              <input value={form.label} onChange={(event) => setForm({ ...form, label: event.target.value })} required maxLength={200} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" />
            </label>
            <label className="text-xs font-semibold text-muted-foreground">Classe
              <select value={form.class} onChange={(event) => setForm({ ...form, class: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((value) => <option key={value} value={value}>{value} — {classLabel(value)}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-muted-foreground">Type
              <select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as ComptaAccountType })} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground">
                {(['asset', 'liability', 'equity', 'income', 'expense'] as const).map((value) => <option key={value} value={value}>{typeLabel(value)}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-muted-foreground">Sens normal
              <select value={form.normalSide} onChange={(event) => setForm({ ...form, normalSide: event.target.value as ComptaNormalSide })} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground">
                <option value="debit">Débit</option>
                <option value="credit">Crédit</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <input type="checkbox" checked={form.isReconcilable} onChange={(event) => setForm({ ...form, isReconcilable: event.target.checked })} className="h-4 w-4 rounded border-border" />
              Compte rapprochable
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} className="h-4 w-4 rounded border-border" />
              Compte actif
            </label>
          </div>
          <div className="mt-3 flex justify-end">
            <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50">
              {editing ? <Save className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {busy ? 'Enregistrement…' : editing ? 'Enregistrer' : 'Créer le compte'}
            </button>
          </div>
        </form>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-muted/40">
            <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
              <th className="px-3 py-2 font-semibold">Numéro</th>
              <th className="px-3 py-2 font-semibold">Intitulé</th>
              <th className="px-3 py-2 font-semibold">Classe</th>
              <th className="px-3 py-2 font-semibold">Type</th>
              <th className="px-3 py-2 font-semibold">Sens</th>
              <th className="px-3 py-2 font-semibold">Rapprochable</th>
              <th className="px-3 py-2 font-semibold">État</th>
              {canEdit ? <th className="px-3 py-2" /> : null}
            </tr>
          </thead>
          <tbody>
            {accounts.map((account) => (
              <tr key={account.id} className="border-t border-border/70 hover:bg-muted/20">
                <td className="px-3 py-2.5 font-mono text-xs">{account.code}</td>
                <td className="px-3 py-2.5">{account.label}</td>
                <td className="px-3 py-2.5 text-xs text-muted-foreground">{account.class}</td>
                <td className="px-3 py-2.5 text-xs text-muted-foreground">{typeLabel(account.type)}</td>
                <td className="px-3 py-2.5 text-xs text-muted-foreground">{account.normalSide === 'debit' ? 'Débit' : 'Crédit'}</td>
                <td className="px-3 py-2.5 text-xs text-muted-foreground">{account.isReconcilable ? 'Oui' : 'Non'}</td>
                <td className="px-3 py-2.5"><span className={`text-xs font-semibold ${account.isActive ? 'text-emerald-700' : 'text-muted-foreground'}`}>{account.isActive ? 'Actif' : 'Inactif'}</span></td>
                {canEdit ? (
                  <td className="px-3 py-2.5 text-right">
                    <button type="button" onClick={() => startEdit(account)} className="rounded-lg border border-border p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Modifier ${account.code}`}>
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
