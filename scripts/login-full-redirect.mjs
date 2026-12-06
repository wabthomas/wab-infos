import fs from 'node:fs';
const file = 'apps/redaction/src/components/redaction/redaction-login-form.tsx';
let text = fs.readFileSync(file, 'utf8');
text = text.replaceAll("      router.replace('/');\n      router.refresh();", "      window.location.assign('/');\n      return;");
text = text.replace("        if (!cancelled && res.ok) router.replace('/');", "        if (!cancelled && res.ok) window.location.assign('/');");
fs.writeFileSync(file, text, 'utf8');
console.log('ASSIGN_COUNT', (text.match(/window\.location\.assign\('\/'\)/g) ?? []).length);
