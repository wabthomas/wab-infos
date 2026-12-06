import fs from 'node:fs';
// Préférer le cookie sécurisé __Host- au cookie historique, sinon une ancienne session
// invalide masque la nouvelle après connexion.
{
  const file = 'apps/redaction/src/lib/redaction/strapi-editor.ts';
  let text = fs.readFileSync(file, 'utf8');
  text = text.replace("  return jar.get(REDACTION_COOKIE)?.value ?? jar.get(`__Host-${REDACTION_COOKIE}`)?.value ?? null;", "  return jar.get(`__Host-${REDACTION_COOKIE}`)?.value ?? jar.get(REDACTION_COOKIE)?.value ?? null;");
  fs.writeFileSync(file, text, 'utf8');
  console.log('EDITOR', text.includes("jar.get(`__Host-${REDACTION_COOKIE}`)?.value ?? jar.get(REDACTION_COOKIE)") ? 'OK' : 'MISS');
}
{
  const file = 'apps/redaction/src/lib/redaction/session-cookie.ts';
  let text = fs.readFileSync(file, 'utf8');
  text = text.replace("  return jar.get(REDACTION_COOKIE)?.value ?? jar.get(`__Host-${REDACTION_COOKIE}`)?.value ?? null;", "  return jar.get(`__Host-${REDACTION_COOKIE}`)?.value ?? jar.get(REDACTION_COOKIE)?.value ?? null;");
  text = text.replace("    jar.get(REDACTION_REMEMBER_COOKIE)?.value ?? jar.get(`__Host-${REDACTION_REMEMBER_COOKIE}`)?.value", "    jar.get(`__Host-${REDACTION_REMEMBER_COOKIE}`)?.value ?? jar.get(REDACTION_REMEMBER_COOKIE)?.value");
  fs.writeFileSync(file, text, 'utf8');
  console.log('SESSION', text.includes("jar.get(`__Host-${REDACTION_COOKIE}`)?.value ?? jar.get(REDACTION_COOKIE)") ? 'OK' : 'MISS');
}
