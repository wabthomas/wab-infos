'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Plus, Save, Trash2, UserPlus } from 'lucide-react';

type Grant = { id: string; accountId: string; accountEmail: string; role: string; createdAt: string };
type FiscalYear = { id: string; code: string; startDate: string; endDate: string; status: string };

export function ComptaSettingsManager({
  entity,
  grants,
  roles,
  fiscalYears,
}: {
  entity: { id: string; name: string; legalName: string; taxId: string | null; rccm: string | null; fiscalYearStart: string; functionalCurrency: string };
  grants: Grant[];
  roles: Array<{ value: string; label: string }>;
  fiscalYears: FiscalYear[];
}) {
  const router = useRouter();
  const [entityForm, setEntityForm] = useState({
    name: entity.name,
    legalName: entity.legalName,
    taxId: entity.taxId ?? '',
    rccm: entity.rccm ?? '',
    fiscalYearStart: `${new Date().getFullYear()}-${entity.fiscalYearStart.slice(0, 2)}`,
  });
  const [grantForm, setGrantForm] = useState({ accountId: '', accountEmail: '', role: roles[0]?.value ?? 'compta_viewer' });
  const [fyForm, setFyForm] = useState({ code: String(new Date().getUTCFullYear() + 1), startDate: `${new Date().getUTCFullYear() + 1}-01-01`, endDate: `${new Date().getUTCFullYear() + 1}-12-31` });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const post = async (url: string, method: string, body: unknown, key: string) => {
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || 'Opération refusée.');
      setMessage('Modification enregistrée.');
      router.refresh();
      return data;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Opération refusée.');
      return null;
    } finally {
      setBusy(null);
    }
  };

  const saveEntity = async (event: React.FormEvent) => {
    event.preventDefault();
    await post('/api/redaction/compta/settings/entity', 'PUT', entityForm, 'entity');
  };

  const addFiscalYear = async (event: React.FormEvent) => {
    event.preventDefault();
    const result = await post('/api/redaction/compta/settings/fiscal-years', 'POST', fyForm, 'fy');
    if (result) setFyForm({ code: String(Number(fyForm.code) + 1), startDate: `${Number(fyForm.code) + 1}-01-01`, endDate: `${Number(fyForm.code) + 1}-12-31` });
  };

  const addGrant = async (event: React.FormEvent) => {
    event.preventDefault();
    const result = await post('/api/redaction/compta/settings/roles', 'POST', grantForm, 'grant');
    if (result) setGrantForm({ accountId: '', accountEmail: '', role: roles[0]?.value ?? 'compta_viewer' });
  };

  const removeGrant = async (grant: Grant) => {
    if (!window.confirm(`Retirer le rôle ${grant.role} à ${grant.accountEmail} ?`)) return;
    await post('/api/redaction/compta/settings/roles', 'DELETE', { accountId: grant.accountId, role: grant.role }, `delete-${grant.id}`);
  };

  return (
    <div className="space-y-5">
      {error ? <p className="flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800"><AlertTriangle className="h-3.5 w-3.5" />{error}</p> : null}
      {message ? <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{message}</p> : null}

      <form onSubmit={saveEntity} className="rounded-xl border border-border bg-muted/30 p-4">
        <h3 className="text-sm font-semibold text-foreground">Entité comptable</h3>
        <p className="mt-1 text-xs text-muted-foreground">Devise fonctionnelle : <span className="font-semibold">{entity.functionalCurrency}</span> (non modifiable ici).</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-muted-foreground">Nom d’affichage
            <input value={entityForm.name} onChange={(event) => setEntityForm({ ...entityForm, name: event.target.value })} required maxLength={200} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">Raison sociale
            <input value={entityForm.legalName} onChange={(event) => setEntityForm({ ...entityForm, legalName: event.target.value })} required maxLength={200} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">ID.NAT / identifiant fiscal
            <input value={entityForm.taxId} onChange={(event) => setEntityForm({ ...entityForm, taxId: event.target.value })} maxLength={80} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">RCCM
            <input value={entityForm.rccm} onChange={(event) => setEntityForm({ ...entityForm, rccm: event.target.value })} maxLength={120} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">Début d’exercice (mois)
            <input type="month" value={entityForm.fiscalYearStart} onChange={(event) => setEntityForm({ ...entityForm, fiscalYearStart: event.target.value })} required className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
        </div>
        <div className="mt-3 flex justify-end">
          <button type="submit" disabled={busy !== null} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50">
            <Save className="h-3.5 w-3.5" />
            {busy === 'entity' ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>

      <form onSubmit={addFiscalYear} className="rounded-xl border border-border bg-muted/30 p-4">
        <h3 className="text-sm font-semibold text-foreground">Exercices comptables</h3>
        <p className="mt-1 text-xs text-muted-foreground">Crée un exercice et génère automatiquement une période par mois. Les périodes sont ouvertes.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-semibold text-muted-foreground">Code
            <input value={fyForm.code} onChange={(event) => setFyForm({ ...fyForm, code: event.target.value })} required maxLength={20} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">Date de début
            <input type="date" value={fyForm.startDate} onChange={(event) => setFyForm({ ...fyForm, startDate: event.target.value })} required className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">Date de fin
            <input type="date" value={fyForm.endDate} onChange={(event) => setFyForm({ ...fyForm, endDate: event.target.value })} required className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted-foreground">{fiscalYears.length} exercice(s) configuré(s)</span>
          <button type="submit" disabled={busy !== null} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50">
            <Plus className="h-3.5 w-3.5" />
            {busy === 'fy' ? 'Création…' : 'Créer l’exercice'}
          </button>
        </div>
        <div className="mt-3 space-y-1">
          {fiscalYears.map((year) => (
            <div key={year.id} className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-xs">
              <span className="font-semibold">{year.code}</span>
              <span className="text-muted-foreground">{year.startDate} → {year.endDate}</span>
              <span className="text-muted-foreground">{year.status === 'open' ? 'Ouvert' : 'Clôturé'}</span>
            </div>
          ))}
        </div>
      </form>

      <form onSubmit={addGrant} className="rounded-xl border border-border bg-muted/30 p-4">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><UserPlus className="h-4 w-4" />Accorder un rôle comptable</h3>
        <p className="mt-1 text-xs text-muted-foreground">Utilisez l’identifiant du compte Redaction et son courriel. Le rôle n’ouvre pas automatiquement l’accès RH.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-semibold text-muted-foreground">Identifiant du compte
            <input value={grantForm.accountId} onChange={(event) => setGrantForm({ ...grantForm, accountId: event.target.value })} required placeholder="UUID Strapi" className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">Courriel
            <input type="email" value={grantForm.accountEmail} onChange={(event) => setGrantForm({ ...grantForm, accountEmail: event.target.value })} required className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-muted-foreground">Rôle
            <select value={grantForm.role} onChange={(event) => setGrantForm({ ...grantForm, role: event.target.value })} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
              {roles.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-3 flex justify-end">
          <button type="submit" disabled={busy !== null} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50">
            <Plus className="h-3.5 w-3.5" />
            {busy === 'grant' ? 'Ajout…' : 'Accorder'}
          </button>
        </div>
      </form>

      <div className="overflow-hidden rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40">
            <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
              <th className="px-3 py-2.5 font-semibold">Utilisateur</th>
              <th className="px-3 py-2.5 font-semibold">Rôle</th>
              <th className="px-3 py-2.5 font-semibold">Depuis</th>
              <th className="px-3 py-2.5 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody>
            {grants.map((grant) => (
              <tr key={grant.id} className="border-t border-border/70">
                <td className="px-3 py-2.5"><span className="block text-sm font-semibold">{grant.accountEmail}</span><span className="block font-mono text-[10px] text-muted-foreground">{grant.accountId}</span></td>
                <td className="px-3 py-2.5 text-xs">{roles.find((role) => role.value === grant.role)?.label ?? grant.role}</td>
                <td className="px-3 py-2.5 text-xs text-muted-foreground">{grant.createdAt.slice(0, 10)}</td>
                <td className="px-3 py-2.5 text-right">
                  <button type="button" onClick={() => removeGrant(grant)} disabled={busy !== null} className="rounded-lg border border-rose-200 p-1.5 text-rose-700 hover:bg-rose-50 disabled:opacity-50" aria-label={`Retirer ${grant.role}`}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
            {grants.length === 0 ? <tr><td colSpan={4} className="px-3 py-6 text-center text-sm text-muted-foreground">Aucun rôle comptable accordé hors super-admin.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
