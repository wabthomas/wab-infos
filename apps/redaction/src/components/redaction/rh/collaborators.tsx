'use client';
import { useRhNotice } from './use-rh-notice';

import Link from 'next/link';
import { Fragment, useCallback, useEffect, useState, type FormEvent } from 'react';
import { ChevronDown, ChevronUp, Plus, Search, UsersRound } from 'lucide-react';
import { RhTablePagination, RhTableSearch, matchesSearchQuery } from './rh-table-controls';
import { AccountLink } from './account-link';
import { IdentityAdmin } from './identity-admin';
import { fetchRedaction, redactionPublicPath } from '@/lib/redaction/public-path';
import { RH_JOB_TITLE_SUGGESTIONS, validateCollaborator, type Collaborator, type CollaboratorInput } from '@/lib/redaction/rh/collaborator';

const empty: CollaboratorInput = { firstName: '', lastName: '', jobTitle: '', team: '', contractStatus: '', startDate: '' };
const fields = [
  ['firstName', 'Prénom', 100], ['lastName', 'Nom', 100], ['jobTitle', 'Fonction', 150],
  ['team', 'Équipe', 150], ['contractStatus', 'Statut de collaboration', 100],
] as const;
const endpoint = '/api/redaction/rh/collaborateurs';

export function Collaborators({ allowAccountLinks = true, canManage = true }: { allowAccountLinks?: boolean; canManage?: boolean }) {
  const [rows, setRows] = useState<Collaborator[]>([]);
  const [query, setQuery] = useState('');
  const [form, setForm] = useState<CollaboratorInput>(empty);
  const [formOpen, setFormOpen] = useState(false);
  const [linkPerson, setLinkPerson] = useState<string | null>(null);
  const [editing, setEditing] = useState<Collaborator | null>(null);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useRhNotice('error');
  const [message, setMessage] = useRhNotice('success');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchRedaction(endpoint, { cache: 'no-store' });
      if (!res.ok) throw new Error('Impossible de charger les dossiers. Vérifiez la configuration du service RH.');
      const data = await res.json();
      setRows(data.collaborators);
      setError('');
    } catch { setError('Impossible de charger les dossiers. Vérifiez la configuration du service RH.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function send(method: 'POST' | 'PATCH', body: unknown) {
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetchRedaction(endpoint, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Opération impossible.');
      setForm(empty); setEditing(null); setFormOpen(false);
      await load();
      window.dispatchEvent(new Event('rh-collaborators-changed'));
      setMessage('Dossier enregistré.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Opération impossible.'); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = validateCollaborator(form);
    if (!input) { setError('Vérifiez les champs et la date.'); return; }
    void send(editing ? 'PATCH' : 'POST', editing ? { action: 'update', id: editing.id, version: editing.version, collaborator: input } : input);
  }

  const filteredRows = rows.filter((row) =>
    matchesSearchQuery(query, [row.firstName, row.lastName, row.jobTitle, row.team, row.contractStatus, row.startDate]),
  );
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const renderRowActions = (row: Collaborator) => (
    <>
      {canManage && !row.archived && <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
        <button type="button" disabled={busy} className="font-semibold text-primary hover:underline" onClick={() => { setEditing(row); setFormOpen(true); setOpenRow(null); setForm({ firstName: row.firstName, lastName: row.lastName, jobTitle: row.jobTitle, team: row.team, contractStatus: row.contractStatus, startDate: row.startDate }); setError(''); }}>Modifier</button>
        <Link href={`/rh/equipe/${row.id}/fiche`} className="font-semibold text-primary hover:underline">Fiche · imprimer / PDF</Link>
        {allowAccountLinks && <button type="button" disabled={busy} className="font-semibold text-primary hover:underline" onClick={() => setLinkPerson(linkPerson === row.id ? null : row.id)}>Compte</button>}
        <button type="button" disabled={busy} className="font-semibold text-red-700 hover:underline dark:text-red-300" onClick={() => { if (window.confirm(`Archiver le dossier de ${row.firstName} ${row.lastName} ? Le compte de connexion ne sera pas modifié.`)) void send('PATCH', { action: 'archive', id: row.id, version: row.version }); }}>Archiver</button>
      </div>}
      {allowAccountLinks && !row.archived && linkPerson === row.id && <AccountLink person={row} onChanged={() => { setLinkPerson(null); void load(); window.dispatchEvent(new Event('rh-collaborators-changed')); }} />}
      {canManage && !row.archived && <IdentityAdmin personId={row.id} personName={`${row.firstName} ${row.lastName}`} />}
    </>
  );

  return (
    <section className="space-y-3.5 rounded-xl border border-border bg-card p-3.5 shadow-sm sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div>
            <h2 className="font-display text-lg font-bold">Annuaire de l’équipe</h2>
            <p className="text-xs text-muted-foreground">Dossiers professionnels, postes et comptes liés.</p>
          </div>
          {!loading && !error && <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/[0.07] px-2.5 py-0.5 text-xs font-bold text-primary"><UsersRound className="h-3.5 w-3.5" /> {rows.length}{rows.length === 500 ? '+' : ''}</span>}
        </div>
        <div className="hidden items-center gap-2 lg:flex">
          <RhTableSearch
            value={query}
            onChange={(val) => { setQuery(val); setPage(1); }}
            placeholder="Rechercher nom, poste, équipe, statut…"
            ariaLabel="Rechercher un collaborateur"
            className="w-64 sm:w-72"
          />
          {canManage && (
            <button type="button" aria-expanded={formOpen} onClick={() => { setFormOpen((open) => !open); setEditing(null); setForm(empty); setError(''); }} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90">
              <Plus className="h-3.5 w-3.5" /> {formOpen ? 'Fermer' : 'Ajouter'}
            </button>
          )}
        </div>
      </div>

      <label className="sticky top-0 z-10 -mx-1 block max-w-md bg-card px-1 py-1 lg:hidden"><span className="sr-only">Rechercher dans les collaborateurs affichés</span><Search className="pointer-events-none absolute left-4.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Rechercher un nom, une fonction, une équipe…" className="w-full rounded-xl border border-border bg-background py-2.5 pl-10 pr-4 text-sm outline-none focus:border-primary/50 focus:ring-2 focus:ring-primary/10" /></label>
      {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
      {message && <p role="status" className="text-sm text-primary">{message}</p>}

      {canManage && formOpen && <form onSubmit={submit} className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{editing ? 'Modifier un dossier' : 'Ajouter un collaborateur'}</h3>
          <button type="button" onClick={() => { setEditing(null); setForm(empty); setFormOpen(false); }} className="text-xs font-semibold text-muted-foreground hover:text-foreground">Fermer</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {fields.map(([key, label, max]) => <label key={key} className="block text-xs font-medium">{label}
            <input required maxLength={max} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} className="mt-1 block h-9 w-full rounded-lg border border-border bg-background px-2.5 text-sm" />
            {key === 'jobTitle' ? (
              <span className="mt-1.5 flex flex-wrap gap-1">
                {RH_JOB_TITLE_SUGGESTIONS.map((title) => (
                  <button
                    key={title}
                    type="button"
                    onClick={() => setForm((current) => ({ ...current, jobTitle: title }))}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      form.jobTitle === title
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {title}
                  </button>
                ))}
              </span>
            ) : null}
          </label>)}
          <label className="block text-xs font-medium">Date d’arrivée (facultatif)
            <input type="date" min="1900-01-01" value={form.startDate || ''} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="mt-1 block h-9 w-full rounded-lg border border-border bg-background px-2.5 text-sm" />
          </label>
        </div>
        <div className="flex gap-3">
          <button type="submit" disabled={busy || loading} className="h-9 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground disabled:opacity-50">{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
          {editing && <button type="button" onClick={() => { setEditing(null); setForm(empty); setFormOpen(false); }} className="text-xs underline">Annuler</button>}
        </div>
      </form>}

      {loading ? <p className="text-sm">Chargement…</p> : rows.length === 0 ? (!error ? <p className="text-sm text-muted-foreground">Aucun dossier pour le moment.</p> : null) : filteredRows.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground">Aucun collaborateur ne correspond à cette recherche.</p> : (
        <>
          {/* Desktop (>= lg) : tableau compact paginé avec actions en toggle */}
          <div className="hidden overflow-x-auto rounded-xl border border-border lg:block">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/60 text-[11px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Collaborateur</th>
                  <th className="px-3 py-2.5 font-semibold">Fonction</th>
                  <th className="px-3 py-2.5 font-semibold">Équipe</th>
                  <th className="px-3 py-2.5 font-semibold">Statut</th>
                  <th className="px-3 py-2.5 font-semibold">Arrivée</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pagedRows.map((row) => {
                  const isOpen = openRow === row.id;
                  return (
                    <Fragment key={row.id}>
                      <tr className={`transition-colors ${isOpen ? 'bg-primary/[0.04]' : 'hover:bg-muted/30'}`}>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2.5">
                            {row.hasPhoto
                              ? <img src={redactionPublicPath(`/api/redaction/rh/collaborateurs/${row.id}/photo`)} alt="" className="h-8 w-8 shrink-0 rounded-lg object-cover" />
                              : <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/[0.08] text-[11px] font-bold uppercase text-primary">{row.firstName.slice(0, 1)}{row.lastName.slice(0, 1)}</span>}
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-foreground">{row.firstName} {row.lastName}</p>
                              {row.archived && <span className="inline-block rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">Archivé</span>}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-foreground">{row.jobTitle}</td>
                        <td className="px-3 py-2 text-muted-foreground">{row.team}</td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <span className="inline-flex rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-foreground">{row.contractStatus}</span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted-foreground">{row.startDate || '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          {canManage && !row.archived ? (
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              aria-label={`Gérer le dossier de ${row.firstName} ${row.lastName}`}
                              onClick={() => setOpenRow(isOpen ? null : row.id)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                isOpen ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background hover:bg-muted'
                              }`}
                            >
                              {isOpen ? <>Fermer <ChevronUp className="h-3 w-3" /></> : <>Gérer <ChevronDown className="h-3 w-3" /></>}
                            </button>
                          ) : <span className="text-muted-foreground">—</span>}
                        </td>
                      </tr>
                      {isOpen && canManage && !row.archived && (
                        <tr className="bg-muted/25">
                          <td colSpan={6} className="space-y-3 px-4 py-3">
                            {renderRowActions(row)}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            <RhTablePagination
              totalItems={filteredRows.length}
              page={safePage}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              ariaLabel="Pagination des collaborateurs"
            />
          </div>

          {/* Mobile (< lg) : cartes compactes */}
          <div className="space-y-2 lg:hidden">
            {filteredRows.map((row) => (
              <article key={row.id} className="rounded-xl border border-border p-3 transition-colors hover:border-primary/25">
                <div className="flex items-start gap-3">{row.hasPhoto ? <img src={redactionPublicPath(`/api/redaction/rh/collaborateurs/${row.id}/photo`)} alt="" className="h-12 w-12 shrink-0 rounded-full object-cover" /> : <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/[0.08] text-sm font-bold uppercase text-primary">{row.firstName.slice(0, 1)}{row.lastName.slice(0, 1)}</span>}<div className="min-w-0 flex-1"><p className="truncate font-semibold">{row.firstName} {row.lastName} {row.archived && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">Archivé</span>}</p>
                <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">{row.jobTitle} · {row.team} · {row.contractStatus}</p>
                {row.startDate && <p className="mt-1 text-xs text-muted-foreground">Arrivée : {row.startDate}</p>}</div>
                {canManage && !row.archived && <button type="button" aria-expanded={openRow === row.id} aria-label={`Gérer le dossier de ${row.firstName} ${row.lastName}`} onClick={() => setOpenRow(openRow === row.id ? null : row.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-primary lg:hidden">Gérer<ChevronDown className={`h-3.5 w-3.5 transition-transform ${openRow === row.id ? 'rotate-180' : ''}`} /></button>}
                </div>
                <div className={openRow === row.id ? '' : 'max-lg:hidden'}>
                  <div className="mt-3 border-t border-border pt-3">{renderRowActions(row)}</div>
                </div>
              </article>
            ))}
          </div>
          {rows.length === 500 && <p className="text-xs text-muted-foreground">Les 500 premiers dossiers sont affichés ; la recherche porte uniquement sur ces dossiers.</p>}
        </>
      )}
      {canManage && <div className="border-t border-border pt-3 lg:hidden">
        <button type="button" aria-expanded={formOpen} onClick={() => { setFormOpen((open) => !open); setEditing(null); setForm(empty); setError(''); }} className="w-full rounded-xl border border-dashed border-primary/40 px-4 py-3 text-left text-sm font-semibold text-primary hover:bg-primary/[0.04]">
          {formOpen ? '− Fermer le formulaire' : '+ Ajouter un collaborateur'}
        </button>
      </div>}
    </section>
  );
}
