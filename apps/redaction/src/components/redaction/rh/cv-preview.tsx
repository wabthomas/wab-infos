'use client';

/**
 * Module CV — aperçu A4. Deux rendus, un seul moteur de mise en page (cv-layout) :
 * - aperçu écran : Canvas (rapide, interactif, zoom) ;
 * - export PNG 300 dpi : rendu Canvas haute densité, une image par page, via deliverRhDocument ;
 * - export PDF vectoriel : rendu jsPDF (texte sélectionnable, liens cliquables).
 * La pagination est calculée une fois (planCvPages) puis affichée : la page 1 du PDF est celle-ci.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Image as ImageIcon, Loader2, Printer, ZoomIn, ZoomOut } from 'lucide-react';
import { planCvPages, type CvPage, type CvTextStyle } from '@/lib/redaction/rh/cv-layout';
import { createCvPdfMeasure, renderCvPdfToBlob } from '@/lib/redaction/rh/cv-pdf';
import { renderCvPagesToCanvas, CV_PNG_SCALE } from '@/lib/redaction/rh/cv-render';
import { deliverRhDocument } from '@/lib/redaction/rh/browser-document';
import { cvFileNameBase, type CvRenderModel } from '@/lib/redaction/rh/cv-file-names';
import { RhStatusPill } from '@/components/redaction/rh/rh-mobile-kit';

export interface CvPreviewProps {
  model: CvRenderModel;
  /** Libellé d'export : fichier PNG « CV-Prénom-Nom-p1.png » pour un document validé. */
  fileNameBase: string;
  /** Boutons d'export masqués côté RH pour un brouillon jamais visible ; le PNG d'un document libre est filigrané. */
  allowExport?: { pdf: boolean; png: boolean };
  statusBadge?: { label: string; tone: 'amber' | 'green' | 'red' | 'slate' | 'sky' } | null;
  className?: string;
}

export function CvPreview({ model, fileNameBase, allowExport = { pdf: true, png: true }, statusBadge, className = '' }: CvPreviewProps) {
  const canvasHost = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<HTMLCanvasElement[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [zoom, setZoom] = useState<'fit' | number>('fit');
  const [busy, setBusy] = useState<null | 'pdf' | 'png'>(null);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);

  // Une seule mesure de texte : les métriques Canvas servent au plan commun (PDF : même plan, measure jsPDF à l'export).
  const measure = useCallback((text: string, style: CvTextStyle) => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return text.length * style.size * 0.55;
    ctx.font = `${style.italic ? 'italic ' : ''}${style.bold ? 'bold ' : ''}${style.size}px ${style.font === 'serif' ? 'Georgia, "Times New Roman", serif' : 'Arial, Helvetica, sans-serif'}`;
    return ctx.measureText(text).width;
  }, []);

  const planned: CvPage[] = useMemo(() => planCvPages(model, measure), [model, measure]);

  // Rendu Canvas des pages affichées (échantillonnage écran : 2× pour la netteté du zoom).
  useEffect(() => {
    let cancelled = false;
    setPages([]);
    renderCvPagesToCanvas(planned, 2).then((rendered) => { if (!cancelled) setPages(rendered); }).catch(() => { if (!cancelled) setError('Aperçu indisponible.'); });
    return () => { cancelled = true; };
  }, [planned]);

  useEffect(() => { setPageIndex((index) => Math.min(index, Math.max(0, planned.length - 1))); }, [planned.length]);

  const canvasWidth = pages[pageIndex]?.width ?? 595;
  const canvasScale = zoom === 'fit' ? null : zoom;

  async function buildPdfBlob(): Promise<Blob> {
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
      const delivered = await deliverRhDocument(blob, `${fileNameBase}.pdf`);
      setLink(delivered);
    } catch { setError('Export PDF impossible. Réessayez.'); }
    finally { setBusy(null); }
  }

  async function exportPng() {
    setBusy('png'); setError(null);
    try {
      const canvases = await renderCvPagesToCanvas(planned, CV_PNG_SCALE); // 300 dpi : 2480 × 3508 px
      for (let index = 0; index < canvases.length; index += 1) {
        const blob = await new Promise<Blob | null>((resolve) => canvases[index].toBlob(resolve, 'image/png'));
        if (!blob) continue;
        const name = canvases.length === 1 ? `${fileNameBase}.png` : `${fileNameBase}-p${index + 1}.png`;
        await deliverRhDocument(blob, name);
      }
      setLink(canvases.length === 1 ? 'PNG exporté.' : `${canvases.length} images PNG exportées.`);
    } catch { setError('Export PNG impossible. Réessayez.'); }
    finally { setBusy(null); }
  }

  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      <div className="flex flex-wrap items-center gap-2">
        <RhStatusPill tone={statusBadge?.tone ?? 'slate'}>{statusBadge?.label ?? 'Aperçu'}</RhStatusPill>
        <span className="text-xs text-muted-foreground">{planned.length} page{planned.length > 1 ? 's' : ''} A4</span>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" aria-label="Dézoomer" disabled={zoom === 'fit' || typeof zoom !== 'number' || zoom <= 0.6}
            onClick={() => setZoom((value) => (typeof value === 'number' ? Math.max(0.6, value - 0.2) : 1))}
            className="rounded-lg border border-border p-1.5 disabled:opacity-40"><ZoomOut className="h-4 w-4" /></button>
          <button type="button" onClick={() => setZoom('fit')} className="rounded-lg border border-border px-2 py-1 text-xs">{zoom === 'fit' ? 'Ajuster' : `${Math.round(zoom * 100)} %`}</button>
          <button type="button" aria-label="Zoomer" disabled={typeof zoom === 'number' && zoom >= 2.4}
            onClick={() => setZoom((value) => (typeof value === 'number' ? Math.min(2.4, value + 0.2) : 1.2))}
            className="rounded-lg border border-border p-1.5 disabled:opacity-40"><ZoomIn className="h-4 w-4" /></button>
        </div>
      </div>

      <div ref={canvasHost} className="overflow-auto rounded-xl border border-border bg-muted/40 p-3" style={{ maxHeight: '72vh' }}>
        <div className="mx-auto shadow-md" style={{ width: canvasScale ? canvasWidth * canvasScale : 'min(100%, 595px)' }}>
          <canvas ref={(node) => {
            if (!node) return;
            const source = pages[pageIndex];
            const ctx = node.getContext('2d');
            if (!source || !ctx) { ctx?.clearRect(0, 0, node.width, node.height); return; }
            // Le Canvas source est en pixels de page × 2 ; le canevas affiché redimensionne sans redessiner le plan.
            node.width = Math.round(source.width * (canvasScale ?? 1));
            node.height = Math.round(source.height * (canvasScale ?? 1));
            ctx.drawImage(source, 0, 0, node.width, node.height);
          }} className="block h-auto w-full" role="img" aria-label={`Aperçu page ${pageIndex + 1} sur ${planned.length}`} />
          {planned.length > 1 && <div className="flex items-center justify-center gap-2 bg-card py-2 text-xs">
            <button type="button" aria-label="Page précédente" disabled={pageIndex === 0} onClick={() => setPageIndex((index) => Math.max(0, index - 1))} className="rounded-lg border border-border p-1 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
            <span>{pageIndex + 1} / {planned.length}</span>
            <button type="button" aria-label="Page suivante" disabled={pageIndex >= planned.length - 1} onClick={() => setPageIndex((index) => Math.min(planned.length - 1, index + 1))} className="rounded-lg border border-border p-1 disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
          </div>}
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-2 text-xs text-red-900">{error}</p>}
      {link && <p className="text-xs text-muted-foreground">{link}</p>}

      <div className="flex flex-wrap gap-2">
        {allowExport.pdf && <button type="button" disabled={busy !== null || planned.length === 0} onClick={exportPdf}
          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
          {busy === 'pdf' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} PDF vectoriel</button>}
        {allowExport.png && <button type="button" disabled={busy !== null || planned.length === 0} onClick={exportPng}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold disabled:opacity-50">
          {busy === 'png' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />} PNG 300 dpi{planned.length > 1 ? ` (${planned.length} images)` : ''}</button>}
        <button type="button" onClick={() => void printCv()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold">
          <Printer className="h-4 w-4" /> Imprimer</button>
      </div>
    </div>
  );
}

export { cvFileNameBase };