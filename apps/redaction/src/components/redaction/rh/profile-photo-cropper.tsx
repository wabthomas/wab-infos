'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, Upload, X } from 'lucide-react';
import { drawCroppedPhoto, photoPlacement, type PhotoCrop } from '@/lib/redaction/rh/service-card-export';

const PREVIEW_SIZE = 240;
const EXPORT_SIZE = 512;
const clamp = (value: number) => Math.max(-1, Math.min(1, value));

export function ProfilePhotoCropper({
  initialSrc,
  onUploaded,
  onClose,
}: {
  initialSrc: string;
  onUploaded: (photoDataUrl: string) => void;
  onClose: () => void;
}) {
  const [source, setSource] = useState(initialSrc);
  const [crop, setCrop] = useState<PhotoCrop>({ zoom: 1, x: 0, y: 0 });
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const drag = useRef<{ x: number; y: number; crop: PhotoCrop } | null>(null);

  useEffect(() => {
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (active) {
        setImage(img);
        setError('');
      }
    };
    img.onerror = () => {
      if (active) {
        setImage(null);
        setError('Image illisible. Sélectionnez un fichier JPG, PNG ou WebP.');
      }
    };
    img.src = source;
    return () => {
      active = false;
    };
  }, [source]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE);
    ctx.save();
    ctx.beginPath();
    ctx.arc(PREVIEW_SIZE / 2, PREVIEW_SIZE / 2, PREVIEW_SIZE / 2 - 8, 0, Math.PI * 2);
    ctx.clip();
    if (image) {
      drawCroppedPhoto(ctx, image, 8, 8, PREVIEW_SIZE - 16, PREVIEW_SIZE - 16, crop);
    }
    ctx.restore();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(PREVIEW_SIZE / 2, PREVIEW_SIZE / 2, PREVIEW_SIZE / 2 - 8, 0, Math.PI * 2);
    ctx.stroke();
  }, [crop, image]);

  function onSelectFile(file: File | undefined) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5_000_000) {
      setError('Choisissez une image JPG, PNG ou WebP (5 Mo maximum).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSource(reader.result);
        setCrop({ zoom: 1, x: 0, y: 0 });
        setError('');
      }
    };
    reader.readAsDataURL(file);
  }

  async function applyAndUpload() {
    if (!image || saving) return;
    setSaving(true);
    setError('');
    try {
      const out = document.createElement('canvas');
      out.width = EXPORT_SIZE;
      out.height = EXPORT_SIZE;
      const ctx = out.getContext('2d');
      if (!ctx) throw new Error('Éditeur graphique indisponible.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, EXPORT_SIZE, EXPORT_SIZE);
      drawCroppedPhoto(ctx, image, 0, 0, EXPORT_SIZE, EXPORT_SIZE, crop);

      const blob = await new Promise<Blob | null>((resolve) =>
        out.toBlob((res) => resolve(res), 'image/jpeg', 0.9),
      );
      if (!blob) throw new Error('Compression de l’image impossible.');
      if (blob.size > 2_000_000) throw new Error('Image trop volumineuse après recadrage.');

      const form = new FormData();
      form.append('photo', new File([blob], 'avatar.jpg', { type: 'image/jpeg' }));
      const { fetchRedaction } = await import('@/lib/redaction/public-path');
      const res = await fetchRedaction('/api/redaction/rh/mon-espace/fiche/photo', {
        method: 'POST',
        body: form,
      });
      const body = (await res.json().catch(() => ({}))) as { photo?: string; error?: string };
      if (!res.ok || !body.photo) {
        throw new Error(body.error || 'Enregistrement de la photo impossible.');
      }
      onUploaded(body.photo);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Recadrer la photo de profil"
      className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div className="w-full max-w-sm rounded-3xl border border-border bg-card p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold">Photo de profil</h3>
            <p className="text-xs text-muted-foreground">Déplacez et zoomez pour ajuster le cadrage.</p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Fermer"
            className="grid h-9 w-9 place-items-center rounded-full hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <canvas
          ref={canvasRef}
          width={PREVIEW_SIZE}
          height={PREVIEW_SIZE}
          className="mx-auto block h-60 w-60 max-w-full cursor-grab touch-none rounded-2xl shadow-inner active:cursor-grabbing"
          onPointerDown={(event) => {
            drag.current = { x: event.clientX, y: event.clientY, crop };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (!drag.current || !image) return;
            const { x, y, crop: origin } = drag.current;
            const inner = PREVIEW_SIZE - 16;
            const placement = photoPlacement(image.naturalWidth, image.naturalHeight, inner, inner, origin);
            const h = (placement.width - inner) / 2;
            const v = (placement.height - inner) / 2;
            setCrop({
              ...origin,
              x: h > 0 ? clamp(origin.x + (event.clientX - x) / h) : 0,
              y: v > 0 ? clamp(origin.y + (event.clientY - y) / v) : 0,
            });
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
        />

        <div className="mt-4 space-y-2.5">
          {([
            ['Zoom', 'zoom', 1, 3, 0.05],
            ['Horizontal', 'x', -1, 1, 0.02],
            ['Vertical', 'y', -1, 1, 0.02],
          ] as const).map(([label, key, min, max, step]) => (
            <label key={key} className="flex items-center gap-3 text-xs font-semibold">
              <span className="w-20 shrink-0 text-muted-foreground">{label}</span>
              <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={crop[key]}
                onChange={(event) =>
                  setCrop((current) => ({ ...current, [key]: Number(event.target.value) }))
                }
                className="min-w-0 flex-1 accent-primary"
              />
              <span className="w-9 text-right tabular-nums text-muted-foreground">
                {key === 'zoom' ? `${Math.round(crop.zoom * 100)}%` : Math.round(crop[key] * 100)}
              </span>
            </label>
          ))}
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-red-500/10 p-2.5 text-xs text-red-700 dark:text-red-300">
            {error}
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(event) => {
              onSelectFile(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-semibold hover:bg-muted"
          >
            <Upload className="h-3.5 w-3.5" /> Autre fichier
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-xl border border-border px-3 py-2 text-xs font-semibold hover:bg-muted"
            >
              Annuler
            </button>
            <button
              type="button"
              disabled={!image || saving}
              onClick={() => void applyAndUpload()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Enregistrer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
