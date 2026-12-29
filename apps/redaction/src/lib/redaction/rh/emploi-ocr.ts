import 'server-only';
import os from 'node:os';
import path from 'node:path';

function cleanOcrText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/[^\S\n]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length >= 2)
    .join('\n')
    .trim();
}

export async function ocrOfferImages(
  images: Array<{ mimeType: string; bytes: Buffer }>,
  options: { maxPages?: number } = {},
): Promise<string> {
  const maxPages = Math.min(8, Math.max(1, options.maxPages ?? 6));
  const candidates = images
    .filter((img) => img?.bytes?.byteLength && img.mimeType.startsWith('image/'))
    .slice(0, maxPages);

  if (candidates.length === 0) return '';

  const [{ createWorker }, sharp] = await Promise.all([
    import('tesseract.js'),
    import('sharp').then((m) => m.default ?? m).catch(() => null),
  ]);
  const cachePath = path.join(os.tmpdir(), 'wab-tesseract-cache');

  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  try {
    worker = await createWorker(['fra', 'eng'], 1, {
      cachePath,
      logger: () => undefined,
    });

    const pages: string[] = [];
    for (let idx = 0; idx < candidates.length; idx += 1) {
      const img = candidates[idx];
      try {
        let inputBuffer: Buffer = img.bytes;
        if (typeof sharp === 'function') {
          try {
            inputBuffer = await sharp(img.bytes)
              .rotate()
              .resize({ width: 1800, withoutEnlargement: true })
              .grayscale()
              .normalise()
              .sharpen()
              .png()
              .toBuffer();
          } catch {
            inputBuffer = img.bytes;
          }
        }

        const res = await worker.recognize(inputBuffer);
        const text = cleanOcrText(res?.data?.text || '');
        if (text.length >= 20) {
          pages.push(
            candidates.length > 1 ? `--- Page ${idx + 1} ---\n${text}` : text,
          );
        }
      } catch {
        // Ignorer une page illisible et continuer sur les suivantes.
      }
    }

    return pages.join('\n\n').slice(0, 18_000).trim();
  } catch (error) {
    console.error('[emploi-ocr]', error instanceof Error ? error.message : error);
    return '';
  } finally {
    if (worker) {
      await worker.terminate().catch(() => undefined);
    }
  }
}
