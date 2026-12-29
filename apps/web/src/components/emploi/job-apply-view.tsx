'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  BadgeCheck,
  Briefcase,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ExternalLink,
  FileText,
  Loader2,
  Mail,
  MapPin,
} from 'lucide-react';
import { CompanyLogo, WORK_MODE_LABEL } from '@/components/emploi/job-card';
import { useToast } from '@/components/ui/toast';
import { emploiClient, EmploiApiError } from '@/lib/emploi/client';
import type { ApplyToJobPayload, JobDetailPayload } from '@/lib/emploi/types';

function absoluteUrl(path: string): string {
  return typeof window === 'undefined' ? path : `${window.location.origin}${path}`;
}

const MAX_CV_BYTES = 5 * 1024 * 1024;
const ACCEPTED_CV_TYPES =
  'application/pdf,image/jpeg,image/png,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export function JobApplyView({ job }: { job: JobDetailPayload }) {
  const { success, error } = useToast();
  const [form, setForm] = useState<ApplyToJobPayload>({
    consent: false,
    guestEmail: '',
    guestName: '',
    phone: '',
    city: '',
    coverLetter: '',
    linkedInUrl: '',
    portfolioUrl: '',
  });
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [trackUrl, setTrackUrl] = useState<string | null>(null);

  const company = job.employer?.name ?? job.shop?.name ?? 'Entreprise';
  const externalOnly =
    job.applyChannels.length === 1 &&
    !job.applyChannels.includes('WAB_FORM') &&
    Boolean(job.applyUrl);

  const submitApplication = async () => {
    if (!form.consent) {
      error('Consentement requis', 'Merci d’accepter le traitement de votre candidature.');
      return;
    }
    if (!form.guestEmail?.includes('@')) {
      error('E-mail requis', 'Indiquez votre e-mail : il sert à suivre votre candidature.');
      return;
    }
    if (job.requireCv && !file) {
      error('CV requis', 'Cette offre demande un CV (PDF, Word, JPG ou PNG — 5 Mo max).');
      return;
    }
    setSubmitting(true);
    try {
      const data = await emploiClient.applyToJob(job.slug, form, file);
      setTrackUrl(`/emploi/suivi/${data.trackToken ?? ''}`);
      success('Candidature envoyée', data.message);
    } catch (caught) {
      const msg =
        caught instanceof EmploiApiError
          ? caught.message
          : 'Candidature non envoyée. Réessayez.';
      error('Échec de l’envoi', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30';

  return (
    <div className="bg-background">
      <div className="container mx-auto max-w-3xl space-y-5 px-4 py-6 pb-14">
        <nav
          className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"
          aria-label="Fil d'Ariane"
        >
          <Link href="/emploi" className="hover:text-primary">
            Toutes les offres
          </Link>
          <span>/</span>
          <Link href={`/emploi/${job.slug}`} className="truncate max-w-[220px] hover:text-primary">
            {job.title}
          </Link>
          <span>/</span>
          <span className="font-semibold text-foreground">Postuler</span>
        </nav>

        <div>
          <Link
            href={`/emploi/${job.slug}`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
            Retour à l&apos;offre
          </Link>
        </div>

        <section className="card-elevated rounded-2xl p-4 sm:p-5">
          <div className="flex items-start gap-3.5 sm:gap-4">
            <CompanyLogo name={company} logo={job.employer?.logo ?? job.shop?.logo} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-primary">
                Candidature en ligne
              </p>
              <h1 className="font-display mt-0.5 break-words text-lg font-bold leading-snug text-foreground sm:text-xl">
                {job.title}
              </h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                  {company}
                  {job.employer?.isVerified ? (
                    <BadgeCheck className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  ) : null}
                </span>
                {job.city || job.country ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" aria-hidden />
                    {[job.city, job.country].filter(Boolean).join(', ')}
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1">
                  <Briefcase className="h-3.5 w-3.5" aria-hidden />
                  {job.contractType} · {WORK_MODE_LABEL[job.workMode] ?? job.workMode}
                </span>
                {job.expiresAt ? (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" aria-hidden />
                    Jusqu&apos;au {new Date(job.expiresAt).toLocaleDateString('fr-FR')}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {job.applyInstructions ? (
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-muted/60 p-3 text-xs leading-relaxed text-muted-foreground">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
              <span>{job.applyInstructions}</span>
            </p>
          ) : null}
        </section>

        <section className="card-elevated rounded-2xl p-5 sm:p-6">
          {trackUrl ? (
            <div className="space-y-4 py-4 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" aria-hidden />
              <h2 className="font-display text-xl font-bold text-foreground">
                Candidature envoyée
              </h2>
              <p className="mx-auto max-w-md text-sm text-muted-foreground">
                Votre dossier a bien été transmis au recruteur. Conservez ce lien personnel pour
                suivre son avancement :
              </p>
              <div className="mx-auto flex max-w-md gap-2">
                <input readOnly value={absoluteUrl(trackUrl)} className={inputClass} />
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(absoluteUrl(trackUrl));
                    success('Lien copié', 'Le lien de suivi a été copié.');
                  }}
                  className="mt-1 shrink-0 rounded-xl border border-border px-3.5 text-xs font-semibold hover:bg-muted"
                >
                  Copier
                </button>
              </div>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <Link
                  href={trackUrl}
                  className="inline-flex h-10 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  Ouvrir le suivi
                </Link>
                <Link
                  href="/emploi"
                  className="inline-flex h-10 items-center justify-center rounded-xl border border-border px-5 text-sm font-semibold hover:bg-muted"
                >
                  Voir les autres offres
                </Link>
              </div>
            </div>
          ) : externalOnly ? (
            <div className="space-y-4 py-2">
              <h2 className="font-display text-lg font-bold text-foreground">
                Postuler auprès de {company}
              </h2>
              <p className="text-sm text-muted-foreground">
                La candidature pour ce poste s&apos;effectue directement sur le portail officiel de{' '}
                <strong>{company}</strong>.
              </p>
              <a
                href={job.applyUrl ?? '#'}
                target="_blank"
                rel="noreferrer nofollow"
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 sm:w-auto"
              >
                Postuler chez {company} <ExternalLink className="h-4 w-4" aria-hidden />
              </a>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-foreground">
                  Compléter votre candidature
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Aucun compte nécessaire : indiquez votre e-mail pour recevoir votre lien de suivi.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-foreground">
                  Nom complet
                  <input
                    type="text"
                    value={form.guestName ?? ''}
                    onChange={(event) =>
                      setForm((previous) => ({ ...previous, guestName: event.target.value }))
                    }
                    placeholder="Ex. Jean Mukendi"
                    className={inputClass}
                  />
                </label>

                <label className="block text-xs font-semibold text-foreground">
                  Adresse e-mail *
                  <input
                    type="email"
                    required
                    value={form.guestEmail ?? ''}
                    onChange={(event) =>
                      setForm((previous) => ({ ...previous, guestEmail: event.target.value }))
                    }
                    placeholder="nom@exemple.com"
                    className={inputClass}
                  />
                </label>

                <label className="block text-xs font-semibold text-foreground">
                  Téléphone / WhatsApp
                  <input
                    type="tel"
                    value={form.phone ?? ''}
                    onChange={(event) =>
                      setForm((previous) => ({ ...previous, phone: event.target.value }))
                    }
                    placeholder="+243 ..."
                    className={inputClass}
                  />
                </label>

                <label className="block text-xs font-semibold text-foreground">
                  Ville de résidence
                  <input
                    type="text"
                    value={form.city ?? ''}
                    onChange={(event) =>
                      setForm((previous) => ({ ...previous, city: event.target.value }))
                    }
                    placeholder="Kinshasa"
                    className={inputClass}
                  />
                </label>

                <label className="block text-xs font-semibold text-foreground">
                  Profil LinkedIn (facultatif)
                  <input
                    type="url"
                    value={form.linkedInUrl ?? ''}
                    onChange={(event) =>
                      setForm((previous) => ({ ...previous, linkedInUrl: event.target.value }))
                    }
                    placeholder="https://linkedin.com/in/..."
                    className={inputClass}
                  />
                </label>

                <label className="block text-xs font-semibold text-foreground">
                  Portfolio / site (facultatif)
                  <input
                    type="url"
                    value={form.portfolioUrl ?? ''}
                    onChange={(event) =>
                      setForm((previous) => ({ ...previous, portfolioUrl: event.target.value }))
                    }
                    placeholder="https://..."
                    className={inputClass}
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-foreground">
                {job.requireCoverLetter
                  ? 'Lettre de motivation (obligatoire)'
                  : 'Message / Lettre de motivation (facultatif)'}
                <textarea
                  value={form.coverLetter ?? ''}
                  onChange={(event) =>
                    setForm((previous) => ({ ...previous, coverLetter: event.target.value }))
                  }
                  placeholder="Présentez brièvement votre parcours et votre motivation pour ce poste…"
                  rows={5}
                  className="mt-1 w-full rounded-xl border border-border bg-background p-3 text-sm font-normal text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </label>

              <label className="block rounded-xl border border-dashed border-border bg-muted/30 p-4 text-sm">
                <span className="mb-2 flex items-center gap-1.5 font-semibold text-foreground">
                  <FileText className="h-4 w-4 text-primary" aria-hidden />
                  CV {job.requireCv ? '(obligatoire)' : '(facultatif)'}
                </span>
                <input
                  type="file"
                  accept={ACCEPTED_CV_TYPES}
                  onChange={(event) => {
                    const selected = event.target.files?.[0] ?? null;
                    if (selected && selected.size > MAX_CV_BYTES) {
                      error('Fichier trop lourd', 'Le CV ne doit pas dépasser 5 Mo.');
                      event.target.value = '';
                      setFile(null);
                      return;
                    }
                    setFile(selected);
                  }}
                  className="block w-full text-xs text-muted-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-primary file:px-3.5 file:py-2 file:text-xs file:font-semibold file:text-primary-foreground"
                />
                <span className="mt-1.5 block text-[11px] text-muted-foreground">
                  {file
                    ? `Fichier sélectionné : ${file.name}`
                    : 'Formats acceptés : PDF, Word (.docx), JPG ou PNG — 5 Mo maximum.'}
                </span>
              </label>

              {job.screeningQuestions && job.screeningQuestions.length > 0 ? (
                <div className="space-y-2.5">
                  <p className="text-sm font-semibold text-foreground">Questions du recruteur</p>
                  {job.screeningQuestions.map((question) => (
                    <input
                      key={question.id}
                      type="text"
                      placeholder={question.label}
                      onChange={(event) =>
                        setForm((previous) => ({
                          ...previous,
                          answers: {
                            ...(previous.answers ?? {}),
                            [question.id]: event.target.value,
                          },
                        }))
                      }
                      className={inputClass}
                    />
                  ))}
                </div>
              ) : null}

              <label className="flex items-start gap-2.5 text-xs leading-relaxed text-muted-foreground">
                <input
                  type="checkbox"
                  checked={form.consent}
                  onChange={(event) =>
                    setForm((previous) => ({ ...previous, consent: event.target.checked }))
                  }
                  className="mt-0.5 rounded border-border accent-primary"
                />
                <span>
                  J’accepte que ma candidature et mon CV soient transmis à {company} et conservés
                  pour le suivi de ce recrutement.
                </span>
              </label>

              <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={() => void submitApplication()}
                  disabled={submitting}
                  className="inline-flex h-11 items-center justify-center rounded-xl bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                  ) : null}
                  Envoyer ma candidature
                </button>
                <p className="text-[11px] text-muted-foreground">
                  Votre CV part directement chez le recruteur.
                </p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
