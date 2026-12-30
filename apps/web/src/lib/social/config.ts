export const socialConfig = {
  enabled: process.env.SOCIAL_PUBLISH_ENABLED === 'true',
  sendOnPublish: process.env.SOCIAL_SEND_ON_PUBLISH === 'true',
  sendOnYoutube: process.env.SOCIAL_SEND_ON_YOUTUBE !== 'false',
  secret: process.env.SOCIAL_SECRET || process.env.REVALIDATION_SECRET || '',
  siteUrl: (process.env.NEXT_PUBLIC_SITE_URL || 'https://wab-infos.com').replace(/\/$/, ''),
  facebook: {
    pageId: process.env.FACEBOOK_PAGE_ID || '',
    accessToken: process.env.FACEBOOK_PAGE_ACCESS_TOKEN || '',
  },
  x: {
    apiKey: process.env.X_API_KEY || '',
    apiSecret: process.env.X_API_SECRET || '',
    accessToken: process.env.X_ACCESS_TOKEN || '',
    accessTokenSecret: process.env.X_ACCESS_TOKEN_SECRET || '',
    bearerToken: process.env.X_BEARER_TOKEN || '', // lecture seule (stats abonnés), pas pour tweeter
  },
  whatsapp: {
    apiUrl: (process.env.WHAPI_API_URL || 'https://gate.whapi.cloud').replace(/\/$/, ''),
    apiToken: (process.env.WHAPI_API_TOKEN || process.env.WHAPI_TOKEN || '').trim(),
    channelJid: (process.env.WHATSAPP_CHANNEL_JID || '').trim(),
  },
  youtubeClip: {
    enabled: process.env.YOUTUBE_FB_CLIP_ENABLED !== 'false',
    startSec: Math.max(0, Number(process.env.YOUTUBE_FB_CLIP_START_SEC || 15) || 15),
    durationSec: Math.min(
      600,
      Math.max(15, Number(process.env.YOUTUBE_FB_CLIP_DURATION_SEC || 180) || 180)
    ),
    ytDlpPath: process.env.YT_DLP_PATH || '',
    ffmpegPath: process.env.FFMPEG_PATH || '',
    cookiesPath: process.env.YOUTUBE_COOKIES_PATH || '',
    tmpDir: process.env.YOUTUBE_CLIP_TMPDIR || '',
  },
};

export function isFacebookConfigured(): boolean {
  return Boolean(socialConfig.facebook.pageId && socialConfig.facebook.accessToken);
}

export function isXConfigured(): boolean {
  const { apiKey, apiSecret, accessToken, accessTokenSecret } = socialConfig.x;
  return Boolean(apiKey && apiSecret && accessToken && accessTokenSecret);
}

export function isWhatsAppConfigured(): boolean {
  return Boolean(socialConfig.whatsapp.apiToken && socialConfig.whatsapp.channelJid);
}
