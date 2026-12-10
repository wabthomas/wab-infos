import fs from 'node:fs';
const file = 'apps/redaction/src/app/api/redaction/rh/cv/[id]/route.ts';
let text = fs.readFileSync(file, 'utf8');
text = text.replace('    return json(workspace);', '    return json({ workspace });');
fs.writeFileSync(file, text, 'utf8');
console.log(text.includes('return json({ workspace })') ? 'OK' : 'MISS');
