import fs from 'node:fs';
const file = 'apps/redaction/src/components/redaction/rh/monthly-reports.tsx';
let text = fs.readFileSync(file, 'utf8');
text = text.replace("  minorToDecimal, monthLabel, MONTHLY_REPORT_STATUS_LABELS, previousMonth, reportGrid, stripReportCaveats, totalForGrid", "  buildCollaboratorReportText, minorToDecimal, monthLabel, MONTHLY_REPORT_STATUS_LABELS, previousMonth, reportGrid, stripReportCaveats, totalForGrid");
// Fonction générateur avant act
const marker = "  async function act(action: 'save' | 'validate' | 'reopen' | 'cancel', silent = false) {";
const fn = `  function generateCollaboratorText() {
    if (!report || !editable || busy) return;
    const values: Partial<Record<ScoreKey, number | null>> = {};
    for (const { key } of grid?.components ?? []) {
      const raw = scores[key];
      values[key] = raw === '' || raw === undefined ? null : Number(raw);
    }
    setReportText(buildCollaboratorReportText({ previousText: reportText, grid, scores: values, notes }));
    setMessage('Texte destiné au collaborateur régénéré à partir des notes et justifications.');
  }

`;
if (!text.includes(marker)) { console.log('MISS_MARKER'); process.exit(1); }
text = text.replace(marker, fn + marker);
// Titre + bouton au-dessus du textarea
const oldLabel = `      <label className="block text-sm font-medium">Rapport destinÃ© au collaborateur
        <textarea rows={14} maxLength={8000} value={reportText} disabled={!editable || !!busy} onChange={(e) => setReportText(e.target.value)} className={\`\${input} leading-6\`} />
        <span className="mt-1 block text-xs font-normal text-muted-foreground">{grid ? 'Le PDF ajoute lâ€™en-tÃªte, les chiffres clÃ©s, le tableau des notes validÃ©es, le montant retenu et la mention du dÃ©lai de contestation.' : 'Le PDF ajoute lâ€™en-tÃªte, les chiffres clÃ©s et la mention du dÃ©lai de contestation â€” sans note ni montant.'}</span>
      </label>`;
const newLabel = `      <div className="block text-sm font-medium">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>Rapport destiné au collaborateur</span>
          {editable && <button type="button" onClick={generateCollaboratorText} disabled={!!busy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-semibold text-primary hover:bg-muted disabled:opacity-50">
            <Sparkles className="h-3.5 w-3.5" /> Générer le texte
          </button>}
        </div>
        <textarea rows={14} maxLength={8000} value={reportText} disabled={!editable || !!busy} onChange={(e) => setReportText(e.target.value)} className={\`\${input} leading-6\`} />
        <span className="mt-1 block text-xs font-normal text-muted-foreground">{grid ? 'Le PDF ajoute l’en-tête, les chiffres clés, le tableau des notes validées, le montant retenu et la mention du délai de contestation.' : 'Le PDF ajoute l’en-tête, les chiffres clés et la mention du délai de contestation — sans note ni montant.'}</span>
      </div>`;
if (!text.includes(oldLabel)) { console.log('MISS_LABEL'); process.exit(1); }
text = text.replace(oldLabel, newLabel);
fs.writeFileSync(file, text, 'utf8');
console.log('GEN', text.includes('Générer le texte') ? 'OK' : 'MISS');
