import { NextResponse } from 'next/server';
import { json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { getRhCapabilities } from '@/lib/redaction/rh/authorization';
import {
  getGlobalAppThemeDefaults,
  updateGlobalAppThemeDefaults,
} from '@/lib/redaction/app-theme-server';
import { isAppThemeId, isAppThemeMode } from '@/lib/redaction/app-themes';
import { isRedactionSuperAdmin, requireRedactionUser } from '@/lib/redaction/strapi-editor';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const defaults = await getGlobalAppThemeDefaults();
  return json({ defaults });
}

export async function PUT(request: Request) {
  try {
    const user = await requireRedactionUser();
    if (!validOrigin(request)) {
      return NextResponse.json({ error: 'Origine non autorisée.' }, { status: 403 });
    }
    const superAdmin = isRedactionSuperAdmin(user);
    if (!superAdmin) {
      const capabilities = await getRhCapabilities().catch(() => null);
      if (!capabilities?.accessManage) {
        return NextResponse.json(
          { error: 'Réservé aux administrateurs.' },
          { status: 403 },
        );
      }
    }

    const body = (await readBody(request).catch(() => null)) as {
      defaultTheme?: unknown;
      defaultMode?: unknown;
      resetUserOverrides?: unknown;
    } | null;

    if (!body || !isAppThemeId(body.defaultTheme)) {
      return NextResponse.json({ error: 'Thème invalide.' }, { status: 400 });
    }
    const defaultMode = isAppThemeMode(body.defaultMode) ? body.defaultMode : 'light';
    const resetUserOverrides = Boolean(body.resetUserOverrides);

    const defaults = await updateGlobalAppThemeDefaults(user.email, {
      defaultTheme: body.defaultTheme,
      defaultMode,
      resetUserOverrides,
    });
    return json({ ok: true, defaults });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Enregistrement impossible.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
