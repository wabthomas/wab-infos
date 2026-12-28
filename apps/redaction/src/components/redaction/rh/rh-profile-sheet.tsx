'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  AtSign,
  Briefcase,
  Camera,
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  Info,
  Languages,
  Loader2,
  Mail,
  MapPin,
  PenLine,
  Phone,
  Save,
  Share2,
  ShieldCheck,
  Sparkles,
  X,
  ZoomIn,
} from 'lucide-react';
import { FlaticonSocialIcon, FlaticonWhatsAppIcon } from '@/components/ui/flaticon-social';
import { useToast } from '@/components/ui/toast';
import { fetchRedaction } from '@/lib/redaction/public-path';
import { useBackLayer } from '@/lib/redaction/rh/back-navigation';
import type { CoverPreset, ProfileSocialLinks, RhProfileDetails } from '@/lib/redaction/rh/account-menu';

const COVER_STYLES: Record<CoverPreset, { label: string; className: string }> = {
  wab: { label: 'WAB Charte', className: 'bg-gradient-to-br from-[#c41e3a] via-[#9e172e] to-[#1d3557]' },
  ocean: { label: 'Océan', className: 'bg-gradient-to-br from-sky-600 via-blue-700 to-slate-900' },
  emerald: { label: 'Émeraude', className: 'bg-gradient-to-br from-emerald-600 via-teal-700 to-slate-900' },
  sunset: { label: 'Ambre', className: 'bg-gradient-to-br from-amber-500 via-rose-600 to-purple-900' },
  slate: { label: 'Sobre', className: 'bg-gradient-to-br from-slate-700 via-slate-800 to-zinc-950' },
};

function initialsOf(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'W'
  );
}

function whatsappHref(value: string): string {
  if (/^https?:\/\//i.test(value)) return value;
  const digits = value.replace(/[^\d]/g, '');
  return digits ? `https://wa.me/${digits}` : '#';
}

function fileToCoverDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Lecture impossible'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Image invalide'));
      img.onload = () => {
        const maxWidth = 1280;
        const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * ratio));
        canvas.height = Math.max(1, Math.round(img.height * ratio));
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas indisponible'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      if (typeof reader.result === 'string') img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function RhProfileSheet({
  open,
  onClose,
  details,
  photo,
  profileHref,
  canEditPhoto,
  onRequestPhotoCrop,
}: {
  open: boolean;
  onClose: () => void;
  details: RhProfileDetails;
  photo: string | null;
  profileHref: string | null;
  canEditPhoto: boolean;
  onRequestPhotoCrop: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const coverInputRef = useRef<HTMLInputElement>(null);
  const [entered, setEntered] = useState(false);
  const [photoZoomed, setPhotoZoomed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const [fullName, setFullName] = useState(details.fullName);
  const [username, setUsername] = useState(details.username);
  const [bioInfo, setBioInfo] = useState(details.bioInfo);
  const [phone, setPhone] = useState(details.phone);
  const [coverPreset, setCoverPreset] = useState<CoverPreset>(details.coverPreset);
  const [coverDataUrl, setCoverDataUrl] = useState<string | null>(details.coverDataUrl);
  const [coverChanged, setCoverChanged] = useState(false);
  const [socialLinks, setSocialLinks] = useState<ProfileSocialLinks>(details.socialLinks);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useBackLayer(open, () => {
    if (photoZoomed) setPhotoZoomed(false);
    else if (editing) setEditing(false);
    else onClose();
  });

  useEffect(() => {
    if (!open) {
      setEntered(false);
      setPhotoZoomed(false);
      setEditing(false);
      delete document.documentElement.dataset.profileSheetOpen;
      return;
    }
    document.documentElement.dataset.profileSheetOpen = 'true';
    const frame = window.requestAnimationFrame(() => setEntered(true));
    return () => {
      window.cancelAnimationFrame(frame);
      delete document.documentElement.dataset.profileSheetOpen;
    };
  }, [open]);

  useEffect(() => {
    setFullName(details.fullName);
    setUsername(details.username);
    setBioInfo(details.bioInfo);
    setPhone(details.phone);
    setCoverPreset(details.coverPreset);
    setCoverDataUrl(details.coverDataUrl);
    setCoverChanged(false);
    setSocialLinks(details.socialLinks);
  }, [details]);

  if (!open || !mounted) return null;

  function copyValue(key: string, label: string, value: string) {
    if (!value) return;
    void navigator.clipboard.writeText(value);
    setCopiedField(key);
    toast.success(`${label} copié`, value);
    window.setTimeout(() => setCopiedField(null), 1800);
  }

  async function onCoverFile(file: File | undefined) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 6_000_000) {
      toast.error('Image invalide', 'Choisissez une image JPG, PNG ou WebP (6 Mo max).');
      return;
    }
    try {
      const optimized = await fileToCoverDataUrl(file);
      setCoverDataUrl(optimized);
      setCoverChanged(true);
      if (!editing) {
        const response = await fetchRedaction('/api/redaction/rh/mon-espace/profil', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username,
            bioInfo,
            phone,
            coverPreset,
            coverDataUrl: optimized,
            socialLinks,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Enregistrement impossible.');
        setCoverChanged(false);
        toast.success('Couverture mise à jour');
        router.refresh();
      }
    } catch (error) {
      toast.error('Erreur image', error instanceof Error ? error.message : undefined);
    }
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const response = await fetchRedaction('/api/redaction/rh/mon-espace/profil', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: fullName,
          username,
          bioInfo,
          phone,
          coverPreset,
          coverDataUrl: coverChanged ? (coverDataUrl ?? '') : undefined,
          socialLinks,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Enregistrement impossible.');
      toast.success('Profil mis à jour');
      setEditing(false);
      setCoverChanged(false);
      router.refresh();
    } catch (error) {
      toast.error('Enregistrement impossible', error instanceof Error ? error.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  const socialItems = [
    socialLinks.whatsapp ? { key: 'whatsapp', label: 'WhatsApp', value: socialLinks.whatsapp, href: whatsappHref(socialLinks.whatsapp), tone: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' } : null,
    socialLinks.linkedin ? { key: 'linkedin', label: 'LinkedIn', value: socialLinks.linkedin, href: socialLinks.linkedin, tone: 'bg-blue-500/10 text-blue-700 dark:text-blue-300' } : null,
    socialLinks.twitter ? { key: 'twitter', label: 'X / Twitter', value: socialLinks.twitter, href: socialLinks.twitter, tone: 'bg-slate-500/10 text-slate-700 dark:text-slate-300' } : null,
    socialLinks.facebook ? { key: 'facebook', label: 'Facebook', value: socialLinks.facebook, href: socialLinks.facebook, tone: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300' } : null,
    socialLinks.instagram ? { key: 'instagram', label: 'Instagram', value: socialLinks.instagram, href: socialLinks.instagram, tone: 'bg-rose-500/10 text-rose-700 dark:text-rose-300' } : null,
    socialLinks.website ? { key: 'website', label: 'Site web', value: socialLinks.website, href: socialLinks.website, tone: 'bg-teal-500/10 text-teal-700 dark:text-teal-300' } : null,
  ].filter((item): item is NonNullable<typeof item> => Boolean(item));

  const coverClass = COVER_STYLES[coverPreset]?.className ?? COVER_STYLES.wab.className;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Profil de ${details.fullName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !photoZoomed) onClose();
      }}
      className={`fixed inset-0 z-[90] flex flex-col bg-background transition-all duration-300 ease-out md:items-center md:justify-center md:bg-black/55 md:p-6 md:backdrop-blur-sm ${entered ? 'opacity-100 scale-100' : 'opacity-0 scale-[0.96]'}`}
    >
      <div className="flex h-full w-full flex-col bg-background md:h-auto md:max-h-[88dvh] md:w-full md:max-w-2xl md:overflow-hidden md:rounded-3xl md:border md:border-border md:shadow-2xl">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-background/95 px-3 pb-2.5 pt-[max(0.6rem,env(safe-area-inset-top))] backdrop-blur md:pt-3">
        <button
          type="button"
          onClick={() => (editing ? setEditing(false) : onClose())}
          aria-label="Retour"
          className="grid h-10 w-10 place-items-center rounded-full text-foreground transition hover:bg-muted"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h2 className="font-display text-base font-bold text-foreground">
          {editing ? 'Modifier le profil' : 'Profil'}
        </h2>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-semibold text-foreground transition hover:bg-muted"
        >
          {editing ? <X className="h-3.5 w-3.5" /> : <PenLine className="h-3.5 w-3.5" />}
          {editing ? 'Annuler' : 'Modifier'}
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto pb-12">
        <div className="mx-auto max-w-2xl">
          {/* Cover + Avatar avec effet zoom */}
          <div className="relative">
            <div className={`relative h-44 w-full overflow-hidden sm:h-52 ${coverClass}`}>
              {coverDataUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={coverDataUrl} alt="" className="h-full w-full object-cover" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-black/15" />
              <input
                ref={coverInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  void onCoverFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur transition hover:bg-black/75"
              >
                <Camera className="h-3.5 w-3.5" /> Changer la couverture
              </button>
            </div>

            <div className="-mt-16 flex flex-col items-center px-5 text-center">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    if (photo) setPhotoZoomed(true);
                    else if (canEditPhoto) onRequestPhotoCrop();
                  }}
                  aria-label={photo ? 'Agrandir la photo de profil' : 'Photo de profil'}
                  className={`group relative block rounded-full ring-4 ring-background shadow-xl transition-transform duration-500 ease-out ${entered ? 'scale-100' : 'scale-50'} ${photo ? 'cursor-zoom-in' : ''}`}
                >
                  {photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photo}
                      alt={details.fullName}
                      className="h-32 w-32 rounded-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <span className="flex h-32 w-32 items-center justify-center rounded-full bg-gradient-to-br from-primary to-primary/70 text-3xl font-bold text-primary-foreground">
                      {initialsOf(details.fullName)}
                    </span>
                  )}
                  {photo && (
                    <span className="absolute bottom-1 left-1 grid h-7 w-7 place-items-center rounded-full bg-black/65 text-white opacity-90 shadow">
                      <ZoomIn className="h-3.5 w-3.5" />
                    </span>
                  )}
                </button>
                {canEditPhoto && (
                  <button
                    type="button"
                    onClick={onRequestPhotoCrop}
                    aria-label="Modifier la photo de profil"
                    className="absolute bottom-1 right-1 grid h-9 w-9 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg ring-2 ring-background transition hover:bg-primary/90"
                  >
                    <Camera className="h-4 w-4" />
                  </button>
                )}
              </div>

              <h3 className="mt-3 font-display text-2xl font-bold tracking-tight text-foreground">
                {fullName || details.fullName}
              </h3>
              <div className="mt-1.5 flex flex-wrap items-center justify-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 font-semibold text-primary">
                  <ShieldCheck className="h-3 w-3" /> {details.accountType}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-2.5 py-0.5 font-mono text-muted-foreground">
                  ID : {details.clientId}
                  <button
                    type="button"
                    onClick={() => copyValue('clientId', 'ID utilisateur', details.clientId)}
                    aria-label="Copier l’ID utilisateur"
                    className="ml-0.5 inline-flex items-center text-foreground transition hover:text-primary"
                  >
                    {copiedField === 'clientId' ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  </button>
                </span>
              </div>

              {/* Actions rapides façon WhatsApp */}
              {!editing && (
                <div className="mt-5 grid w-full max-w-md grid-cols-4 gap-2">
                  <a
                    href={phone ? `tel:${phone.replace(/\s+/g, '')}` : '#'}
                    onClick={(e) => {
                      if (!phone) {
                        e.preventDefault();
                        setEditing(true);
                      }
                    }}
                    className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card py-3 text-xs font-semibold text-foreground shadow-sm transition hover:border-primary/40 hover:bg-muted/50"
                  >
                    <Phone className="h-4 w-4 text-primary" />
                    <span>Appeler</span>
                  </a>
                  <a
                    href={socialLinks.whatsapp ? whatsappHref(socialLinks.whatsapp) : phone ? whatsappHref(phone) : '#'}
                    target={socialLinks.whatsapp || phone ? '_blank' : undefined}
                    rel="noopener noreferrer"
                    onClick={(e) => {
                      if (!socialLinks.whatsapp && !phone) {
                        e.preventDefault();
                        setEditing(true);
                      }
                    }}
                    className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card py-3 text-xs font-semibold text-foreground shadow-sm transition hover:border-primary/40 hover:bg-muted/50"
                  >
                    <FlaticonWhatsAppIcon className="text-[17px] text-emerald-600" />
                    <span>WhatsApp</span>
                  </a>
                  <a
                    href={details.email ? `mailto:${details.email}` : '#'}
                    className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card py-3 text-xs font-semibold text-foreground shadow-sm transition hover:border-primary/40 hover:bg-muted/50"
                  >
                    <Mail className="h-4 w-4 text-sky-600" />
                    <span>E-mail</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => copyValue('share', 'ID profil', `@${username || details.clientId} · ${details.fullName}`)}
                    className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card py-3 text-xs font-semibold text-foreground shadow-sm transition hover:border-primary/40 hover:bg-muted/50"
                  >
                    <Share2 className="h-4 w-4 text-violet-600" />
                    <span>Partager</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {editing ? (
            <form onSubmit={(e) => void saveProfile(e)} className="mt-6 space-y-4 px-4">
              <div className="rounded-3xl border border-border bg-card p-4 shadow-sm space-y-4">
                <div>
                  <p className="text-xs font-bold text-muted-foreground mb-2">Thème de couverture</p>
                  <div className="flex flex-wrap gap-2">
                    {(Object.keys(COVER_STYLES) as CoverPreset[]).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setCoverPreset(key);
                          if (coverDataUrl) {
                            setCoverDataUrl(null);
                            setCoverChanged(true);
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${coverPreset === key && !coverDataUrl ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:text-foreground'}`}
                      >
                        <span className={`h-3 w-3 rounded-full ${COVER_STYLES[key].className}`} />
                        {COVER_STYLES[key].label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block text-xs font-semibold text-muted-foreground">
                  Nom complet affiché
                  <input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    maxLength={120}
                    required
                    placeholder="Ex. Thomas Zawadi"
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </label>

                <label className="block text-xs font-semibold text-muted-foreground">
                  Infos / À propos (style WhatsApp)
                  <textarea
                    rows={2}
                    maxLength={280}
                    value={bioInfo}
                    onChange={(e) => setBioInfo(e.target.value)}
                    placeholder="Ex. Journaliste / Disponible sur WAB-INFOS"
                    className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                  />
                </label>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-semibold text-muted-foreground">
                    Nom d’utilisateur
                    <input
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      maxLength={60}
                      placeholder="nom.utilisateur"
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                    />
                  </label>
                  <label className="block text-xs font-semibold text-muted-foreground">
                    Téléphone
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      maxLength={40}
                      placeholder="+243 ..."
                      className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                    />
                  </label>
                </div>
              </div>

              <div className="rounded-3xl border border-border bg-card p-4 shadow-sm space-y-3">
                <p className="text-xs font-bold text-muted-foreground">Réseaux sociaux et liens</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      ['whatsapp', 'WhatsApp (numéro ou lien)', '+243 ...'],
                      ['linkedin', 'LinkedIn', 'https://linkedin.com/in/...'],
                      ['twitter', 'X / Twitter', '@identifiant ou URL'],
                      ['facebook', 'Facebook', 'https://facebook.com/...'],
                      ['instagram', 'Instagram', '@identifiant ou URL'],
                      ['website', 'Site web', 'https://...'],
                    ] as const
                  ).map(([key, label, placeholder]) => (
                    <label key={key} className="block text-xs font-semibold text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <FlaticonSocialIcon platform={key} className="text-sm text-primary" />
                        {label}
                      </span>
                      <input
                        value={socialLinks[key]}
                        onChange={(e) => setSocialLinks((prev) => ({ ...prev, [key]: e.target.value }))}
                        maxLength={240}
                        placeholder={placeholder}
                        className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground shadow-lg disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {saving ? 'Enregistrement…' : 'Enregistrer le profil'}
              </button>
            </form>
          ) : (
            <div className="mt-6 space-y-4 px-4">
              {/* Infos / À propos */}
              <section className="rounded-3xl border border-border bg-card p-4 shadow-sm">
                <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  <Info className="h-3.5 w-3.5 text-primary" /> Infos
                </h4>
                <p className="mt-2 text-sm font-medium leading-relaxed text-foreground">
                  {bioInfo || 'Membre de l’équipe WAB-INFOS'}
                </p>
                {(details.jobTitle || details.team) && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Briefcase className="h-3.5 w-3.5 shrink-0" />
                    {[details.jobTitle, details.team].filter(Boolean).join(' · ')}
                  </p>
                )}
                <p className="mt-1 text-xs text-muted-foreground">
                  Membre depuis {details.memberSinceYear}
                </p>
              </section>

              {/* Coordonnées & identité */}
              <section className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
                <h4 className="border-b border-border/70 px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  Coordonnées et compte
                </h4>
                <ul className="divide-y divide-border/70 text-sm">
                  <li className="flex items-center gap-3 px-4 py-3">
                    <AtSign className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-muted-foreground">Nom d’utilisateur</p>
                      <p className="truncate font-semibold text-foreground">{username ? `@${username}` : 'Non défini'}</p>
                    </div>
                    {username && (
                      <button type="button" onClick={() => copyValue('username', 'Nom d’utilisateur', `@${username}`)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
                        {copiedField === 'username' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                      </button>
                    )}
                  </li>
                  <li className="flex items-center gap-3 px-4 py-3">
                    <Phone className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-muted-foreground">Numéro de téléphone</p>
                      <p className="truncate font-semibold text-foreground">{phone || 'Non renseigné'}</p>
                    </div>
                    {phone && (
                      <button type="button" onClick={() => copyValue('phone', 'Numéro', phone)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
                        {copiedField === 'phone' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                      </button>
                    )}
                  </li>
                  <li className="flex items-center gap-3 px-4 py-3">
                    <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-muted-foreground">E-mail</p>
                      <p className="truncate font-semibold text-foreground">{details.workEmail || details.email || 'Non renseigné'}</p>
                    </div>
                    {(details.workEmail || details.email) && (
                      <button type="button" onClick={() => copyValue('email', 'E-mail', details.workEmail || details.email)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted">
                        {copiedField === 'email' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                      </button>
                    )}
                  </li>
                  {details.location && (
                    <li className="flex items-center gap-3 px-4 py-3">
                      <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-muted-foreground">Localisation</p>
                        <p className="truncate font-semibold text-foreground">{details.location}</p>
                      </div>
                    </li>
                  )}
                  {(details.languages || details.specialty) && (
                    <li className="flex items-center gap-3 px-4 py-3">
                      {details.languages ? <Languages className="h-4 w-4 shrink-0 text-muted-foreground" /> : <Sparkles className="h-4 w-4 shrink-0 text-muted-foreground" />}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-muted-foreground">{details.languages ? 'Langues' : 'Spécialité'}</p>
                        <p className="truncate font-semibold text-foreground">{details.languages || details.specialty}</p>
                      </div>
                    </li>
                  )}
                </ul>
              </section>

              {/* Réseaux sociaux & liens */}
              <section className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
                <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
                  <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    <Globe className="h-3.5 w-3.5 text-primary" /> Réseaux sociaux & liens
                  </h4>
                  <button type="button" onClick={() => setEditing(true)} className="text-xs font-semibold text-primary hover:underline">
                    Modifier
                  </button>
                </div>
                {socialItems.length > 0 ? (
                  <ul className="divide-y divide-border/70">
                    {socialItems.map((item) => (
                      <li key={item.key}>
                        <a
                          href={item.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-3 px-4 py-3 transition hover:bg-muted/60"
                        >
                          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-base ${item.tone}`}>
                            <FlaticonSocialIcon platform={item.key} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold text-foreground">{item.label}</span>
                            <span className="block truncate text-xs text-muted-foreground">{item.value}</span>
                          </span>
                          <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" />
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="px-4 py-5 text-center">
                    <p className="text-xs text-muted-foreground">Aucun lien social renseigné pour le moment.</p>
                    <button
                      type="button"
                      onClick={() => setEditing(true)}
                      className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-primary hover:bg-muted"
                    >
                      <PenLine className="h-3.5 w-3.5" /> Ajouter vos réseaux sociaux
                    </button>
                  </div>
                )}
              </section>

              {profileHref && (
                <Link
                  href={profileHref}
                  onClick={onClose}
                  className="flex items-center gap-3 rounded-3xl border border-border bg-card px-4 py-3.5 text-sm font-semibold text-foreground shadow-sm transition hover:border-primary/40 hover:bg-muted/50"
                >
                  <FileSpreadsheet className="h-5 w-5 text-primary" />
                  <span className="flex-1">Ouvrir la fiche administrative complète</span>
                  <ExternalLink className="h-4 w-4 text-muted-foreground" />
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
      </div>

      {/* Visionneuse photo plein écran avec effet zoom */}
      {photoZoomed && photo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Photo de ${details.fullName}`}
          onClick={() => setPhotoZoomed(false)}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/95 p-4 backdrop-blur-sm animate-in fade-in duration-200"
        >
          <div className="absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] text-white">
            <span className="font-display text-base font-bold">{details.fullName}</span>
            <div className="flex items-center gap-2">
              {canEditPhoto && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPhotoZoomed(false);
                    onRequestPhotoCrop();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
                >
                  <Camera className="h-3.5 w-3.5" /> Changer
                </button>
              )}
              <button
                type="button"
                onClick={() => setPhotoZoomed(false)}
                aria-label="Fermer l’aperçu"
                className="grid h-10 w-10 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photo}
            alt={details.fullName}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[75dvh] w-auto max-w-full rounded-3xl object-contain shadow-2xl transition-transform duration-300 scale-100"
          />
        </div>
      )}
    </div>,
    document.body,
  );
}
