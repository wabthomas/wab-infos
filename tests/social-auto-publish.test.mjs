import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import {
  buildFacebookMessage,
  buildXMessage,
  buildYoutubeClipFacebookComment,
  buildYoutubeClipFacebookDescription,
  buildYoutubeFacebookMessage,
  buildYoutubeXMessage,
} from '../apps/web/src/lib/social/build-post.ts';

const read = (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');

test('formatage des posts Facebook & X (articles + vidéos YouTube)', () => {
  const fb = buildFacebookMessage('RDC : accord diplomatique signé à Kinshasa', 'Un texte détaillé pour les lecteurs.');
  assert.match(fb, /RDC : accord diplomatique signé à Kinshasa/);
  assert.match(fb, /Un texte détaillé/);

  const longTitle = 'RDC : '.padEnd(300, 'actualite ');
  const xMsg = buildXMessage(longTitle, 'https://wab-infos.com/politique/test-article');
  assert.ok(xMsg.endsWith('\n\nhttps://wab-infos.com/politique/test-article'));
  // Partie texte + t.co (23) <= 280
  const textPart = xMsg.split('\n\n')[0];
  assert.ok(textPart.length + 2 + 23 <= 280);

  const ytFb = buildYoutubeFacebookMessage(
    'Situation sécuritaire à Uvira',
    `Un point complet de la rédaction sur place avec nos reporters.\nWab-infos TV (@WabinfosTV) est votre média de référence.\nS'abonner : https://bit.ly/x\n#WabinfosTV #rdc`,
  );
  assert.match(ytFb, /📺 Wab-infos TV — Situation sécuritaire à Uvira/);
  assert.match(ytFb, /point complet de la rédaction/);
  assert.doesNotMatch(ytFb, /votre média de référence/i);
  assert.doesNotMatch(ytFb, /#WabinfosTV/);

  const ytX = buildYoutubeXMessage(
    'Édition spéciale Wab-infos TV sur la situation économique à Kinshasa et dans les provinces',
    'https://wab-infos.com/tv/v/ynmBabDhz-E',
  );
  assert.match(ytX, /^📺 Wab-infos TV — /);
  assert.ok(ytX.endsWith('\n\nhttps://wab-infos.com/tv/v/ynmBabDhz-E'));
});

test('Facebook, X, config, déduplication YouTube et endpoints API conformes', async () => {
  const [config, fb, x, ytLog, ytPub, ytWebhook, pubVideoRoute, healthRoute] = await Promise.all([
    read('apps/web/src/lib/social/config.ts'),
    read('apps/web/src/lib/social/facebook.ts'),
    read('apps/web/src/lib/social/x.ts'),
    read('apps/web/src/lib/social/youtube-social-log.ts'),
    read('apps/web/src/lib/social/publish-youtube-videos.ts'),
    read('apps/web/src/app/api/webhooks/youtube/route.ts'),
    read('apps/web/src/app/api/social/publish-video/route.ts'),
    read('apps/web/src/app/api/social/health/route.ts'),
  ]);

  assert.match(config, /https:\/\/wab-infos\.com/);
  assert.match(config, /sendOnYoutube/);

  assert.match(fb, /verifyFacebookCredentials/);
  assert.match(fb, /error_subcode/);
  assert.match(x, /https:\/\/api\.x\.com\/2\/tweets/);
  assert.match(x, /verifyXCredentials/);
  assert.match(x, /data\.detail/);

  assert.match(ytLog, /fb:/);
  assert.match(ytLog, /x:/);
  assert.match(ytLog, /\/youtube-push-logs/);
  assert.match(ytPub, /claimYoutubeSocialSend/);
  assert.match(ytPub, /releaseYoutubeSocialClaim/);
  assert.match(ytPub, /postToFacebook/);
  assert.match(ytPub, /postToX/);

  assert.match(ytWebhook, /publishNewYoutubeVideoSocials/);
  assert.match(ytWebhook, /revalidatePath\('\/tv'\)/);
  assert.match(ytWebhook, /revalidatePath\('\/sitemap-videos\.xml'\)/);

  assert.match(pubVideoRoute, /hasValidInternalSecret/);
  assert.match(pubVideoRoute, /publishNewYoutubeVideoSocials/);
  assert.match(healthRoute, /verifyFacebookCredentials/);
  assert.match(healthRoute, /verifyXCredentials/);
  assert.match(healthRoute, /isYoutubeClipperAvailable/);
});

test('clipper YouTube 9:16 (3 min, saut intro 15 s) + upload Facebook /videos + 1er commentaire', async () => {
  const clipDesc = buildYoutubeClipFacebookDescription(
    'Direct Kinshasa : le gouvernement présente les mesures économiques',
    'https://wab-infos.com/tv/v/ynmBabDhz-E',
    'Analyse des mesures annoncées.\n#WabinfosTV',
  );
  assert.match(clipDesc, /📺 Wab-infos TV — Direct Kinshasa/);
  assert.match(clipDesc, /Analyse des mesures/);
  assert.match(clipDesc, /Regardez la vidéo en intégralité sur Wab-infos TV : https:\/\/wab-infos\.com\/tv\/v\/ynmBabDhz-E/);

  const clipComment = buildYoutubeClipFacebookComment('https://wab-infos.com/tv/v/ynmBabDhz-E');
  assert.match(clipComment, /https:\/\/wab-infos\.com\/tv\/v\/ynmBabDhz-E/);

  const [config, fb, clipper, ytPub] = await Promise.all([
    read('apps/web/src/lib/social/config.ts'),
    read('apps/web/src/lib/social/facebook.ts'),
    read('apps/web/src/lib/social/youtube-clipper.ts'),
    read('apps/web/src/lib/social/publish-youtube-videos.ts'),
  ]);

  assert.match(config, /YOUTUBE_FB_CLIP_START_SEC \|\| 15/);
  assert.match(config, /YOUTUBE_FB_CLIP_DURATION_SEC \|\| 180/);
  assert.match(fb, /postVideoToFacebook/);
  assert.match(fb, /graph-video\.facebook\.com\/v21\.0\/\$\{pageId\}\/videos/);
  assert.match(fb, /waitForFacebookVideoReady/);
  assert.doesNotMatch(fb, /post_id \?\? `\$\{pageId\}_\$\{data\.id\}`/);
  assert.match(fb, /commentOnFacebookObject/);
  assert.match(fb, /\/comments/);
  assert.match(clipper, /createYoutubeVerticalClip/);
  assert.match(clipper, /scale=720:1280/);
  assert.match(clipper, /boxblur=10:2/);
  assert.match(clipper, /--download-sections/);
  assert.match(clipper, /cleanup/);
  assert.match(ytPub, /inFlightYoutubeSocial/);
  assert.match(ytPub, /postVideoToFacebook/);
  assert.match(ytPub, /waitForFacebookVideoReady\(upload\.videoId/);
  assert.match(ytPub, /commentOnFacebookObject\(upload\.videoId/);
  assert.match(ytPub, /clipFallbackReason/);
});
