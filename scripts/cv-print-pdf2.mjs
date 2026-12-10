import fs from 'node:fs';
const file = 'apps/redaction/src/components/redaction/rh/cv-preview.tsx';
const eol = fs.readFileSync(file, 'utf8').includes('\r\n') ? '\r\n' : '\n';
const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
const start = lines.findIndex(line => line.trim() === 'async function exportPdf() {');
let end = start;
while (end < lines.length && lines[end].trim() !== '}') end += 1;
if (start < 0 || end >= lines.length) { console.log('MISS'); process.exit(1); }
const block = `  async function buildPdfBlob(): Promise<Blob> {
    const { jsPDF } = await import('jspdf');
    const probe = new jsPDF({ unit: 'pt', format: 'a4' });
    const pdfPages = planCvPages(model, createCvPdfMeasure(probe));
    return renderCvPdfToBlob(pdfPages);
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
      window.setTimeout(() => { URL.revokeObjectURL(url); frame.remove(); }, 60_000);
    } catch { setError('Impression impossible. Utilisez « PDF vectoriel ».'); }
    finally { setBusy(null); }
  }

  async function exportPdf() {
    setBusy('pdf'); setError(null);
    try {
      const blob = await buildPdfBlob();
      const delivered = await deliverRhDocument(blob, \`\${fileNameBase}.pdf\`);
      setLink(delivered);
    } catch { setError('Export PDF impossible. Réessayez.'); }
    finally { setBusy(null); }
  }`.split('\n');
lines.splice(start, end - start + 1, ...block);
const printLine = lines.findIndex(line => line.includes('onClick={() => window.print()}'));
if (printLine >= 0) lines[printLine] = lines[printLine].replace('onClick={() => window.print()}', 'onClick={() => void printCv()}');
fs.writeFileSync(file, lines.join(eol), 'utf8');
console.log('OK');
