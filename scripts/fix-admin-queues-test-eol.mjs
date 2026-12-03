import fs from 'node:fs';
const file = 'tests/rh-admin-queues.test.mjs';
let text = fs.readFileSync(file, 'utf8');
text = text.replace("const [database, route] = await Promise.all([src('lib/redaction/rh/database.ts'), src('app/api/redaction/rh/retraits/route.ts')]);", "const [databaseRaw, route] = await Promise.all([src('lib/redaction/rh/database.ts'), src('app/api/redaction/rh/retraits/route.ts')]);\n  const database = databaseRaw.replace(/\\r\\n/g, '\\n');");
fs.writeFileSync(file, text, 'utf8');
console.log(text.includes('databaseRaw') ? 'OK' : 'MISS');
