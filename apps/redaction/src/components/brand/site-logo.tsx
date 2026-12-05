import Image from 'next/image';
import { siteConfig } from '@/config/site';
import { cn } from '@/lib/utils';

type SiteLogoProps = {
  className?: string;
  priority?: boolean;
  /** color : logo de la marque ; mono : version blanche pour fond sombre. */
  variant?: 'color' | 'mono';
};

const LOGO_ASSETS = {
  color: { src: '/logo.png', width: 338, height: 259 },
  mono: { src: '/logo-dark.png', width: 268, height: 253 },
} as const;

export function SiteLogo({ className, priority, variant = 'color' }: SiteLogoProps) {
  const asset = LOGO_ASSETS[variant];
  return (
    <Image
      src={asset.src}
      alt={siteConfig.name}
      width={asset.width}
      height={asset.height}
      className={cn('h-14 w-auto', className)}
      priority={priority}
    />
  );
}
