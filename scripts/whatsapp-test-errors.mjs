import fs from 'node:fs';
// 1) Lire les réponses HTML sans les afficher telles quelles.
{
  const file = 'apps/redaction/src/lib/redaction/api-response.ts';
  let text = fs.readFileSync(file, 'utf8');
  text = text.replace(`  } catch {
    const snippet = text.replace(/\\s+/g, ' ').trim().slice(0, 160);
    throw new Error(
      res.ok ? 'Réponse serveur invalide' : snippet || \`Erreur serveur (\${res.status})\`
    );
  }`, `  } catch {
    if (/^\\s*<!doctype html|<html/i.test(text)) {
      throw new Error(\`Réponse serveur non JSON (HTTP \${res.status}). Réessayez ; si le problème persiste, consultez les journaux.\`);
    }
    const snippet = text.replace(/\\s+/g, ' ').trim().slice(0, 160);
    throw new Error(
      res.ok ? 'Réponse serveur invalide' : snippet || \`Erreur serveur (\${res.status})\`
    );
  }`);
  fs.writeFileSync(file, text, 'utf8');
  console.log('API_RESPONSE', text.includes('non JSON') ? 'OK' : 'MISS');
}
// 2) Test WhatsApp : erreurs Meta lisibles et exceptions réseau capturées.
{
  const file = 'apps/redaction/src/lib/redaction/rh/whatsapp-settings.ts';
  let text = fs.readFileSync(file, 'utf8');
  text = text.replace(`  const result = await sendViaMeta(settings, content, number);
  if (!result.ok) return { ok: false, error: result.error ?? 'Envoi refusé par Meta.', templateKey: entry.key };
  return { ok: true, templateKey: entry.key };`, `  let result: WhatsAppSendResult;
  try {
    result = await sendViaMeta(settings, content, number);
  } catch (error) {
    return { ok: false, error: \`Meta injoignable : \${error instanceof Error ? error.name : 'réseau indisponible'}.\`, templateKey: entry.key };
  }
  if (!result.ok) {
    const error = result.status === 404
      ? \`Le modèle « \${entry.key} » n'existe pas ou n'est pas approuvé chez Meta pour la langue « \${entry.language} ». Créez et faites approuver les modèles WhatsApp avant de tester.\`
      : result.error ?? 'Envoi refusé par Meta.';
    return { ok: false, error, templateKey: entry.key };
  }
  return { ok: true, templateKey: entry.key };`);
  fs.writeFileSync(file, text, 'utf8');
  console.log('WHATSAPP_TEST', text.includes("n'existe pas ou n'est pas approuvé") ? 'OK' : 'MISS');
}
// 3) Journaliser le test côté serveur sans exposer le numéro en clair.
{
  const file = 'apps/redaction/src/app/api/redaction/rh/parametres/whatsapp/test/route.ts';
  let text = fs.readFileSync(file, 'utf8');
  text = text.replace(`    const result = await sendWhatsAppTest(to, template);
    if (!result.ok) return json({ error: result.error || 'Envoi de test impossible.' }, 502);
    return json({ ok: true, template: result.templateKey });`, `    const result = await sendWhatsAppTest(to, template);
    console.info('[whatsapp-test]', { template, ok: result.ok, status: result.templateKey ? 'template-known' : 'unknown' });
    if (!result.ok) {
      console.error('[whatsapp-test] échec', { template, error: result.error });
      return json({ error: result.error || 'Envoi de test impossible.' }, 502);
    }
    return json({ ok: true, template: result.templateKey });`);
  fs.writeFileSync(file, text, 'utf8');
  console.log('ROUTE_LOG', text.includes('[whatsapp-test]') ? 'OK' : 'MISS');
}
