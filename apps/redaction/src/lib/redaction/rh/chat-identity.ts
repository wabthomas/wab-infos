import 'server-only';
import { cookies } from 'next/headers';
import { requireRhPrincipal } from './identity';
import { getMyCollaborator, db } from './database';
import { isRedactionSuperAdmin, requireRedactionUser } from '@/lib/redaction/strapi-editor';

export const CHAT_ACT_AS_COOKIE = 'redaction_rh_chat_as';

export type ChatPerson = {
  id: string;
  firstName: string;
  lastName: string;
  jobTitle?: string | null;
  team?: string | null;
  startDate?: string | null;
  hasPhoto?: boolean;
};

export type ChatTarget = { id: string; firstName: string; lastName: string; roleLabel: string };

export type ChatIdentity = {
  person: ChatPerson | null;
  superAdmin: boolean;
  actingAs: string | null;
  own: { id: string; firstName: string; lastName: string } | null;
  targets: ChatTarget[];
  /** Comptes consultables : hautes fonctions Admin (RH, Finance) pour le super-admin uniquement. */
  switchable: boolean;
};

const ROLE_PRIORITY = ['rh_manager', 'finance_manager', 'rh_viewer', 'finance_viewer'] as const;
const ROLE_LABELS: Record<string, string> = {
  rh_manager: 'Gestionnaire RH',
  finance_manager: 'Gestionnaire financier',
  rh_viewer: 'Consultation RH',
  finance_viewer: 'Consultation finances',
};

async function adminTargets(): Promise<ChatTarget[]> {
  const rows = await db().query(`SELECT c.id, c.first_name AS "firstName", c.last_name AS "lastName",
      array_agg(DISTINCT g.role) AS roles
    FROM redaction_rh.role_grants g
    JOIN redaction_rh.collaborators c ON c.id=g.collaborator_id AND NOT c.archived
    WHERE g.role IN ('rh_manager','rh_viewer','finance_manager','finance_viewer')
    GROUP BY c.id, c.first_name, c.last_name
    ORDER BY c.last_name, c.first_name`);
  return (rows.rows as Array<{ id: string; firstName: string; lastName: string; roles: string[] }>).map((row) => {
    const sorted = [...new Set(row.roles ?? [])].sort((a, b) => {
      const ai = ROLE_PRIORITY.indexOf(a as (typeof ROLE_PRIORITY)[number]);
      const bi = ROLE_PRIORITY.indexOf(b as (typeof ROLE_PRIORITY)[number]);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    });
    const roleLabel = sorted.map((role) => ROLE_LABELS[role]).filter(Boolean).join(' · ') || 'Administration';
    return { id: row.id, firstName: row.firstName, lastName: row.lastName, roleLabel };
  });
}

/**
 * Un super-admin peut lire et écrire dans le chat d'un gestionnaire RH même
 * lorsqu'il n'a pas de fiche RH propre. La bascule vit dans un cookie dédié au
 * chat ; sans bascule valide, on retombe sur son propre dossier s'il existe,
 * sinon sur le premier gestionnaire RH (l'interface signale le compte utilisé).
 */
export async function resolveChatIdentity(requested?: string | null): Promise<ChatIdentity> {
  const user = await requireRedactionUser();
  const superAdmin = isRedactionSuperAdmin(user);
  const jar = await cookies();

  let own: ChatPerson | null = null;
  try {
    own = (await getMyCollaborator(await requireRhPrincipal())) as ChatPerson | null;
  } catch {
    // Le super-admin peut ne pas avoir de dossier RH : on interroge la fiche liée au compte.
    const linked = await db().query(`SELECT c.id,c.first_name AS "firstName",c.last_name AS "lastName"
      FROM redaction_rh.account_links l JOIN redaction_rh.collaborators c ON c.id=l.collaborator_id AND NOT c.archived
      WHERE l.account_id=$1 AND lower(l.account_email)=lower($2) LIMIT 1`, [user.id, user.email]).catch(() => null);
    own = (linked?.rows[0] as ChatPerson | undefined) ?? null;
  }

  // Le compte propre n'est pas une cible : « Mon compte » couvre déjà ce cas.
  // Sinon le super-admin dont la fiche est elle-même gestionnaire RH voit deux
  // entrées identiques et la bascule paraît sans effet.
  const targets = superAdmin ? (await adminTargets()).filter((target) => target.id !== own?.id) : [];
  const known = new Set(targets.map((target) => target.id));
  const requestedId = requested || (superAdmin ? jar.get(CHAT_ACT_AS_COOKIE)?.value ?? null : null);

  const ownSummary = own ? { id: own.id, firstName: own.firstName, lastName: own.lastName } : null;
  if (!superAdmin) {
    return { person: own, superAdmin: false, actingAs: null, own: ownSummary, targets: [], switchable: false };
  }

  // Une bascule ne vaut que vers un autre gestionnaire RH ; viser sa propre fiche
  // revient à « Mon compte ».
  let actingAs = requestedId && known.has(requestedId) ? requestedId : null;
  if (!actingAs && !own && targets.length) actingAs = targets[0].id;

  if (actingAs && actingAs !== own?.id) {
    const result = await db().query(`SELECT c.id,c.first_name AS "firstName",c.last_name AS "lastName",c.job_title AS "jobTitle",c.team,
        to_char(c.start_date,'YYYY-MM-DD') AS "startDate",
        EXISTS(SELECT 1 FROM redaction_rh.employee_profiles p WHERE p.collaborator_id=c.id AND p.photo_bytes IS NOT NULL) AS "hasPhoto"
      FROM redaction_rh.collaborators c WHERE c.id=$1 AND NOT c.archived`, [actingAs]);
    if (!result.rows[0]) return { person: own, superAdmin, actingAs: null, own: ownSummary, targets, switchable: targets.length > 0 };
    return { person: result.rows[0], superAdmin, actingAs, own: ownSummary, targets, switchable: true };
  }
  return { person: own, superAdmin, actingAs: null, own: ownSummary, targets, switchable: targets.length > 0 };
}
