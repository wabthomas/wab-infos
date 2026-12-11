import { randomInt } from 'node:crypto';
import { requireRhPermission } from '@/lib/redaction/rh/authorization';
import { db } from '@/lib/redaction/rh/database';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import { formatInternationalPhoneInput } from '@/lib/redaction/rh/whatsapp';

export const dynamic = 'force-dynamic';

const profileSelect = `to_char(p.birth_date,'YYYY-MM-DD') AS "birthDate",p.employee_number AS "employeeNumber",p.work_location AS "workLocation",p.contract_type AS "contractType",to_char(p.contract_end_date,'YYYY-MM-DD') AS "contractEndDate",p.phone,p.work_email AS "workEmail",p.address,p.country,p.province,p.city,p.emergency_contact AS "emergencyContact",p.specialty,p.languages,p.signature,CASE WHEN p.photo_bytes IS NULL THEN NULL ELSE 'data:'||p.photo_mime||';base64,'||encode(p.photo_bytes,'base64') END AS photo,to_char(c.start_date,'YYYY-MM-DD') AS "startDate"`;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireRhPermission('hr_manage');
    const { id } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'Identifiant invalide.' }, 400);
    const result = await db().query(
      `SELECT ${profileSelect} FROM redaction_rh.employee_profiles p JOIN redaction_rh.collaborators c ON c.id=p.collaborator_id WHERE p.collaborator_id=$1`,
      [id],
    );
    const card = await db().query(
      `SELECT to_char(issued_at,'YYYY-MM-DD') AS "issuedAt", (status='active' AND expires_at>=CURRENT_DATE) AS active FROM redaction_rh.service_cards WHERE collaborator_id=$1 ORDER BY issued_at DESC LIMIT 1`,
      [id],
    );
    return json({ profile: result.rows[0] ?? null, serviceCard: card.rows[0] ?? null });
  } catch (error) {
    return handleError(error);
  }
}

function parsePhoneField(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') return { ok: false, error: 'Numéro de téléphone invalide.' };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: '' };
  if (trimmed.length > 40 || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    return { ok: false, error: 'Numéro de téléphone invalide.' };
  }
  const intl = formatInternationalPhoneInput(trimmed);
  if (!intl) {
    return { ok: false, error: 'Format invalide. Utilisez un indicatif international (ex. +243 991 850 610 ou 0991850610).' };
  }
  return { ok: true, value: intl };
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireRhPermission('hr_manage');
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    const { id } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: 'Identifiant invalide.' }, 400);
    let body: unknown;
    try {
      body = await readBody(request);
    } catch {
      return json({ error: 'Requête invalide.' }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Requête invalide.' }, 400);
    const v = body as Record<string, unknown>;

    if (v.action === 'phone') {
      const parsed = parsePhoneField(v.phone);
      if (!parsed.ok) return json({ error: parsed.error }, 400);
      const client = await db().connect();
      try {
        await client.query('BEGIN');
        const exists = await client.query('SELECT id FROM redaction_rh.collaborators WHERE id=$1 AND NOT archived FOR UPDATE', [id]);
        if (!exists.rowCount) {
          await client.query('ROLLBACK');
          return json({ error: 'Collaborateur introuvable.' }, 404);
        }
        await client.query(
          `INSERT INTO redaction_rh.employee_profiles (collaborator_id, phone)
           VALUES ($1, $2)
           ON CONFLICT (collaborator_id) DO UPDATE SET phone = EXCLUDED.phone, updated_at = now()`,
          [id, parsed.value],
        );
        await client.query(
          'INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id) VALUES ($1,$2,$3)',
          [actor.email, 'profile_phone_update', id],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
      return json({ ok: true, phone: parsed.value });
    }

    const date = (x: unknown) => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : null);
    const birthDate = date(v.birthDate);
    const contractEndDate = v.contractEndDate === '' || v.contractEndDate === null ? null : date(v.contractEndDate);
    if (!birthDate || (v.contractEndDate && !contractEndDate)) {
      return json({ error: 'Date de naissance ou de fin de contrat invalide.' }, 400);
    }
    const str = (key: string, max: number, required = false) => {
      const x = v[key];
      if (typeof x !== 'string' || x.trim().length > max || (required && !x.trim())) throw new Error('invalid');
      return x.trim();
    };
    let workLocation: string;
    let contractType: string;
    try {
      workLocation = str('workLocation', 180, true);
      contractType = str('contractType', 100, true);
    } catch {
      return json({ error: 'Le lieu d’affectation et le type de contrat sont obligatoires.' }, 400);
    }

    let phoneToSave: string | null = null;
    if (typeof v.phone === 'string') {
      const parsed = parsePhoneField(v.phone);
      if (!parsed.ok) return json({ error: parsed.error }, 400);
      phoneToSave = parsed.value;
    }

    const client = await db().connect();
    try {
      await client.query('BEGIN');
      const account = await client.query('SELECT account_id FROM redaction_rh.account_links WHERE collaborator_id=$1', [id]);
      if (!account.rowCount) {
        await client.query('ROLLBACK');
        return json({ error: 'Liez d’abord un compte au dossier pour attribuer le matricule.' }, 409);
      }
      const accountId = String(account.rows[0].account_id);
      let number = '';
      for (let tries = 0; tries < 8; tries++) {
        number = `WC-EMP-${birthDate.slice(2, 4)}15${String(randomInt(0, 1000)).padStart(3, '0')}${accountId}`;
        const exists = await client.query('SELECT 1 FROM redaction_rh.employee_profiles WHERE employee_number=$1 AND collaborator_id<>$2', [number, id]);
        if (!exists.rowCount) break;
      }
      await client.query(
        `INSERT INTO redaction_rh.employee_profiles (collaborator_id,birth_date,employee_number,work_location,contract_type,contract_end_date,phone)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (collaborator_id) DO UPDATE SET
           birth_date=EXCLUDED.birth_date,
           employee_number=CASE WHEN redaction_rh.employee_profiles.birth_date IS DISTINCT FROM EXCLUDED.birth_date OR redaction_rh.employee_profiles.employee_number IS NULL THEN EXCLUDED.employee_number ELSE redaction_rh.employee_profiles.employee_number END,
           work_location=EXCLUDED.work_location,
           contract_type=EXCLUDED.contract_type,
           contract_end_date=EXCLUDED.contract_end_date,
           phone=CASE WHEN $7::text IS NULL THEN redaction_rh.employee_profiles.phone ELSE $7::varchar END,
           updated_at=now()`,
        [id, birthDate, number, workLocation, contractType, contractEndDate, phoneToSave],
      );
      await client.query('INSERT INTO redaction_rh.audit_log (actor_email,action,collaborator_id) VALUES ($1,$2,$3)', [actor.email, 'profile_admin_update', id]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      if (error instanceof Error && error.message === 'invalid') return json({ error: 'Vérifiez les champs.' }, 400);
      throw error;
    } finally {
      client.release();
    }
    const profile = await db().query(
      `SELECT birth_date AS "birthDate",employee_number AS "employeeNumber",work_location AS "workLocation",contract_type AS "contractType",to_char(contract_end_date,'YYYY-MM-DD') AS "contractEndDate",phone FROM redaction_rh.employee_profiles WHERE collaborator_id=$1`,
      [id],
    );
    return json({ profile: profile.rows[0] });
  } catch (error) {
    return handleError(error);
  }
}
