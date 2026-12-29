import type { Metadata } from 'next';
import { siteConfig } from '@/config/site';

export const metadata: Metadata = {
  title: {
    default: `${siteConfig.name} Emploi — Offres d'emploi en RD Congo et en Afrique`,
    template: `%s — ${siteConfig.name} Emploi`,
  },
  description:
    'Consultez les dernières offres d’emploi en RD Congo et en Afrique, postulez en ligne sans créer de compte et suivez votre candidature.',
  alternates: {
    canonical: `${siteConfig.url}/emploi`,
    types: {
      'application/rss+xml': [
        { url: `${siteConfig.url}/emploi/feed.rss`, title: `${siteConfig.name} Emploi — RSS` },
      ],
    },
  },
  openGraph: {
    type: 'website',
    locale: siteConfig.locale,
    url: `${siteConfig.url}/emploi`,
    siteName: siteConfig.name,
    title: `${siteConfig.name} Emploi — Offres d'emploi en RDC`,
    description:
      'Emplois vérifiés en RDC et en Afrique, candidature directe au recruteur et suivi transparent.',
    images: [{ url: siteConfig.ogImage, width: 1200, height: 630 }],
  },
};

export default function EmploiLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
