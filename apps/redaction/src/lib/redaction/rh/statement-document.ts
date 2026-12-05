import 'server-only';
import { db } from './database';
import { loadDocumentIdentity } from './document-identity';
import { getMyCollaborator } from './database';
import { statementReference, type StatementDocument } from './statement-pdf';
import type { StatementSnapshot } from './statement';
import type { RhCurrency } from './money';

export async function myStatementPerson(principal: import('./principal').RhPrincipal) {
  const person = await getMyCollaborator(principal);
  return person ? { id: person.id, firstName: person.firstName, lastName: person.lastName, jobTitle: person.jobTitle, team: person.team } : null;
}

export function statementPdfHeaders(name: string): Record<string, string> {
  return {
    'Cache-Control': 'private, no-store, max-age=0',
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="${name}"`,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
  };
}

export interface StatementQuery {
  period: 'month' | 'year';
  value: string;
  currency: RhCurrency;
}

export function readStatementQuery(url: string): StatementQuery | null {
  const params = new URL(url).searchParams;
  const period = params.get('period') === 'year' ? 'year' : params.get('period') === 'month' ? 'month' : null;
  const currency = params.get('currency') === 'CDF' ? 'CDF' : params.get('currency') === 'USD' ? 'USD' : null;
  const value = params.get('value') ?? '';
  if (!period || !currency) return null;
  return { period, value, currency };
}

export async function statementDocument(
  person: { id: string; firstName: string; lastName: string; jobTitle: string | null; team: string | null },
  snapshot: StatementSnapshot,
): Promise<StatementDocument> {
  const identity = await loadDocumentIdentity();
  return {
    person: { firstName: person.firstName, lastName: person.lastName, jobTitle: person.jobTitle, team: person.team },
    snapshot,
    reference: statementReference(snapshot, person.id),
    branding: {
      settings: identity.settings,
      header: identity.assets['document-header'],
      footer: identity.assets['document-footer'],
      logo: identity.assets['company-logo'],
      seal: identity.assets['company-seal'] || identity.assets['rh-seal'],
      signature: identity.assets['director-signature'] || identity.signatory?.signature || null,
      signatoryName: identity.signatory?.fullName || null,
      signatoryTitle: identity.signatory?.title || null,
    },
  };
}

export async function collaboratorIdentity(collaboratorId: string): Promise<{ id: string; firstName: string; lastName: string; jobTitle: string | null; team: string | null } | null> {
  const result = await db().query(
    'SELECT id,first_name AS "firstName",last_name AS "lastName",job_title AS "jobTitle",team FROM redaction_rh.collaborators WHERE id=$1 AND NOT archived',
    [collaboratorId],
  );
  return result.rows[0] ?? null;
}
