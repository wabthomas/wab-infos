import fs from 'node:fs';
const file = 'apps/redaction/src/lib/redaction/rh/chat-identity.ts';
const content = `import 'server-only';
import { cookies } from 'next/headers';
import { requireRhPrincipal } from './identity';
import { getMyCollaborator, db } from './database';
import { isRedactionSuperAdmin, requireRedactionUser } from '@/lib/redaction/strapi-editor';

export const CHAT_ACT_AS_COOKIE = 'redaction_rh_chat_as';

export type ChatPerson = {
  id: string;
  firstName: string;
  lastName: string;
  jobTitle: string | null;
  team: string | null;
  startDate: string | null;
  hasPhoto: boolean;
};

export type ChatIdentity = {
  person: ChatPerson | null;
  superAdmin: boolean;
  actingAs: string | null;
  targets: Array<{ id: string; firstName: string; lastName: string }>;
};

/**
 * Le superadmin peut consulter et répondre dans le chat d'un gestionnaire RH.
 * Le basculement est mémorisé dans un cookie propre au chat.
 */
export async function resolveChatIdentity(requested?: string | null): Promise<ChatIdentity> {
  const principal = await requireRhPrincipal();
  const user = await requireRedactionUser();
  const superAdmin = isRedactionSuperAdmin(user);
  const jar = await cookies();
  const requestedId = requested || (superAdmin ? jar.get(CHAT_ACT_AS_COOKIE)?.value ?? null : null);
  let targets: ChatIdentity['targets'] = [];
  if (superAdmin) {
    const rows = await db().query(
      \`SELECT DISTINCT c.id,c.first_name AS "firstName",c.last_name AS "lastName"
       FROM redaction_rh.role_grants g
       JOIN redaction_rh.collaborators c ON c.id=g.collaborator_id
       WHERE g.role='rh_manager' AND NOT c.archived
       ORDER BY c.last_name,c.first_name\`
    );
    targets = rows.rows;
  }
  let person = await getMyCollaborator(principal);
  let actingAs: string | null = null;
  if (requestedId) {
    if (!targets.some((target) => target.id === requestedId)) return { person: null, superAdmin, actingAs: null, targets };
    const result = await db().query(
      \`SELECT c.id,c.first_name AS "firstName",c.last_name AS "lastName",c.job_title AS "jobTitle",c.team,
        to_char(c.start_date,'YYYY-MM-DD') AS "startDate",
        EXISTS(SELECT 1 FROM redaction_rh.employee_profiles p WHERE p.collaborator_id=c.id AND p.photo_bytes IS NOT NULL) AS "hasPhoto"
       FROM redaction_rh.collaborators c WHERE c.id=$1 AND NOT c.archived\`, [requestedId]
    );
    if (!result.rows[0]) return { person: null, superAdmin, actingAs: null, targets };
    person = result.rows[0];
    actingAs = requestedId;
  }
  return { person, superAdmin, actingAs, targets };
}
`;
fs.writeFileSync(file, content, 'utf8');
console.log('OK');
