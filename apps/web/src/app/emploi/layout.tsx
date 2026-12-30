import type { Metadata } from 'next';
import { siteConfig } from '@/config/site';

const siteUrl = siteConfig.url.replace(/\/+$/, '');
const emploiOgImage = `${siteUrl}/og/emploi`;

export const metadata: Metadata = {
  title: {
    default: `${siteConfig.name} Emploi — Offres d'emploi en RD Congo et en Afrique`,
    template: `%s — ${siteConfig.name} Emploi`,
  },
  description:
    'Consultez les dernières offres d’emploi en RD Congo, en Afrique et en télétravail, postulez en ligne sans créer de compte et suivez votre candidature.',
  alternates: {
    canonical: `${siteUrl}/emploi`,
    types: {
      'application/rss+xml': [
        { url: `${siteUrl}/emploi/feed.rss`, title: `${siteConfig.name} Emploi — RSS` },
      ],
    },
  },
  openGraph: {
    type: 'website',
    locale: siteConfig.locale,
    url: `${siteUrl}/emploi`,
    siteName: siteConfig.name,
    title: `${siteConfig.name} Emploi — Offres d'emploi en RDC & Télétravail Afrique`,
    description:
      'Emplois vérifiés en RDC, opportunités Remote ouvertes en Afrique, candidature directe au recruteur et suivi transparent.',
    images: [
      {
        url: emploiOgImage,
        width: 1200,
        height: 630,
        alt: `${siteConfig.name} Emploi — Offres d'emploi en RDC et en Afrique`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    site: siteConfig.twitter,
    creator: siteConfig.twitter,
    title: `${siteConfig.name} Emploi — Offres d'emploi en RDC & Télétravail Afrique`,
    description:
      'Emplois vérifiés en RDC, opportunités Remote ouvertes en Afrique et candidature directe.',
    images: [emploiOgImage],
  },
};

export default function EmploiLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
