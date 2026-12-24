'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Save } from 'lucide-react';
import type { AccountPurpose, ComptaAccount } from '@/lib/redaction/compta/types';

const PURPOSES: Array<{ value: AccountPurpose; label: string }> = [
  { value: 'payroll_expense', label: 'Charge de paie (débit)' },
  { value: 'payroll_payable', label: 'Rémunérations dues (crédit)' },
  { value: 'withdrawal_cash', label: 'Règlement espèces (crédit)' },
  { value: 'withdrawal_bank', label: 'Règlement banque (crédit)' },
  { value: 'withdrawal_mobile_money', label: 'Règlement Mobile Money (crédit)' },
  { value: 'withdrawal_other', label: 'Règlement autre (crédit)' },
  { value: 'adjustment_charge', label: 'Ajustement de solde' },
  { value: 'opening_balance', label: 'Reprise de solde initial (débit)' },
];

export function ComptaAccountMappings({
  mappings,
  accounts,
}: {
  mappings: Array<{ purpose: AccountPurpose; accountId: string }>;
  accounts: ComptaAccount[];
}) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(mappings.map((mapping) => [mapping.purpose, mapping.accountId])),
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = async (purpose: AccountPurpose) => {
    setBusy(purpose);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch('/api/redaction/compta/settings/account-mappings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ purpose, accountId: values[purpose] }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Enregistrement refusé.');
      setMessage('Correspondance enregistrée.');
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Enregistrement refusé.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-2">
      {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p> : null}
      {message ? <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{message}</p> : null}
      <div className="overflow-hidden rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40">
            <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
              <th className="px-3 py-2.5 font-semibold">Usage comptable</th>
              <th className="px-3 py-2.5 font-semibold">Compte</th>
              <th className="px-3 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {PURPOSES.map((purpose) => (
              <tr key={purpose.value} className="border-t border-border/70">
                <td className="px-3 py-2 text-xs font-semibold">{purpose.label}</td>
                <td className="px-3 py-2">
                  <select value={values[purpose.value] ?? ''} onChange={(event) => setValues({ ...values, [purpose.value]: event.target.value })} className="w-full max-w-md rounded-lg border border-border bg-background px-2 py-1.5 text-xs">
                    <option value="">— non configuré —</option>
                    {accounts.filter((account) => account.isActive).map((account) => (
                      <option key={account.id} value={account.id}>{account.code} — {account.label}</option>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-2 text-right">
                  <button type="button" onClick={() => save(purpose.value)} disabled={busy !== null || !values[purpose.value]} className="rounded-lg border border-border p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40" aria-label={`Enregistrer ${purpose.label}`}>
                    {busy === purpose.value ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
