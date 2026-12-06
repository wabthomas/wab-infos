import fs from 'node:fs';
const file = 'apps/redaction/src/app/api/redaction/auth/login/route.ts';
const eol = fs.readFileSync(file, 'utf8').includes('\r\n') ? '\r\n' : '\n';
const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
const start = lines.findIndex(line => line.includes('const jar = await cookies()'));
if (start < 0) { console.log('MISS'); process.exit(1); }
lines.splice(start, 10,
  "    const remember = body.remember !== false;",
  "    const maxAge = remember ? REDACTION_COOKIE_MAX_AGE : REDACTION_COOKIE_MAX_AGE_SESSION;",
  "    const proto = request.headers.get('x-forwarded-proto');",
  '    const session = sessionCookies(jwt, remember, maxAge, proto, request.url);',
  '',
  '    // Les cookies doivent être portés par la réponse renvoyée au navigateur.',
  '    const response = NextResponse.json({ user });',
  '    response.cookies.set(session.token.name, session.token.value, session.token.options);',
  '    response.cookies.set(session.remember.name, session.remember.value, session.remember.options);',
  '    return response;',
);
let text = lines.join(eol);
text = text.replace("import { cookies, headers } from 'next/headers';", "import { headers } from 'next/headers';");
fs.writeFileSync(file, text, 'utf8');
console.log('OK');
