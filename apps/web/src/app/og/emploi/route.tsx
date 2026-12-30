import { ImageResponse } from 'next/og';
import { siteConfig } from '@/config/site';

export const runtime = 'nodejs';
export const revalidate = 3600;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const variant = searchParams.get('variant')?.trim().toLowerCase();
  const isSalaries = variant === 'salaires';

  const title = isSalaries
    ? 'Indice des salaires par métier en RD Congo'
    : 'Offres d’emploi en RDC, en Afrique et en télétravail';
  const subtitle = isSalaries
    ? 'Fourchettes de salaires réellement observées et estimation par poste et ville'
    : 'Recrutements locaux (ONEM, Enabel, CICR, ONG) et postes Remote ouverts en Afrique · Candidature directe sans compte';

  const response = new ImageResponse(
    (
      <div
        style={{
          height: '100%',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '58px 64px',
          background: 'linear-gradient(135deg, #1d3557 0%, #8b1538 52%, #c41e3a 100%)',
          color: 'white',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                background: 'rgba(255,255,255,0.16)',
                border: '2px solid rgba(255,255,255,0.3)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 26,
                fontWeight: 800,
              }}
            >
              W
            </div>
            <span style={{ fontSize: 26, letterSpacing: 2.5, fontWeight: 700, opacity: 0.95 }}>
              {siteConfig.name.toUpperCase()} EMPLOI
            </span>
          </div>
          <span
            style={{
              fontSize: 20,
              fontWeight: 700,
              padding: '10px 20px',
              borderRadius: 999,
              background: 'rgba(255,255,255,0.16)',
              border: '1px solid rgba(255,255,255,0.28)',
            }}
          >
            Carrières &amp; Recrutement
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '1020px' }}>
          <span style={{ fontSize: 58, fontWeight: 800, lineHeight: 1.12 }}>{title}</span>
          <span style={{ fontSize: 28, lineHeight: 1.38, color: 'rgba(255,255,255,0.9)' }}>
            {subtitle}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '14px' }}>
            {['RD Congo', 'Télétravail Afrique', 'Candidature rapide'].map((badge) => (
              <span
                key={badge}
                style={{
                  fontSize: 22,
                  fontWeight: 700,
                  padding: '10px 18px',
                  borderRadius: 14,
                  background: 'rgba(15,37,64,0.45)',
                  border: '1px solid rgba(255,255,255,0.22)',
                }}
              >
                {badge}
              </span>
            ))}
          </div>
          <span style={{ fontSize: 24, fontWeight: 700, color: '#fde68a' }}>
            wab-infos.com/emploi
          </span>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
    }
  );

  response.headers.set(
    'Cache-Control',
    'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800'
  );
  return response;
}
