import fs from 'node:fs';
const file = 'apps/redaction/src/app/api/redaction/rh/mon-espace/chat/route.ts';
let text = fs.readFileSync(file, 'utf8');
text = text.replace("import { requireRhPrincipal } from '@/lib/redaction/rh/identity';\nimport { getMyCollaborator, db } from '@/lib/redaction/rh/database';", "import { resolveChatIdentity, CHAT_ACT_AS_COOKIE } from '@/lib/redaction/rh/chat-identity';\nimport { db } from '@/lib/redaction/rh/database';");
text = text.replaceAll("const principal=await requireRhPrincipal();const person=await getMyCollaborator(principal);", "const identity=await resolveChatIdentity();const person=identity.person;");
text = text.replace("return json({rooms:rooms.rows,people:people.rows,currentId:person.id});", "return json({rooms:rooms.rows,people:people.rows,currentId:person.id,superAdmin:identity.superAdmin,actingAs:identity.actingAs,targets:identity.targets});");
const marker = "const d=body as Record<string,unknown>;const client=await db().connect();";
const switchAction = `const d=body as Record<string,unknown>;
if(d.action==='switch_identity'){
  if(!identity.superAdmin)return json({error:'Action indisponible.'},403);
  const targetId=typeof d.collaboratorId==='string'&&uuid(d.collaboratorId)?d.collaboratorId:null;
  if(targetId&&!identity.targets.some((target)=>target.id===targetId))return json({error:'Compte indisponible.'},400);
  const response=json({ok:true,actingAs:targetId});
  if(targetId)response.cookies.set(CHAT_ACT_AS_COOKIE,targetId,{httpOnly:true,sameSite:'lax',path:'/',maxAge:60*60*12});
  else response.cookies.delete(CHAT_ACT_AS_COOKIE);
  return response;
}
const client=await db().connect();`;
if (!text.includes(marker)) { console.log('MISS_MARKER'); process.exit(1); }
text = text.replace(marker, switchAction);
fs.writeFileSync(file, text, 'utf8');
console.log('MAIN', text.includes('switch_identity') && text.includes('targets:identity.targets') ? 'OK' : 'MISS');
