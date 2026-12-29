'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BarChart3, Briefcase, Info, Loader2, MapPin, Wallet } from 'lucide-react';
import { emploiClient, EmploiApiError } from '@/lib/emploi/client';
import type {
  JobAiSalaryEstimate,
  JobCategoryInfo,
  ObservedSalaryIndex,
} from '@/lib/emploi/types';
import { cn } from '@/lib/utils';

const PERIODS = [
  { value: 'DAY', label: 'par jour' },
  { value: 'WEEK', label: 'par semaine' },
  { value: 'MONTH', label: 'par mois' },
  { value: 'YEAR', label: 'par an' },
];

const SENIORITIES = [
  { value: '', label: 'Tous niveaux' },
  { value: 'JUNIOR', label: 'Junior' },
  { value: 'MID', label: 'Confirmé' },
  { value: 'SENIOR', label: 'Senior' },
  { value: 'EXECUTIVE', label: 'Direction' },
];

function money(value: number | null, currency: string) {
  if (value === null) return '—';
  return `${value.toLocaleString('fr-FR')} ${currency}`;
}

export function SalaryIndexView({
  initialObserved,
  initialCategories,
}: {
  initialObserved: ObservedSalaryIndex | null;
  initialCategories: JobCategoryInfo[];
}) {
  const [categorySlug, setCategorySlug] = useState('');
  const [city, setCity] = useState('');
  const [period, setPeriod] = useState('MONTH');
  const [seniority, setSeniority] = useState('');
  const [result, setResult] = useState<JobAiSalaryEstimate | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const search = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await emploiClient.estimateSalary({
        categorySlug: categorySlug || undefined,
        city: city.trim() || undefined,
        period,
        seniority: seniority || undefined,
      });
      setResult(data);
    } catch (caught) {
      setErrorMsg(
        caught instanceof EmploiApiError
          ? caught.message
          : 'Indice indisponible pour le moment.'
      );
    } finally {
      setLoading(false);
    }
  };

  const selectClass =
    'mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30';

  return (
    <div className="container mx-auto max-w-5xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-foreground sm:text-3xl">
            Combien se paie ce métier ?
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
            Les fourchettes sont calculées à partir des déclarations vérifiées et des salaires
            affichés dans les offres publiées. Faute de données suffisantes, la page l’indique
            clairement.
          </p>
        </div>

        <Link
          href="/emploi"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted"
        >
          <Briefcase className="h-4 w-4 text-primary" aria-hidden />
          Voir les offres
        </Link>
      </div>

      <section className="card-elevated space-y-3 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-bold text-foreground">
            <Wallet className="h-4 w-4 text-primary" aria-hidden />
            Fourchettes réellement observées
          </p>
          <span className="text-xs text-muted-foreground">
            {initialObserved?.computedAt
              ? `Mis à jour le ${new Date(initialObserved.computedAt).toLocaleDateString('fr-FR')}`
              : 'Calcul quotidien'}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          Médianes calculées sur les offres publiées qui affichent un salaire. Une devise n&apos;est
          jamais mélangée avec une autre, et un métier n&apos;apparaît qu&apos;à partir de cinq
          offres.
        </p>

        {!initialObserved?.buckets?.length ? (
          <p className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
            Pas encore assez d&apos;offres avec salaire affiché pour publier un indice agrégé.
            Utilisez l&apos;estimateur ci-dessous pour tester une combinaison métier/ville.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2">Métier</th>
                  <th className="py-2">Contrat</th>
                  <th className="py-2">Bas (25 %)</th>
                  <th className="py-2">Médiane</th>
                  <th className="py-2">Haut (75 %)</th>
                  <th className="py-2">Offres</th>
                </tr>
              </thead>
              <tbody>
                {initialObserved.buckets.slice(0, 12).map((bucket) => (
                  <tr
                    key={`${bucket.categorySlug}-${bucket.contractType}-${bucket.currency}-${bucket.period}`}
                    className="border-b border-border/60 last:border-0"
                  >
                    <td className="py-2 font-medium text-foreground">{bucket.label}</td>
                    <td className="py-2 text-muted-foreground">{bucket.contractType}</td>
                    <td className="py-2">{money(bucket.p25, bucket.currency)}</td>
                    <td className="py-2 font-bold text-primary">
                      {money(bucket.median, bucket.currency)}
                    </td>
                    <td className="py-2">{money(bucket.p75, bucket.currency)}</td>
                    <td className="py-2 text-muted-foreground">{bucket.sampleSize}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {initialObserved?.postingsAnalyzed ? (
          <p className="text-xs text-muted-foreground">
            {initialObserved.postingsAnalyzed} offre(s) analysée(s) ·{' '}
            {initialObserved.buckets.length} fourchette(s) publiable(s)
          </p>
        ) : null}
      </section>

      <section className="card-elevated grid gap-4 rounded-2xl p-5 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm">
          <span className="font-semibold text-foreground">Métier</span>
          <select
            value={categorySlug}
            onChange={(event) => setCategorySlug(event.target.value)}
            className={selectClass}
          >
            <option value="">Tous les métiers</option>
            {initialCategories.map((category) => (
              <option key={category.slug} value={category.slug}>
                {category.name} ({category.jobsCount})
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm">
          <span className="font-semibold text-foreground">Ville</span>
          <input
            type="text"
            value={city}
            onChange={(event) => setCity(event.target.value)}
            placeholder="Kinshasa, Lubumbashi…"
            className={selectClass}
          />
        </label>

        <label className="text-sm">
          <span className="font-semibold text-foreground">Période</span>
          <select
            value={period}
            onChange={(event) => setPeriod(event.target.value)}
            className={selectClass}
          >
            {PERIODS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm">
          <span className="font-semibold text-foreground">Niveau</span>
          <select
            value={seniority}
            onChange={(event) => setSeniority(event.target.value)}
            className={selectClass}
          >
            {SENIORITIES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <div className="sm:col-span-2 lg:col-span-4">
          <button
            type="button"
            onClick={() => void search()}
            disabled={loading}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <BarChart3 className="h-4 w-4" aria-hidden />
            )}
            Voir la fourchette
          </button>
        </div>
      </section>

      {errorMsg ? (
        <div className="rounded-2xl border border-destructive/40 bg-card p-5 text-sm text-destructive">
          {errorMsg}
        </div>
      ) : null}

      {result ? (
        <section className="card-elevated space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-bold text-foreground">
              <Wallet className="h-4 w-4 text-primary" aria-hidden />
              {PERIODS.find((option) => option.value === result.period)?.label ?? result.period} ·{' '}
              {result.currency}
            </p>
            <span className="text-xs text-muted-foreground">
              {result.sampleSize} observation{result.sampleSize > 1 ? 's' : ''} (
              {result.sources.submissions} déclarations, {result.sources.postings} offres)
            </span>
          </div>

          {result.insufficientData ? (
            <p className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
              {result.note}
            </p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  { label: 'Bas de fourchette (25 %)', value: result.p25, highlight: false },
                  { label: 'Médiane', value: result.median, highlight: true },
                  { label: 'Haut de fourchette (75 %)', value: result.p75, highlight: false },
                ].map((item) => (
                  <div
                    key={item.label}
                    className={cn(
                      'rounded-xl border px-4 py-3',
                      item.highlight ? 'border-primary bg-primary/5' : 'border-border'
                    )}
                  >
                    <p className="text-xs text-muted-foreground">{item.label}</p>
                    <p
                      className={cn(
                        'mt-1 text-foreground',
                        item.highlight ? 'text-xl font-bold text-primary' : 'text-lg font-semibold'
                      )}
                    >
                      {money(item.value, result.currency)}
                    </p>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <MapPin className="h-3.5 w-3.5" aria-hidden />
                {city.trim() || 'Toutes villes'} · minimum observé{' '}
                {money(result.min, result.currency)} · maximum {money(result.max, result.currency)}
              </div>
              <p className="text-xs text-muted-foreground">{result.note}</p>
            </>
          )}

          <div className="flex gap-2 rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
            <p>
              Un salaire affiché attire nettement plus de candidatures et permet à l&apos;indice
              salarial de refléter la réalité du marché en RDC.
            </p>
          </div>
        </section>
      ) : null}
    </div>
  );
}
