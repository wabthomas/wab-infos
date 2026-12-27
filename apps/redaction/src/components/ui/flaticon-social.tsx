import { cn } from '@/lib/utils';

const SOCIAL_FLATICON_CLASS: Record<string, string> = {
  whatsapp: 'fi-brands-whatsapp',
  linkedin: 'fi-brands-linkedin',
  twitter: 'fi-brands-twitter-alt',
  x: 'fi-brands-twitter-alt',
  facebook: 'fi-brands-facebook',
  instagram: 'fi-brands-instagram',
  youtube: 'fi-brands-youtube',
  tiktok: 'fi-brands-tik-tok',
  telegram: 'fi-brands-telegram',
  website: 'fi-rr-globe',
};

export function FlaticonWhatsAppIcon({ className }: { className?: string }) {
  return (
    <i
      className={cn(
        'fi fi-brands-whatsapp inline-flex items-center justify-center leading-none',
        className,
      )}
      aria-hidden="true"
    />
  );
}

export function FlaticonSocialIcon({
  platform,
  className,
}: {
  platform: string;
  className?: string;
}) {
  const key = platform.trim().toLowerCase();
  const iconClass = SOCIAL_FLATICON_CLASS[key] || 'fi-rr-globe';
  return (
    <i
      className={cn(
        'fi inline-flex items-center justify-center leading-none',
        iconClass,
        className,
      )}
      aria-hidden="true"
    />
  );
}
