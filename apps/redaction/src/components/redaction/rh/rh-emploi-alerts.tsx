'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, Bell, CheckCircle2, Trash2 } from 'lucide-react';
import { useRhNotice } from './use-rh-notice';
import { fetchRedaction } from '@/lib/redaction/public-path';
import type { EmploiAlertRow, EmploiReportRow } from '@/lib/redaction/rh/emploi-types';

export function RhEmploiAlerts({ canManage = true }: { canManage?: boolean }) {
  const [tab, setTab] = useState<'alerts' | 'reports'>('alerts');
  const [alerts, setAlerts] = useState<EmploiAlertRow[]>([]);
  const [reports, setReports] = useState<EmploiReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [, setError] = useRhNotice('error');
  const [, setMessage] = useRhNotice('success');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [aRes, rRes] = await Promise.all([
        fetchRedaction('/api/redaction/rh/emploi/alerts', { cache: 'no-store' }),
        fetchRedaction('/api/redaction/rh/emploi/reports', { cache: 'no-store' }),
      ]);
      const [aData, rData] = await Promise.all([aRes.json(), rRes.json()]);
      if (!aRes.ok || !rRes.ok) throw new Error('Chargement impossible.');
      setAlerts(aData.alerts ?? []);
      setReports(rData.reports ?? []);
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

  async function removeAlert(id: string) {
    setBusy(true);
    try {
      const res = await fetchRedaction(`/api/redaction/rh/emploi/alerts?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Suppression impossible.');
      await load();
      setMessage('Alerte supprimée.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setBusy(false);
    }
  }

  async function handleReport(
    report: EmploiReportRow,
    status: 'RESOLVED' | 'DISMISSED',
    archiveJob = false,
  ) {
    setBusy(true);
    try {
      const res = await fetchRedaction('/api/redaction/rh/emploi/reports', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: report.id,
          status,
          ...(archiveJob ? { archiveJobId: report.jobId } : {}),
        }),
      });
      if (!res.ok) throw new Error('Action impossible.');
      await load();
      setMessage(archiveJob ? 'Signalement traité et offre archivée.' : 'Signalement mis à jour.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action impossible.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold">Alertes &amp; modération Emploi</h2>
          <p className="text-xs text-muted-foreground">
            Suivi des abonnés aux alertes e-mail et signalements d&apos;annonces suspectes.
          </p>
        </div>
        <Link
          href="/rh/emploi"
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-semibold hover:bg-muted"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Retour aux offres
        </Link>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab('alerts')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold ${
            tab === 'alerts'
              ? 'bg-primary text-primary-foreground'
              : 'border border-border bg-background hover:bg-muted'
          }`}
        >
          <Bell className="h-3.5 w-3.5" /> Alertes ({alerts.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('reports')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold ${
            tab === 'reports'
              ? 'bg-primary text-primary-foreground'
              : 'border border-border bg-background hover:bg-muted'
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5" /> Signalements ({reports.length})
        </button>
      </div>

      {loading ? (
        <div className="h-24 animate-pulse rounded-xl bg-muted/60" />
      ) : tab === 'alerts' ? (
        alerts.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Aucune alerte enregistrée.
          </p>
        ) : (
          <div className="space-y-2">
            {alerts.map((al) => (
              <div
                key={al.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/60 p-3.5 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">{al.email}</p>
                  <p className="text-xs text-muted-foreground">
                    Mots-clés : {al.keywords.length ? al.keywords.join(', ') : 'toutes offres'}
                    {al.city ? ` · ${al.city}` : ''} · {al.isActive ? 'Active' : 'Désinscrite'}
                  </p>
                </div>
                {canManage ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void removeAlert(al.id)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-500/30 text-rose-600 hover:bg-rose-500/10"
                    aria-label="Supprimer l'alerte"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        )
      ) : reports.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Aucun signalement.
        </p>
      ) : (
        <div className="space-y-2">
          {reports.map((rep) => (
            <div
              key={rep.id}
              className="flex flex-col gap-3 rounded-xl border border-border bg-background/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="text-sm font-bold text-foreground">
                  {rep.jobTitle}{' '}
                  <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold">
                    {rep.status}
                  </span>
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Motif : {rep.reason} · {rep.details || 'Aucun détail'}
                </p>
              </div>
              {canManage && rep.status === 'OPEN' ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleReport(rep, 'DISMISSED', false)}
                    className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-semibold hover:bg-muted"
                  >
                    Ignorer
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleReport(rep, 'RESOLVED', true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Archiver l&apos;offre
                  </button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
