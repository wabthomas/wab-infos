import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { subscribeEmail } from '@/lib/newsletter/subscribers';
import { newsletterConfig } from '@/lib/newsletter/config';
import { isMailReady } from '@/lib/newsletter/stored-settings';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  isAllowedPublicOrigin,
  rateLimitHeaders,
} from '@/lib/security/rate-limit';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  if (!isAllowedPublicOrigin(request)) {
    return NextResponse.json({ error: 'Origine non autorisée.' }, { status: 403 });
  }

  const address = clientAddressFromHeaders(await headers());
  const limit = checkRateLimit(`newsletter:${address}`, 6, 10 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Trop de demandes d’inscription. Réessayez plus tard.' },
      { status: 429, headers: rateLimitHeaders(limit) }
    );
  }

  if (!newsletterConfig.enabled) {
    return NextResponse.json(
      { error: 'La newsletter n\'est pas encore activée.' },
      { status: 503 }
    );
  }

  if (!process.env.STRAPI_API_TOKEN) {
    return NextResponse.json(
      { error: 'Configuration serveur incomplète (Strapi).' },
      { status: 503 }
    );
  }

  try {
    const body = (await request.json().catch(() => null)) as { email?: string } | null;
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!email || email.length > 160 || !EMAIL_PATTERN.test(email)) {
      return NextResponse.json(
        { error: 'Adresse e-mail invalide.' },
        { status: 400 }
      );
    }

    const subscription = await subscribeEmail(email);
    if (subscription.blocked) {
      return NextResponse.json(
        { error: 'Cette adresse a été désinscrite. Pour vous réabonner, contactez notre équipe.' },
        { status: 409 }
      );
    }

    return NextResponse.json({
      message: (await isMailReady())
        ? 'Merci ! Vous recevrez bientôt notre newsletter.'
        : 'Merci ! Votre inscription est enregistrée. L\'envoi des e-mails sera activé prochainement.',
    });
  } catch (error) {
    console.error('[newsletter/subscribe]', error);
    return NextResponse.json(
      { error: 'Impossible de finaliser l\'inscription. Réessayez plus tard.' },
      { status: 500 }
    );
  }
}
