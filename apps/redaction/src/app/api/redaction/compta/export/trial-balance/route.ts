import { NextResponse } from 'next/server';
import { handleComptaError, validComptaOrigin } from '@/lib/redaction/compta/api';
import { requireComptaPermission } from '@/lib/redaction/compta/authorization';
import { getActiveEntity } from '@/lib/redaction/compta/settings';
import { listTrialBalance } from '@/lib/redaction/compta/trial-balance';
import { formatMinorPlain } from '@/lib/redaction/compta/money';
import { isComptaCurrency } from '@/lib/redaction/compta/validation';

export const dynamic = 'force-dynamic';

const cell = (value: string) => `"${value.replaceAll('"', '""')}"`;

export async function GET(request: Request) {
  if (!validComptaOrigin(request)) return NextResponse.json({ error: 'Origine non autorisée.' }, { status: 403 });
  try {
    await requireComptaPermission('compta_export');
    const entity = await getActiveEntity();
    if (!entity) return NextResponse.json({ error: 'Aucune entité comptable active.' }, { status: 404 });
    const url = new URL(request.url);
    const currencyParam = url.searchParams.get('currency');
    if (!isComptaCurrency(currencyParam)) return NextResponse.json({ error: 'Devise invalide (CDF ou USD).' }, { status: 400 });
    const rows = await listTrialBalance(
      entity.id,
      currencyParam,
      url.searchParams.get('from') ?? undefined,
      url.searchParams.get('to') ?? undefined,
    );
    const lines = [
      ['Compte', 'Intitulé', 'Classe', 'Type', 'Sens', 'Débit', 'Crédit', 'Solde'].map(cell).join(','),
      ...rows.map((row) => [
        row.code, row.label, String(row.class), row.type, row.normalSide,
        formatMinorPlain(BigInt(row.debitMinor)), formatMinorPlain(BigInt(row.creditMinor)), formatMinorPlain(BigInt(row.balanceMinor)),
      ].map(cell).join(',')),
    ];
    const csv = `\uFEFF${lines.join('\r\n')}\r\n`;
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="balance-${currencyParam}.csv"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    return handleComptaError(error);
  }
}
