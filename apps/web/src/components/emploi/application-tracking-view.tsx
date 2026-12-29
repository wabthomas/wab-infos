'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Clock,
  FileSearch,
  MailCheck,
  Send,
  XCircle,
} from 'lucide-react';
import { ApplicationStatusBadge } from '@/components/emploi/job-card';
import { emploiClient } from '@/lib/emploi/client';
import type { TrackedApplication } from '@/lib/emploi/types';

export function ApplicationTrackingView({ token }: { token: string }) {
  const [data, setData] = useState<TrackedApplication | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      setHasError(true);
      return;
    }
    let active = true;
    setLoading(true);
    setHasError(false);
    void emploiClient
      .trackApplication(token)
      .then((res) => {
        if (!active) return;
        setData(res);
      })
      .catch(() => {
        if (!active) return;
        setHasError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <div className="container mx-auto max-w-2xl px-4 py-8">
      <h1 className="font-display text-2xl font-bold text-foreground">Suivi de ma candidature</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Ce lien est personnel : ne le partagez pas. Il reste valable 180 jours.
      </p>

      {loading ? (
        <div className="mt-6 h-64 w-full animate-pulse rounded-2xl border border-border bg-card/70" />
      ) : hasError || !data ? (
        <div className="card-elevated mt-6 rounded-2xl p-6 text-center">
          <XCircle className="mx-auto h-10 w-10 text-destructive" aria-hidden />
          <p className="mt-3 font-semibold text-foreground">Lien invalide ou expiré</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Vérifiez le lien reçu par e-mail ou recherchez l’offre pour postuler à nouveau.
          </p>
          <Link
            href="/emploi"
            className="mt-4 inline-flex items-center rounded-xl border border-border px-4 py-2 text-sm font-semibold hover:bg-muted"
          >
            Voir les offres
          </Link>
        </div>
      ) : (
        <div className="card-elevated mt-6 space-y-5 rounded-2xl p-6">
          <div>
            <p className="text-lg font-bold text-foreground">{data.job.title}</p>
            <p className="text-sm text-muted-foreground">
              {data.job.employer?.name ?? 'Recruteur'}
              {data.job.city ? ` · ${data.job.city}` : ''}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <ApplicationStatusBadge status={data.status} />
              <span className="text-xs text-muted-foreground">
                Candidature déposée le{' '}
                {new Date(data.createdAt).toLocaleDateString('fr-FR')}
              </span>
            </div>
          </div>

          <div className="grid gap-2 rounded-xl bg-muted/50 p-3.5 text-sm">
            <p className="flex items-center gap-2">
              <Send className="h-4 w-4 text-primary" aria-hidden />
              Transmise au recruteur :{' '}
              <span className="font-semibold">
                {data.deliveredToRecruiter ? 'oui' : 'en cours'}
              </span>
              {!data.deliveredToRecruiter ? (
                <span className="text-xs text-muted-foreground">
                  (tentative {data.deliveryAttempts}/3)
                </span>
              ) : null}
            </p>
            <p className="flex items-center gap-2">
              <MailCheck className="h-4 w-4 text-primary" aria-hidden />
              Consultée par le recruteur :{' '}
              <span className="font-semibold">
                {data.employerViewed ? 'oui' : 'pas encore'}
              </span>
            </p>
          </div>

          {data.rejectionReason ? (
            <div className="rounded-xl bg-rose-500/10 p-3.5 text-sm text-rose-900 dark:text-rose-200">
              <p className="font-semibold">Motif communiqué par le recruteur</p>
              <p className="mt-1">{data.rejectionReason}</p>
            </div>
          ) : null}

          <div>
            <p className="flex items-center gap-2 text-sm font-bold text-foreground">
              <Clock className="h-4 w-4 text-primary" aria-hidden /> Historique
            </p>
            <ol className="mt-3 space-y-3 border-l border-border pl-4">
              {data.timeline.map((event, index) => (
                <li key={`${event.label}-${index}`} className="relative">
                  <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
                  <p className="text-sm font-medium text-foreground">{event.label}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(event.at).toLocaleString('fr-FR')}
                    {event.note ? ` · ${event.note}` : ''}
                  </p>
                </li>
              ))}
            </ol>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href={`/emploi/${data.job.slug}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border px-4 py-2 text-sm font-semibold hover:bg-muted"
            >
              <FileSearch className="h-4 w-4" aria-hidden /> Revoir l’offre
            </Link>
            <Link
              href="/emploi"
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden /> Chercher d’autres offres
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
