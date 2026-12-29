'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, BadgeCheck, Building2, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { RhFormModal } from './rh-form-modal';
import { useRhNotice } from './use-rh-notice';
import { fetchRedaction } from '@/lib/redaction/public-path';
import type { EmploiEmployer } from '@/lib/redaction/rh/emploi-types';

const emptyEmployer = {
  name: '',
  industry: '',
  sizeRange: '',
  city: 'Kinshasa',
  country: 'RD Congo',
  website: '',
  applyEmail: '',
  description: '',
  isVerified: true,
};

export function RhEmploiEmployers({ canManage = true }: { canManage?: boolean }) {
  const [rows, setRows] = useState<EmploiEmployer[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EmploiEmployer | null>(null);
  const [form, setForm] = useState(emptyEmployer);
  const [, setError] = useRhNotice('error');
  const [, setMessage] = useRhNotice('success');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchRedaction('/api/redaction/rh/emploi/employers', {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Chargement impossible.');
      setRows(data.employers ?? []);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [setError]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setForm(emptyEmployer);
    setModalOpen(true);
  }

  function openEdit(emp: EmploiEmployer) {
    setEditing(emp);
    setForm({
      name: emp.name,
      industry: emp.industry ?? '',
      sizeRange: emp.sizeRange ?? '',
      city: emp.city ?? 'Kinshasa',
      country: emp.country ?? 'RD Congo',
      website: emp.website ?? '',
      applyEmail: emp.applyEmail ?? '',
      description: emp.description ?? '',
      isVerified: emp.isVerified,
    });
    setModalOpen(true);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetchRedaction(
        editing
          ? `/api/redaction/rh/emploi/employers/${editing.id}`
          : '/api/redaction/rh/emploi/employers',
        {
          method: editing ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(form),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Enregistrement impossible.');
      setModalOpen(false);
      await load();
      setMessage(editing ? 'Entreprise mise à jour.' : 'Entreprise ajoutée.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(emp: EmploiEmployer) {
    if (!window.confirm(`Supprimer l'entreprise « ${emp.name} » ?`)) return;
    setBusy(true);
    try {
      const res = await fetchRedaction(`/api/redaction/rh/emploi/employers/${emp.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Suppression impossible.');
      await load();
      setMessage('Entreprise supprimée.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    'mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30';

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display flex items-center gap-2 text-lg font-bold">
            <Building2 className="h-5 w-5 text-primary" />
            Entreprises &amp; recruteurs ({rows.length})
          </h2>
          <p className="text-xs text-muted-foreground">
            Organisations publiant des offres sur Wab-infos Emploi.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/rh/emploi"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-semibold hover:bg-muted"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Offres
          </Link>
          {canManage ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" /> Nouvelle entreprise
            </button>
          ) : null}
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-muted/60" />
          ))}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {rows.map((emp) => (
            <div
              key={emp.id}
              className="flex items-start justify-between gap-3 rounded-xl border border-border bg-background/60 p-4"
            >
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                  {emp.name}
                  {emp.isVerified ? (
                    <BadgeCheck className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  ) : null}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {[emp.industry, emp.city, emp.country].filter(Boolean).join(' · ')}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {emp.jobsCount ?? 0} offre(s) · {emp.applyEmail || 'E-mail non défini'}
                </p>
              </div>
              {canManage ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => openEdit(emp)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border hover:bg-muted"
                    aria-label="Modifier"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  {emp.slug !== 'wab-infos' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void remove(emp)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-500/30 text-rose-600 hover:bg-rose-500/10"
                      aria-label="Supprimer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}

      <RhFormModal open={modalOpen} busy={busy} onClose={() => setModalOpen(false)}>
        <form onSubmit={submit} className="flex max-h-full min-h-0 flex-col">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <h3 className="font-display text-base font-bold">
              {editing ? 'Modifier l’entreprise' : 'Nouvelle entreprise'}
            </h3>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full hover:bg-muted"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5 text-sm">
            <label className="block">
              <span className="font-semibold">Nom *</span>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputClass}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="font-semibold">Secteur</span>
                <input
                  type="text"
                  value={form.industry}
                  onChange={(e) => setForm({ ...form, industry: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className="font-semibold">Ville</span>
                <input
                  type="text"
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className="font-semibold">E-mail candidatures</span>
                <input
                  type="email"
                  value={form.applyEmail}
                  onChange={(e) => setForm({ ...form, applyEmail: e.target.value })}
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className="font-semibold">Site web</span>
                <input
                  type="url"
                  value={form.website}
                  onChange={(e) => setForm({ ...form, website: e.target.value })}
                  className={inputClass}
                />
              </label>
            </div>
            <label className="block">
              <span className="font-semibold">Présentation</span>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm"
              />
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={form.isVerified}
                onChange={(e) => setForm({ ...form, isVerified: e.target.checked })}
              />
              Employeur vérifié (badge bleu)
            </label>
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3.5">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-border px-4 py-2 text-xs font-semibold"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Enregistrer
            </button>
          </div>
        </form>
      </RhFormModal>
    </section>
  );
}
