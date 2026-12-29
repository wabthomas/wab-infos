import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const readWeb = (path) => readFile(new URL(`../apps/web/${path}`, import.meta.url), 'utf8');

test('footer du site public branché sur les icônes Flaticon', async () => {
  const [pkg, layout, footer, iconComponent] = await Promise.all([
    readWeb('package.json'),
    readWeb('src/app/layout.tsx'),
    readWeb('src/components/layout/footer.tsx'),
    readWeb('src/components/ui/flaticon-social.tsx'),
  ]);

  assert.match(pkg, /"@flaticon\/flaticon-uicons"/);
  assert.match(layout, /@flaticon\/flaticon-uicons\/css\/brands\/all\.css/);
  assert.match(layout, /@flaticon\/flaticon-uicons\/css\/regular\/rounded\.css/);
  assert.match(iconComponent, /fi-brands-whatsapp/);
  assert.match(iconComponent, /fi-brands-facebook/);
  assert.match(iconComponent, /fi-brands-twitter-alt/);
  assert.match(iconComponent, /fi-brands-youtube/);
  assert.match(iconComponent, /fi-brands-tik-tok/);
  assert.match(footer, /FlaticonSocialIcon/);
  assert.doesNotMatch(footer, /SOCIAL_ABBR/);
});
