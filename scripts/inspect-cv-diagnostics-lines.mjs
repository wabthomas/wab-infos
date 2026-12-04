import fs from 'node:fs';
for (const [name,file,needle] of [['CV','apps/redaction/src/components/redaction/rh/cv-workspace.tsx','const response = await fetch(`/api/redaction/rh/cv/${id}`)'],['API','apps/redaction/src/app/api/redaction/rh/cv/[id]/route.ts',"catch (error)"]]) {
  console.log('===',name);
  const lines=fs.readFileSync(file,'utf8').split(/\r?\n/);
  lines.forEach((l,i)=>{ if(l.includes(needle)||l.includes("Chargement impossible")) console.log(i+1, JSON.stringify(l)); });
}
