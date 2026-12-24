import { History } from 'lucide-react';
import { ComptaShell } from '@/components/redaction/compta/compta-shell';
import { ComptaBadge, ComptaCard, ComptaEmpty } from '@/components/redaction/compta/compta-ui';
import { getComptaContext } from '@/lib/redaction/compta/settings';
import { listAudit } from '@/lib/redaction/compta/entries';
import { formatComptaDate } from '@/lib/redaction/compta/display';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function ComptaAuditPage() {
  const { entity, capabilities } = await getComptaContext();
  if (!capabilities.comptaAudit) redirect('/compta');

  const rows = await listAudit(entity.id, 200);

  return (
    <ComptaShell
      capabilities={capabilities}
      title="Journal d’audit"
      eyebrow="Traçabilité"
      description="Chaque création, validation, modification de brouillon, contre-passation et clôture est enregistrée de façon append-only."
    >
      <ComptaCard title={`${rows.length} événement(s)`} description="Les entrées ne sont jamais modifiées ni supprimées par l’application.">
        {rows.length === 0 ? (
          <ComptaEmpty icon={History} title="Aucun événement" description="Le journal se remplit dès les premières opérations comptables." />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="bg-muted/40">
                <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2.5 font-semibold">Date</th>
                  <th className="px-3 py-2.5 font-semibold">Utilisateur</th>
                  <th className="px-3 py-2.5 font-semibold">Action</th>
                  <th className="px-3 py-2.5 font-semibold">Objet</th>
                  <th className="px-3 py-2.5 font-semibold">Détail</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-t border-border/70">
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted-foreground">{formatComptaDate(row.createdAt)}</td>
                    <td className="max-w-[200px] truncate px-3 py-2.5 text-xs">{row.actorEmail}</td>
                    <td className="px-3 py-2.5"><ComptaBadge tone={row.action.includes('validate') || row.action.includes('create') ? 'success' : row.action.includes('delete') || row.action.includes('reverse') ? 'warning' : 'neutral'}>{row.action}</ComptaBadge></td>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground">{row.objectType}<span className="block font-mono text-[10px]">{row.objectId ?? '—'}</span></td>
                    <td className="max-w-[320px] px-3 py-2.5 text-xs text-muted-foreground">
                      <span className="line-clamp-2 break-words">{row.after ? JSON.stringify(row.after) : '—'}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ComptaCard>
    </ComptaShell>
  );
}
