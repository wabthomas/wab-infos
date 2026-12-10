import fs from 'node:fs';
// 1) Signature : le backend attend `image`, pas `png`.
{
  const file = 'apps/redaction/src/components/redaction/rh/cv-workspace.tsx';
  let text = fs.readFileSync(file, 'utf8');
  text = text.replace("body: JSON.stringify({ mode, png, text }),", "body: JSON.stringify({ mode, image: png, text }),");
  // 2) Soumission : contrat réel {version, certify, place, date, signature{mode,image,text}}.
  const oldSubmit = `        body: JSON.stringify({
          version,
          signatureMode: overview.signature?.mode ?? 'texte',
          signaturePlace: signaturePlace || '',
          declarationAccepted,
        }),`;
  const newSubmit = `        body: JSON.stringify({
          version,
          certify: declarationAccepted,
          place: signaturePlace || workspace?.identity.city || 'Kinshasa',
          date: kinshasaToday(),
          signature: {
            mode: overview.signature?.mode ?? 'texte',
            image: overview.signature?.dataUrl ?? null,
            text: overview.signature?.text ?? null,
          },
        }),`;
  if (!text.includes(oldSubmit)) { console.log('MISS_SUBMIT'); process.exit(1); }
  text = text.replace(oldSubmit, newSubmit);
  fs.writeFileSync(file, text, 'utf8');
  console.log('SIGNATURE/SUBMIT OK');
}
