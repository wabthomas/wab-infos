import fs from 'node:fs';
const file = 'apps/redaction/src/components/redaction/rh/cv-preview.tsx';
let text = fs.readFileSync(file, 'utf8');
const old = `  async function exportPdf() {
    setBusy('pdf'); setError(null);
    try {
      // PDF vectoriel : on replanifie avec les métriques jsPDF pour un texte identique au rendu.
      const { jsPDF } = await import('jspdf');
      const probe = new jsPDF({ unit: 'pt', format: 'a4' });
      const pdfPages = planCvPages(model, createCvPdfMeasure(probe));
      const blob = await renderCvPdfToBlob(pdfPages);
      const delivered = await deliverRhDocument(blob, \`\${fileNameBase}.pdf\`);
      setLink(delivered);
    } catch { setError('Export PDF impossible. Réessayez.'); }
    finally { setBusy(null); }
  }`;
const next = `  async function buildPdfBlob(): Promise<Blob> {
    // PDF vectoriel : on replanifie avec les métriques jsPDF pour un texte identique au rendu.
    const { jsPDF } = await import('jspdf');
    const probe = new jsPDF({ unit: 'pt', format: 'a4' });
    const pdfPages = planCvPages(model, createCvPdfMeasure(probe));
    return renderCvPdfToBlob(pdfPages);
  }

  async function exportPdf() {
    setBusy('pdf'); setError(null);
    try {
      const blob = await buildPdfBlob();
      const delivered = await deliverRhDocument(blob, \`\${fileNameBase}.pdf\`);
      setLink(delivered);
    } catch { setError('Export PDF impossible. Réessayez.'); }
    finally { setBusy(null); }
  }

  async function printCv() {
    setBusy('pdf'); setError(null);
    try {
      const blob = await buildPdfBlob();
      const url = URL.createObjectURL(blob);
      const frame = document.createElement('iframe');
      frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1px;height:1px;border:0';
      frame.onload = () => {
        try { frame.contentWindow?.focus(); frame.contentWindow?.print(); }
        catch { window.open(url, '_blank', 'noopener'); }
      };
      frame.src = url;
      document.body.appendChild(frame);
      // Laisser le dialogue d'impression utiliser le PDF avant de libérer l'URL.
      window.setTimeout(() => { URL.revokeObjectURL(url); frame.remove(); }, 60_000);
    } catch { setError('Impression impossible. Utilisez « PDF vectoriel ».'); }
    finally { setBusy(null); }
  }`;
if (!text.includes(old)) { console.log('MISS_EXPORT'); process.exit(1); }
text = text.replace(old, next);
text = text.replace('<button type="button" onClick={() => window.print()}', '<button type="button" onClick={() => void printCv()}');
fs.writeFileSync(file, text, 'utf8');
console.log('OK');
