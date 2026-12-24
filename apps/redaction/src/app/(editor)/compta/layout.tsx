import type { ReactNode } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AlertTriangle, ArrowLeft, Database, ShieldCheck } from 'lucide-react';
import { getComptaCapabilities } from '@/lib/redaction/compta/authorization';
import { getComptaFlags } from '@/lib/redaction/compta/flags';
import { safeComptaContext } from '@/lib/redaction/compta/settings';

export const dynamic = 'force-dynamic';

export default async function ComptaLayout({ children }: { children: ReactNode }) {
  let capabilities;
  try {
    capabilities = await getComptaCapabilities();
  } catch {
    redirect('/');
  }
  if (!capabilities.comptaRead) redirect('/');

  const flags = await getComptaFlags();
  if (!flags.comptaEnabled) redirect('/');

  const context = await safeComptaContext();
  if (!context.ok) {
    return (
      <div className="mx-auto max-w-3xl space-y-5 py-10">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
          <ShieldCheck className="h-4 w-4" />
          Comptabilité
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <h1 className="font-display text-xl font-bold">Base comptable non prête</h1>
              <p className="mt-2 text-sm leading-relaxed">{context.message}</p>
              <p className="mt-3 text-sm leading-relaxed">
                Appliquez les migrations <code className="rounded bg-amber-100 px-1 py-0.5">docs/sql/compta-*.sql</code>, puis
                vérifiez <code className="rounded bg-amber-100 px-1 py-0.5">REDACTION_COMPTA_DATABASE_URL</code> ou
                <code className="rounded bg-amber-100 px-1 py-0.5"> REDACTION_RH_DATABASE_URL</code>. La base doit être vide ou
                uniquement amorcée par ces migrations.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href="/" className="inline-flex items-center gap-1.5 rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Retour à l’accueil
                </Link>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold">
                  <Database className="h-3.5 w-3.5" />
                  Schéma redaction_compta
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
