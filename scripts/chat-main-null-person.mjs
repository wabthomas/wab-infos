import fs from 'node:fs';
const file = 'apps/redaction/src/app/api/redaction/rh/mon-espace/chat/route.ts';
let text = fs.readFileSync(file, 'utf8');
text = text.replace("const identity=await resolveChatIdentity();const person=identity.person;if(!person)return json({error:'Dossier RH indisponible.'},403);", "const identity=await resolveChatIdentity();const person=identity.person;if(!person&&!identity.superAdmin)return json({error:'Dossier RH indisponible.'},403);");
text = text.replace("const client=await db().connect();", "if(!person)return json({error:'Dossier RH indisponible.'},403);\nconst client=await db().connect();", 1);
fs.writeFileSync(file, text, 'utf8');
console.log(text.includes("if(!person&&!identity.superAdmin)") && text.includes("if(!person)return json({error:'Dossier RH indisponible.'},403);\nconst client=await db().connect();") ? 'OK' : 'MISS');
