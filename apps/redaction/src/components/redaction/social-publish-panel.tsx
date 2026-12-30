'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Film,
  Loader2,
  Newspaper,
  RefreshCw,
  Send,
} from 'lucide-react';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { readApiJsonResponse } from '@/lib/redaction/api-response';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';

interface PlatformHealth {
  ok: boolean;
  configured: boolean;
  pageId?: string;
  pageName?: string;
  channelJid?: string;
  channelName?: string;
  username?: string;
  error?: string;
}

interface SocialStatusPayload {
  health: {
    ok: boolean;
    enabled?: boolean;
    sendOnPublish?: boolean;
    sendOnYoutube?: boolean;
    youtubeClip?: {
      enabled: boolean;
      available: boolean;
      startSec: number;
      durationSec: number;
    };
    facebook?: PlatformHealth;
    whatsapp?: PlatformHealth;
    x?: PlatformHealth;
    error?: string;
  };
  videos: {
    videoId: string;
    title: string;
    publishedAt: string;
    thumbnailUrl: string;
    youtubeUrl: string;
    facebookPostedAt: string | null;
    whatsappPostedAt: string | null;
  }[];
  articles: {
    documentId: string;
    title: string;
    slug: string;
    publishedAt: string | null;
    facebookPostedAt: string | null;
    xPostedAt: string | null;
    whatsappPostedAt: string | null;
  }[];
}

interface PublishVideoResult {
  ok?: boolean;
  skipped?: boolean;
  reason?: string;
  processed?: {
    youtubeId: string;
    title: string;
    skipped?: boolean;
    reason?: string;
    facebook?: {
      ok: boolean;
      mode?: string;
      videoId?: string;
      postId?: string;
      clipFallbackReason?: string;
      error?: string;
      skipped?: boolean;
      reason?: string;
    };
    whatsapp?: { ok: boolean; messageId?: string; error?: string; skipped?: boolean; reason?: string };
  }[];
  error?: string;
}

interface PublishArticleResult {
  ok?: boolean;
  skipped?: boolean;
  reason?: string;
  facebook?: { ok: boolean; postId?: string; error?: string; skipped?: boolean; reason?: string };
  whatsapp?: { ok: boolean; messageId?: string; error?: string; skipped?: boolean; reason?: string };
  x?: { ok: boolean; tweetId?: string; error?: string; skipped?: boolean; reason?: string };
  error?: string;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function StatusPill({
  ok,
  configured = true,
  label,
}: {
  ok: boolean;
  configured?: boolean;
  label: string;
}) {
  if (!configured) {
    return (
      <span className="inline-flex items-center rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
        {label}
      </span>
    );
  }
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
        ok
          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
          : 'bg-destructive/15 text-destructive'
      )}
    >
      {ok ? <CheckCircle2 className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
      {label}
    </span>
  );
}

export function SocialPublishPanel() {
  const { toast } = useToast();
  const [data, setData] = useState<SocialStatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyVideoKey, setBusyVideoKey] = useState<string | null>(null);
  const [busyArticleSlug, setBusyArticleSlug] = useState<string | null>(null);
  const [manualSlug, setManualSlug] = useState('');
  const [lastOutcome, setLastOutcome] = useState<{ ok: boolean; text: string } | null>(null);

  const loadStatus = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setLoadError(null);
    try {
      const res = await fetchRedaction('/api/redaction/social/status', { cache: 'no-store' });
      const payload = await readApiJsonResponse<SocialStatusPayload & { error?: string }>(res);
      if (!res.ok || !payload.health) {
        throw new Error(payload.error || `HTTP ${res.status}`);
      }
      setData(payload);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Chargement impossible');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  async function triggerVideo(videoId?: string, force = true) {
    const key = videoId || '__all__';
    setBusyVideoKey(key);
    setLastOutcome(null);
    try {
      const res = await fetchRedaction('/api/redaction/social/publish-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...(videoId ? { videoId } : {}), force }),
      });
      const result = await readApiJsonResponse<PublishVideoResult>(res);
      if (!res.ok) {
        throw new Error(result.error || `HTTP ${res.status}`);
      }

      if (result.skipped) {
        const msg = `Publication ignorée : ${result.reason ?? 'déjà traitée'}`;
        setLastOutcome({ ok: false, text: msg });
        toast({ title: msg, variant: 'info' });
        return;
      }

      const first = result.processed?.[0];
      if (!first) {
        const msg = 'Aucune nouvelle vidéo à publier.';
        setLastOutcome({ ok: true, text: msg });
        toast({ title: msg, variant: 'info' });
        return;
      }

      const fb = first.facebook;
      if (fb?.ok && !fb.skipped) {
        const modeLabel = fb.mode === 'video_clip' ? 'Extrait vidéo Reel' : 'Lien YouTube';
        const msg = `Facebook OK (${modeLabel}${fb.videoId || fb.postId ? ` · ID ${fb.videoId || fb.postId}` : ''})`;
        setLastOutcome({ ok: true, text: msg });
        toast({ title: msg, variant: 'success' });
      } else if (fb?.error) {
        setLastOutcome({ ok: false, text: `Facebook : ${fb.error}` });
        toast({ title: `Échec Facebook : ${fb.error}`, variant: 'error' });
      } else {
        const reasonText = fb?.reason ?? first.reason ?? 'aucun envoi';
        setLastOutcome({ ok: Boolean(result.ok), text: `Résultat : ${reasonText}` });
        toast({ title: `Résultat : ${reasonText}`, variant: 'info' });
      }
      await loadStatus(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur publication vidéo';
      setLastOutcome({ ok: false, text: msg });
      toast({ title: msg, variant: 'error' });
    } finally {
      setBusyVideoKey(null);
    }
  }

  async function triggerArticle(slug: string, force = true) {
    const cleanSlug = slug.trim().replace(/^https?:\/\/[^/]+\/(?:[^/]+\/)?/, '').replace(/\/$/, '');
    if (!cleanSlug) {
      toast({ title: 'Saisissez un slug d’article valide.', variant: 'error' });
      return;
    }

    setBusyArticleSlug(cleanSlug);
    setLastOutcome(null);
    try {
      const res = await fetchRedaction('/api/redaction/social/publish-article', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: cleanSlug, force }),
      });
      const result = await readApiJsonResponse<PublishArticleResult>(res);
      if (!res.ok) {
        throw new Error(result.error || `HTTP ${res.status}`);
      }

      if (result.skipped) {
        const msg = `Article ignoré : ${result.reason ?? 'déjà publié'}`;
        setLastOutcome({ ok: false, text: msg });
        toast({ title: msg, variant: 'info' });
        return;
      }

      if (result.facebook?.ok && !result.facebook.skipped) {
        const msg = `Article publié sur Facebook (${result.facebook.postId || cleanSlug})`;
        setLastOutcome({ ok: true, text: msg });
        toast({ title: msg, variant: 'success' });
        setManualSlug('');
      } else if (result.facebook?.error) {
        setLastOutcome({ ok: false, text: `Facebook : ${result.facebook.error}` });
        toast({ title: `Échec Facebook : ${result.facebook.error}`, variant: 'error' });
      } else {
        const msg = result.facebook?.reason || result.reason || 'Traitement terminé';
        setLastOutcome({ ok: Boolean(result.ok), text: msg });
        toast({ title: msg, variant: 'info' });
      }
      await loadStatus(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur publication article';
      setLastOutcome({ ok: false, text: msg });
      toast({ title: msg, variant: 'error' });
    } finally {
      setBusyArticleSlug(null);
    }
  }

  const fbHealth = data?.health?.facebook;
  const waHealth = data?.health?.whatsapp;
  const xHealth = data?.health?.x;
  const clipHealth = data?.health?.youtubeClip;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-foreground">
              Publication automatique (Facebook, WhatsApp, X)
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Vérifiez l’état des connexions et relancez manuellement une vidéo YouTube ou un article si
              l’envoi auto s’était arrêté.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus()}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-background px-3 text-xs font-semibold text-foreground transition hover:bg-muted disabled:opacity-50"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            Actualiser
          </button>
        </div>

        {loadError ? (
          <div className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {loadError}
          </div>
        ) : null}

        {lastOutcome ? (
          <div
            className={cn(
              'mt-3 rounded-xl border px-3 py-2 text-xs font-medium',
              lastOutcome.ok
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                : 'border-destructive/30 bg-destructive/10 text-destructive'
            )}
          >
            {lastOutcome.text}
          </div>
        ) : null}

        {busyVideoKey ? (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-primary/25 bg-primary/10 px-3 py-2 text-xs text-primary">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
            <span>Découpe de l’extrait vidéo et envoi vers Facebook en cours… (30 à 90 s)</span>
          </div>
        ) : null}

        {data?.health ? (
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-border/80 bg-muted/25 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">Facebook</span>
                <StatusPill
                  ok={Boolean(fbHealth?.ok)}
                  configured={Boolean(fbHealth?.configured)}
                  label={
                    fbHealth?.ok
                      ? 'Connecté'
                      : fbHealth?.configured
                        ? 'Token invalide'
                        : 'Non configuré'
                  }
                />
              </div>
              <p className="mt-1.5 truncate text-[11px] text-muted-foreground">
                {fbHealth?.ok
                  ? `${fbHealth.pageName || 'Page'} (${fbHealth.pageId || '—'})`
                  : fbHealth?.error || 'FACEBOOK_PAGE_ACCESS_TOKEN requis'}
              </p>
            </div>

            <div className="rounded-xl border border-border/80 bg-muted/25 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">Chaîne WhatsApp</span>
                <StatusPill
                  ok={Boolean(waHealth?.ok)}
                  configured={Boolean(waHealth?.configured)}
                  label={
                    waHealth?.ok
                      ? 'Connecté'
                      : waHealth?.configured
                        ? 'Erreur'
                        : 'Non configuré'
                  }
                />
              </div>
              <p className="mt-1.5 truncate text-[11px] text-muted-foreground">
                {waHealth?.ok
                  ? waHealth.channelName || waHealth.channelJid
                  : waHealth?.error || 'WHAPI_API_TOKEN requis'}
              </p>
            </div>

            <div className="rounded-xl border border-border/80 bg-muted/25 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">X (Twitter)</span>
                <StatusPill
                  ok={Boolean(xHealth?.ok)}
                  configured={Boolean(xHealth?.configured)}
                  label={xHealth?.ok ? 'Connecté' : xHealth?.configured ? 'Erreur' : 'Non configuré'}
                />
              </div>
              <p className="mt-1.5 truncate text-[11px] text-muted-foreground">
                {xHealth?.ok ? `@${xHealth.username || 'compte'}` : 'Clés OAuth X non définies'}
              </p>
            </div>

            <div className="rounded-xl border border-border/80 bg-muted/25 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">Extrait YouTube</span>
                <StatusPill
                  ok={Boolean(clipHealth?.enabled && clipHealth?.available)}
                  label={clipHealth?.available ? `${clipHealth.durationSec}s prêt` : 'Lien seul'}
                />
              </div>
              <p className="mt-1.5 truncate text-[11px] text-muted-foreground">
                {data.health.sendOnYoutube ? 'Envoi auto YouTube actif' : 'Envoi auto YouTube coupé'}
              </p>
            </div>
          </div>
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Film className="h-4 w-4 text-primary" />
              <h4 className="text-sm font-bold text-foreground">Vidéos YouTube (Wab-infos TV)</h4>
            </div>
            <button
              type="button"
              onClick={() => void triggerVideo(undefined, false)}
              disabled={busyVideoKey !== null}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
            >
              {busyVideoKey === '__all__' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              Publier les nouvelles
            </button>
          </div>

          <div className="mt-3 divide-y divide-border/70">
            {loading && !data ? (
              <p className="py-6 text-center text-xs text-muted-foreground">Chargement…</p>
            ) : (data?.videos ?? []).length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Aucune vidéo récente trouvée sur le flux YouTube.
              </p>
            ) : (
              data?.videos.map((video) => {
                const isBusy = busyVideoKey === video.videoId;
                const posted = Boolean(video.facebookPostedAt);
                return (
                  <div key={video.videoId} className="flex items-start gap-3 py-3 first:pt-1 last:pb-0">
                    <img
                      src={video.thumbnailUrl}
                      alt=""
                      className="h-12 w-20 shrink-0 rounded-lg border border-border object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-xs font-semibold text-foreground">
                        {video.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span>{formatDateTime(video.publishedAt)}</span>
                        <span>·</span>
                        <span
                          className={cn(
                            'font-semibold',
                            posted
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          )}
                        >
                          {posted ? `FB ${formatDateTime(video.facebookPostedAt)}` : 'Non publiée FB'}
                        </span>
                        <a
                          href={video.youtubeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-0.5 text-primary hover:underline"
                        >
                          YT <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void triggerVideo(video.videoId, true)}
                      disabled={busyVideoKey !== null}
                      className={cn(
                        'shrink-0 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition disabled:opacity-50',
                        posted
                          ? 'border-border bg-background text-foreground hover:bg-muted'
                          : 'border-primary/30 bg-primary/10 text-primary hover:bg-primary/20'
                      )}
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : posted ? (
                        'Republier'
                      ) : (
                        'Publier FB'
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="flex items-center gap-2">
            <Newspaper className="h-4 w-4 text-primary" />
            <h4 className="text-sm font-bold text-foreground">Articles récents publiés</h4>
          </div>

          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void triggerArticle(manualSlug, true);
            }}
          >
            <input
              type="text"
              value={manualSlug}
              onChange={(e) => setManualSlug(e.target.value)}
              placeholder="Slug ou URL d’un article manqué…"
              className="h-9 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-xs outline-none focus:border-primary"
            />
            <button
              type="submit"
              disabled={busyArticleSlug !== null || !manualSlug.trim()}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Publier
            </button>
          </form>

          <div className="mt-3 divide-y divide-border/70">
            {loading && !data ? (
              <p className="py-6 text-center text-xs text-muted-foreground">Chargement…</p>
            ) : (data?.articles ?? []).length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Aucun article publié récent.
              </p>
            ) : (
              data?.articles.map((article) => {
                const isBusy = busyArticleSlug === article.slug;
                const posted = Boolean(article.facebookPostedAt);
                return (
                  <div
                    key={article.documentId}
                    className="flex items-center gap-3 py-2.5 first:pt-1 last:pb-0"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-1 text-xs font-semibold text-foreground">
                        {article.title}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span>{formatDateTime(article.publishedAt)}</span>
                        <span>·</span>
                        <span
                          className={cn(
                            'font-semibold',
                            posted
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          )}
                        >
                          {posted
                            ? `FB ${formatDateTime(article.facebookPostedAt)}`
                            : 'Non publié FB'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void triggerArticle(article.slug, true)}
                      disabled={busyArticleSlug !== null}
                      className={cn(
                        'shrink-0 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition disabled:opacity-50',
                        posted
                          ? 'border-border bg-background text-foreground hover:bg-muted'
                          : 'border-primary/30 bg-primary/10 text-primary hover:bg-primary/20'
                      )}
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : posted ? (
                        'Republier'
                      ) : (
                        'Publier'
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
