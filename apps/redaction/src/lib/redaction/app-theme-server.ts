import 'server-only';
import { db } from '@/lib/redaction/rh/database';
import {
  DEFAULT_APP_THEME,
  isAppThemeId,
  isAppThemeMode,
  type AppThemeId,
  type AppThemeMode,
} from './app-themes';

export interface GlobalAppThemeDefaults {
  defaultTheme: AppThemeId;
  defaultMode: AppThemeMode;
  forceVersion: number;
  updatedBy: string | null;
  updatedAt: string | null;
}

const FALLBACK_DEFAULTS: GlobalAppThemeDefaults = {
  defaultTheme: DEFAULT_APP_THEME,
  defaultMode: 'light',
  forceVersion: 1,
  updatedBy: null,
  updatedAt: null,
};

let tableReadyPromise: Promise<void> | null = null;

async function ensureAppThemeTable(): Promise<void> {
  if (!tableReadyPromise) {
    tableReadyPromise = (async () => {
      const client = await db().connect();
      try {
        await client.query(`
          CREATE SCHEMA IF NOT EXISTS redaction_rh;
          CREATE TABLE IF NOT EXISTS redaction_rh.app_appearance_defaults (
            id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
            default_theme TEXT NOT NULL DEFAULT 'wab-signature',
            default_mode TEXT NOT NULL DEFAULT 'light',
            force_version BIGINT NOT NULL DEFAULT 1,
            updated_by TEXT,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
          );
          INSERT INTO redaction_rh.app_appearance_defaults (id, default_theme, default_mode, force_version)
          VALUES (1, 'wab-signature', 'light', 1)
          ON CONFLICT (id) DO NOTHING;
        `);
      } finally {
        client.release();
      }
    })().catch((err) => {
      tableReadyPromise = null;
      throw err;
    });
  }
  return tableReadyPromise;
}

export async function getGlobalAppThemeDefaults(): Promise<GlobalAppThemeDefaults> {
  try {
    await ensureAppThemeTable();
    const res = await db().query<{
      default_theme: string;
      default_mode: string;
      force_version: string | number;
      updated_by: string | null;
      updated_at: string | Date | null;
    }>(
      `SELECT default_theme, default_mode, force_version, updated_by, updated_at
       FROM redaction_rh.app_appearance_defaults
       WHERE id = 1`,
    );
    const row = res.rows[0];
    if (!row) return { ...FALLBACK_DEFAULTS };
    return {
      defaultTheme: isAppThemeId(row.default_theme) ? row.default_theme : DEFAULT_APP_THEME,
      defaultMode: isAppThemeMode(row.default_mode) ? row.default_mode : 'light',
      forceVersion: Math.max(1, Number(row.force_version) || 1),
      updatedBy: row.updated_by ?? null,
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
    };
  } catch {
    return { ...FALLBACK_DEFAULTS };
  }
}

export async function updateGlobalAppThemeDefaults(
  adminEmail: string,
  input: {
    defaultTheme: AppThemeId;
    defaultMode?: AppThemeMode;
    resetUserOverrides?: boolean;
  },
): Promise<GlobalAppThemeDefaults> {
  await ensureAppThemeTable();
  const safeTheme = isAppThemeId(input.defaultTheme) ? input.defaultTheme : DEFAULT_APP_THEME;
  const safeMode = isAppThemeMode(input.defaultMode) ? input.defaultMode : 'light';
  const bump = Boolean(input.resetUserOverrides);

  const res = await db().query<{
    default_theme: string;
    default_mode: string;
    force_version: string | number;
    updated_by: string | null;
    updated_at: string | Date | null;
  }>(
    `INSERT INTO redaction_rh.app_appearance_defaults (id, default_theme, default_mode, force_version, updated_by, updated_at)
     VALUES (1, $1, $2, 1, $3, now())
     ON CONFLICT (id) DO UPDATE SET
       default_theme = EXCLUDED.default_theme,
       default_mode = EXCLUDED.default_mode,
       force_version = CASE
         WHEN $4 THEN redaction_rh.app_appearance_defaults.force_version + 1
         ELSE redaction_rh.app_appearance_defaults.force_version
       END,
       updated_by = EXCLUDED.updated_by,
       updated_at = now()
     RETURNING default_theme, default_mode, force_version, updated_by, updated_at`,
    [safeTheme, safeMode, adminEmail.toLowerCase(), bump],
  );
  const row = res.rows[0];
  return {
    defaultTheme: isAppThemeId(row.default_theme) ? row.default_theme : DEFAULT_APP_THEME,
    defaultMode: isAppThemeMode(row.default_mode) ? row.default_mode : 'light',
    forceVersion: Math.max(1, Number(row.force_version) || 1),
    updatedBy: row.updated_by ?? null,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}
