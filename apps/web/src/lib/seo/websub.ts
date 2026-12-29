export const WEBSUB_HUBS = [
  'https://pubsubhubbub.appspot.com/',
  'https://pubsubhubbub.superfeedr.com/',
] as const;

export interface WebSubHubStatus {
  hub: string;
  ok: boolean;
  status: number | null;
}

export interface WebSubNotifyResult {
  ok: boolean;
  hubs: WebSubHubStatus[];
}

/**
 * Notifie les hubs WebSub (PubSubHubbub / Google News) qu’un flux RSS vient d’être mis à jour.
 * Permet à Google News / Discover de crawler les nouveaux articles en quelques secondes.
 */
export async function notifyWebSubHubs(feedUrls: string[]): Promise<WebSubNotifyResult> {
  const uniqueFeeds = [...new Set(feedUrls.map((url) => url.trim()).filter(Boolean))];
  if (uniqueFeeds.length === 0) {
    return { ok: false, hubs: [] };
  }

  const tasks: Promise<WebSubHubStatus>[] = [];

  for (const hub of WEBSUB_HUBS) {
    for (const feedUrl of uniqueFeeds) {
      tasks.push(
        (async () => {
          try {
            const body = new URLSearchParams({
              'hub.mode': 'publish',
              'hub.url': feedUrl,
            });
            const response = await fetch(hub, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
              },
              body: body.toString(),
              signal: AbortSignal.timeout(6_000),
            });
            return {
              hub,
              ok: response.ok,
              status: response.status,
            };
          } catch {
            return {
              hub,
              ok: false,
              status: null,
            };
          }
        })()
      );
    }
  }

  const hubs = await Promise.all(tasks);
  return {
    ok: hubs.some((item) => item.ok),
    hubs,
  };
}
