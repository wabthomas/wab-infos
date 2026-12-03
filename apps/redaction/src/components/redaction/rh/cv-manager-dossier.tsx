'use client';

/**
 * Module CV — dossier d'un collaborateur vu par la RH : versions figées (consultation, téléchargement
 * journalisé), pièces justificatives (« Pièce vue » → « Justifié »), décisions hr_manage.
 * La RH ne voit jamais le brouillon en cours et ne modifie jamais le contenu.
 */
import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Eye, FileText, Loader2 } from 'lucide-react';
import { CV_VERSION_STATUS_LABELS, CV_VERSION_STATUS_TONES, formatCvDate } from '@/lib/redaction/rh/cv';
import { RhStatusPill } from '@/components/redaction/rh/rh-mobile-kit';
import { CvValidationSheet } from '@/components/redaction/rh/cv-validation-sheet';
import type { CvAttachmentRow, CvRequestRow, CvVersionRow } from '@/lib/redaction/rh/cv-db';
import type { Collaborator } from '@/lib/redaction/rh/collaborator';

export function CvManagerDossier({ person, versions, requests, attachments, canManage, personEmail = '', personPhone = '', personCity = '' }: {
  person: Collaborator;
  versions: CvVersionRow[];
  requests: CvRequestRow[];
  attachments: CvAttachmentRow[];
  canManage: boolean;
  personEmail?: string;
  personPhone?: string;
  personCity?: string;
}) {
  const [examining, setExamining] = useState<CvVersionRow | null>(null);
  const [examiningIdentity, setExaminingIdentity] = useState<{ firstName: string; lastName: string; jobTitle: string; email: string; phone: string; city: string } | null>(null);
  const [seenBusy, setSeenBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seenIds, setSeenIds] = useState<Set<string>>(new Set(attachments.filter((item) => item.seen).map((item) => item.id)));

  async function markSeen(attachmentId: string) {
    setSeenBusy(attachmentId); setError(null);
    try {
      const response = await fetch(`/api/redaction/rh/cv/pieces/${attachmentId}/vue`, { method: 'POST' });
      if (response.ok) setSeenIds((previous) => new Set(previous).add(attachmentId));
      else {
        const data = await response.json() as { error?: string };
        setError(data.error ?? 'Marquage impossible.');
      }
    } catch { setError('Marquage impossible.'); }
    finally { setSeenBusy(null); }
  }

  const submitted = versions.filter((version) => version.status === 'soumise');

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-xl font-bold sm:text-2xl">CV — {person.firstName} {person.lastName}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {person.jobTitle} · {person.team}. Le CV est un document administratif : la RH consulte les versions figées,
          valide ou demande une correction motivée. Le brouillon en cours n&apos;est jamais visible ici.
        </p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900">{error}</p>}

      {submitted.length > 0 && canManage && (
        <section className="space-y-2">
          <h2 className="text-sm font-bold">En attente de décision</h2>
          {submitted.map((version) => (
            <div key={version.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-sky-300 bg-sky-50 p-3">
              <FileText className="h-4 w-4 text-sky-700" />
              <span className="text-sm font-semibold text-sky-950">
                Version soumise le {version.submittedAt ? formatCvDate(version.submittedAt, { dateFormat: 'fr' }, version.language, '') : '—'}
              </span>
              <button type="button" onClick={() => { setExamining(version); setExaminingIdentity({ firstName: person.firstName, lastName: person.lastName, jobTitle: person.jobTitle, email: personEmail, phone: personPhone, city: personCity }); }}
                className="ml-auto rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">Examiner</button>
            </div>
          ))}
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-bold">Versions figées</h2>
        {versions.length === 0 && <p className="text-sm text-muted-foreground">Aucune version soumise pour l&apos;instant.</p>}
        <ul className="space-y-2">
          {versions.map((version) => (
            <li key={version.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-3 text-sm">
              <span className="font-semibold">{version.reference ?? 'Version soumise'}</span>
              <RhStatusPill tone={CV_VERSION_STATUS_TONES[version.status]}>{CV_VERSION_STATUS_LABELS[version.status]}</RhStatusPill>
              <span className="text-xs text-muted-foreground">
                {version.submittedAt ? `Soumise le ${formatCvDate(version.submittedAt, { dateFormat: 'fr' }, version.language, '')}` : ''}
                {version.validatedAt ? ` · Validée le ${formatCvDate(version.validatedAt, { dateFormat: 'fr' }, version.language, '')}` : ''}
              </span>
              <Link href={`/rh/equipe/${person.id}/cv/${version.id}`}
                className="ml-auto inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-semibold">
                <Eye className="h-3.5 w-3.5" /> Consulter (journalisé)
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-bold">Pièces justificatives</h2>
        {attachments.length === 0 && <p className="text-sm text-muted-foreground">Aucune pièce fournie (facultatif).</p>}
        <ul className="space-y-1.5">
          {attachments.map((attachment) => (
            <li key={attachment.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm">
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate font-medium">{attachment.title}</span>
              <span className="text-xs text-muted-foreground">{attachment.kind} · {attachment.fileType.toUpperCase()}</span>
              {seenIds.has(attachment.id)
                ? <RhStatusPill tone="green">Justifié</RhStatusPill>
                : canManage
                  ? <button type="button" disabled={seenBusy === attachment.id} onClick={() => void markSeen(attachment.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 disabled:opacity-50">
                      {seenBusy === attachment.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Pièce vue</button>
                  : <RhStatusPill tone="slate">Non vue</RhStatusPill>}
              <a href={`/api/redaction/rh/cv/pieces/${attachment.id}/fichier`} className="text-xs font-semibold text-primary underline">Ouvrir</a>
            </li>
          ))}
        </ul>
      </section>

      {requests.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-bold">Demandes RH</h2>
          <ul className="space-y-1.5">
            {requests.map((request) => (
              <li key={request.id} className="rounded-xl border border-border px-3 py-2 text-sm">
                <p>
                  {request.status === 'ouverte' ? <RhStatusPill tone="amber">Ouverte</RhStatusPill> : request.status === 'repondue' ? <RhStatusPill tone="green">Répondue</RhStatusPill> : <RhStatusPill tone="slate">Annulée</RhStatusPill>}
                  {' '}Demandée le {formatCvDate(request.createdAt, { dateFormat: 'fr' }, 'fr', '')}
                  {request.dueDate ? ` · échéance ${formatCvDate(request.dueDate, { dateFormat: 'fr' }, 'fr', '')}` : ''}
                  {request.message ? ` · « ${request.message} »` : ''}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {examining && canManage && (
        <CvValidationSheet
          item={{
            versionId: examining.id, documentId: examining.documentId, collaboratorId: person.id,
            firstName: person.firstName, lastName: person.lastName, team: person.team, hasPhoto: Boolean(person.hasPhoto),
            language: examining.language, submittedAt: examining.submittedAt ?? '', contentHash: examining.contentHash,
            dueDate: null, requestMessage: '',
          }}
          personIdentity={examiningIdentity}
          onClose={() => setExamining(null)}
          onDone={async () => { setExamining(null); window.location.reload(); }}
        />
      )}
    </div>
  );
}