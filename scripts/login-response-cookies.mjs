import fs from 'node:fs';
const file = 'apps/redaction/src/app/api/redaction/auth/login/route.ts';
let text = fs.readFileSync(file, 'utf8');
text = text.replace(`    const jar = await cookies();
    const remember = body.remember !== false;
    const maxAge = remember ? REDACTION_COOKIE_MAX_AGE : REDACTION_COOKIE_MAX_AGE_SESSION;
    const proto = request.headers.get('x-forwarded-proto');
    const session = sessionCookies(jwt, remember, maxAge, proto, request.url);

    jar.set(session.token.name, session.token.value, session.token.options);
    jar.set(session.remember.name, session.remember.value, session.remember.options);

    return NextResponse.json({ user });`, `    const remember = body.remember !== false;
    const maxAge = remember ? REDACTION_COOKIE_MAX_AGE : REDACTION_COOKIE_MAX_AGE_SESSION;
    const proto = request.headers.get('x-forwarded-proto');
    const session = sessionCookies(jwt, remember, maxAge, proto, request.url);

    // Écrire les cookies sur la réponse renvoyée : c'est ce qui garantit qu'ils
    // accompagnent réellement la réponse de connexion.
    const response = NextResponse.json({ user });
    response.cookies.set(session.token.name, session.token.value, session.token.options);
    response.cookies.set(session.remember.name, session.remember.value, session.remember.options);
    return response;`);
fs.writeFileSync(file, text, 'utf8');
console.log(text.includes('response.cookies.set') ? 'OK' : 'MISS');
