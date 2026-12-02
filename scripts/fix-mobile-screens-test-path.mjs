import fs from 'node:fs';
const file = 'tests/rh-mobile-screens.test.mjs';
let text = fs.readFileSync(file, 'utf8');
text = text.replace("import { readFile, readdir, stat } from 'node:fs/promises';", "import { readFile, readdir, stat } from 'node:fs/promises';\nimport { join } from 'node:path';\nimport { fileURLToPath } from 'node:url';");
text = text.replace("  const root = new URL('../apps/redaction/src/app/(editor)', import.meta.url).pathname;\n  const routes = [...await pageRoutes(`${root}/rh`, '/rh'), ...await pageRoutes(`${root}/mon-rh`, '/mon-rh')]", "  const root = fileURLToPath(new URL('../apps/redaction/src/app/(editor)', import.meta.url));\n  const routes = [...await pageRoutes(join(root, 'rh'), '/rh'), ...await pageRoutes(join(root, 'mon-rh'), '/mon-rh')]");
fs.writeFileSync(file, text, 'utf8');
console.log(text.includes('fileURLToPath') ? 'OK' : 'MISS');
