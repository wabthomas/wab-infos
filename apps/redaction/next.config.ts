import type { NextConfig } from 'next';
import path from 'path';
import { redactionBasePathFromPublicUrl } from '@wab-infos/shared';

const strapiUrl = process.env.NEXT_PUBLIC_STRAPI_URL || process.env.STRAPI_URL || 'http://localhost:8090';
const publicSiteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

const redactionPublicUrl =
  process.env.NEXT_PUBLIC_REDACTION_URL || process.env.REDACTION_APP_URL || 'http://localhost:3001';
const basePath = redactionBasePathFromPublicUrl(redactionPublicUrl);

const nextConfig: NextConfig = {
  // Pas de output: 'standalone' — incompatible avec server.js (PlanetHoster / Passenger)
  ...(basePath ? { basePath } : {}),
  // Prévisualisation Arena : le domaine de preview est dynamique (*.e2b.app).
  // Sans cela, Next.js bloque les ressources de dev (HMR, chunks client) → page blanche.
  allowedDevOrigins: ['*.e2b.app'],
  serverExternalPackages: ['sharp', 'pg', 'firebase-admin', 'tesseract.js'],
  poweredByHeader: false,
  images: {
    minimumCacheTTL: 60 * 60 * 24,
  },
  turbopack: {
    root: path.join(__dirname, '../..'),
  },
  async rewrites() {
    return [
      {
        source: '/uploads/:path*',
        destination: `${strapiUrl}/uploads/:path*`,
      },
    ];
  },
  async redirects() {
    // App dédiée sur sous-domaine : anciennes URLs /redaction/* → racine.
    if (basePath) return [];
    return [
      {
        source: '/redaction',
        destination: '/',
        permanent: true,
      },
      {
        source: '/redaction/:path*',
        destination: '/:path*',
        permanent: true,
      },
    ];
  },
  async headers() {
    const scriptSources = ["'self'", "'unsafe-inline'", 'https://accounts.google.com', 'https://www.gstatic.com'];
    const contentSecurityPolicy = [
      "default-src 'self'",
      `script-src ${scriptSources.join(' ')}`,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:",
      "media-src 'self' blob: https:",
      "connect-src 'self' https://accounts.google.com https://www.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com",
      "frame-src 'self' https://accounts.google.com https://www.youtube.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
      'upgrade-insecure-requests',
    ].join('; ');

    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
          },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
          { key: 'Content-Security-Policy', value: contentSecurityPolicy },
        ],
      },
      {
        source: '/api/((?!redaction/public/emploi/).*)',
        headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
      },
      {
        source: '/sw-redaction.js',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: basePath ? `${basePath}/` : '/' },
        ],
      },
    ];
  },
  env: {
    NEXT_PUBLIC_SITE_URL: publicSiteUrl,
  },
};

export default nextConfig;
