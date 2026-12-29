import { NextResponse } from 'next/server';
import { handleError, json } from '@/lib/redaction/rh/api';
import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { getAdminApplicationCv } from '@/lib/redaction/rh/emploi-db';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireRhPermission('team_read');
    const { id } = await context.params;
    const cv = await getAdminApplicationCv(id);
    if (!cv) return json({ error: 'CV introuvable.' }, 404);

    const safeFileName = cv.fileName.replace(/["\r\n]/g, '_');
    return new NextResponse(new Uint8Array(cv.bytes), {
      status: 200,
      headers: {
        'Content-Type': cv.mimeType,
        'Content-Disposition': `attachment; filename="${safeFileName}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    return handleError(error);
  }
}
