import fs from 'node:fs';
const file = 'apps/redaction/src/components/redaction/rh/monthly-reports.tsx';
const eol = fs.readFileSync(file, 'utf8').includes('\r\n') ? '\r\n' : '\n';
let lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
let importIdx = lines.findIndex(line => line.includes("from '@/lib/redaction/rh/monthly-report';"));
if (importIdx >= 0 && !lines[importIdx].includes('buildCollaboratorReportText')) {
  lines[importIdx] = lines[importIdx].replace("{ minorToDecimal", "{ buildCollaboratorReportText, minorToDecimal");
}
const actIdx = lines.findIndex(line => line.includes("async function act(action: 'save'"));
if (actIdx < 0) { console.log('MISS_ACT'); process.exit(1); }
lines.splice(actIdx, 0,
  '  function generateCollaboratorText() {',
  '    if (!report || !editable || busy) return;',
  '    const values: Partial<Record<ScoreKey, number | null>> = {};',
  '    for (const { key } of grid?.components ?? []) {',
  "      const raw = scores[key];",
  "      values[key] = raw === '' || raw === undefined ? null : Number(raw);",
  '    }',
  '    setReportText(buildCollaboratorReportText({ previousText: reportText, grid, scores: values, notes }));',
  "    setMessage('Texte destiné au collaborateur régénéré à partir des notes et justifications.');",
  '  }',
  '',
);
const start = lines.findIndex(line => line.includes('Rapport destiné au collaborateur'));
if (start < 0) { console.log('MISS_LABEL'); process.exit(1); }
lines.splice(start, 4,
  '      <div className="block text-sm font-medium">',
  '        <div className="flex flex-wrap items-center justify-between gap-2">',
  '          <span>Rapport destiné au collaborateur</span>',
  '          {editable && <button type="button" onClick={generateCollaboratorText} disabled={!!busy}',
  '            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-muted disabled:opacity-50">',
  '            <Sparkles className="h-3.5 w-3.5" /> Générer le texte',
  '          </button>}',
  '        </div>',
  '        <textarea rows={14} maxLength={8000} value={reportText} disabled={!editable || !!busy} onChange={(e) => setReportText(e.target.value)} className={`${input} leading-6`} />',
  '        <span className="mt-1 block text-xs font-normal text-muted-foreground">{grid ? \'Le PDF ajoute l’en-tête, les chiffres clés, le tableau des notes validées, le montant retenu et la mention du délai de contestation.\' : \'Le PDF ajoute l’en-tête, les chiffres clés et la mention du délai de contestation — sans note ni montant.\'}</span>',
  '      </div>',
);
fs.writeFileSync(file, lines.join(eol), 'utf8');
console.log('OK');
