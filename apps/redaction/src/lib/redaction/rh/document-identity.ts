import 'server-only';
import { db } from './database';
import {
  DEFAULT_ORGANIZATION_SETTINGS,
  ORGANIZATION_SETTING_LABELS,
  type OrganizationSettingKey,
  type OrganizationSettings,
} from './organization';
import { getActiveSignatory } from './signatories';

const keys = Object.keys(ORGANIZATION_SETTING_LABELS) as OrganizationSettingKey[];
const ASSET_KEYS = ['company-logo', 'company-seal', 'rh-seal', 'director-signature', 'document-header', 'document-footer'] as const;

export interface DocumentIdentityAsset {
  data: string;
  mimeType: string;
}

export interface DocumentIdentity {
  settings: OrganizationSettings;
  assets: Record<(typeof ASSET_KEYS)[number], string | null>;
  signatory: { fullName: string; title: string; signature: string | null } | null;
}

export async function resizeDocumentImage(bytes: Buffer, mimeType: string): Promise<DocumentIdentityAsset> {
  try {
    const { default: sharp } = await import('sharp');
    const image = sharp(bytes, { limitInputPixels: 80_000_000 });
    const meta = await image.metadata();
    if (bytes.length > 300_000 || (meta.width ?? 0) > 1400) {
      const png = meta.format !== 'jpeg';
      const output = await image.resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true })
        .toFormat(png ? 'png' : 'jpeg', { quality: 86 }).toBuffer();
      return {
        data: `data:${png ? 'image/png' : 'image/jpeg'};base64,${output.toString('base64')}`,
        mimeType: png ? 'image/png' : 'image/jpeg',
      };
    }
  } catch {
    return { data: `data:${mimeType};base64,${bytes.toString('base64')}`, mimeType };
  }
  return { data: `data:${mimeType};base64,${bytes.toString('base64')}`, mimeType };
}

export async function loadOrganizationSettings(): Promise<OrganizationSettings> {
  const settings = { ...DEFAULT_ORGANIZATION_SETTINGS };
  try {
    const rows = await db().query('SELECT setting_key AS key, setting_value AS value FROM redaction_rh.organization_settings');
    for (const row of rows.rows as Array<{ key: string; value: string }>) {
      if (keys.includes(row.key as OrganizationSettingKey)) settings[row.key as OrganizationSettingKey] = row.value;
    }
  } catch {
    return settings;
  }
  return settings;
}

export async function loadDocumentIdentity(): Promise<DocumentIdentity> {
  const [settings, assetsResult, signatory] = await Promise.all([
    loadOrganizationSettings(),
    db().query('SELECT asset_key AS key, file_bytes AS bytes, mime_type AS "mimeType" FROM redaction_rh.organization_assets').catch(() => ({ rows: [] })),
    getActiveSignatory().catch(() => null),
  ]);
  const assets = Object.fromEntries(ASSET_KEYS.map((key) => [key, null as string | null])) as DocumentIdentity['assets'];
  await Promise.all((assetsResult.rows as Array<{ key: string; bytes: Buffer; mimeType: string }>).map(async (row) => {
    if (!(ASSET_KEYS as readonly string[]).includes(row.key)) return;
    const image = await resizeDocumentImage(row.bytes, row.mimeType);
    assets[row.key as keyof DocumentIdentity['assets']] = image.data;
  }));
  return {
    settings,
    assets,
    signatory: signatory
      ? {
          fullName: signatory.fullName,
          title: signatory.title,
          signature: signatory.signature
            ? `data:${signatory.mime || 'image/png'};base64,${Buffer.from(signatory.signature).toString('base64')}`
            : null,
        }
      : null,
  };
}
