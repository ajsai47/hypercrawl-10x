import {
  admitMeteredProxy, crawlThrottleFromEnv, DEFAULT_CRAWL_DELAY_MS, fetchDocumentBytes,
  isLinkedInUrl, isMeteredProxy, MAX_ROBOTS_CRAWL_DELAY_MS, parseRobots, robotsCrawlDelaySeconds,
  type DocumentFetcher,
} from "@hypercrawl/core";

// A separate throttle avoids the default throttle's out-of-band robots lookup.
const delays = new Map<string, number>();
const pacing = crawlThrottleFromEnv(process.env, undefined, DEFAULT_CRAWL_DELAY_MS,
  async url => delays.get(new URL(url).origin) ?? 0)!;

export class ProtectedReadError extends Error {}

export async function protectedReader(seed: string, options: {
  env?: NodeJS.ProcessEnv;
  fetchBytes?: DocumentFetcher;
  signal?: AbortSignal;
  onStatus?: (status: number) => void;
} = {}) {
  const env = options.env ?? process.env;
  const proxy = env.HYPERCRAWL_PROTECTED_PROXY?.trim() ?? "";
  if (!proxy || !/^https?:\/\//i.test(proxy) || !isMeteredProxy(proxy, env)) {
    throw new ProtectedReadError("Configure HYPERCRAWL_PROTECTED_PROXY and list its host in HYPERCRAWL_METERED_PROXY_HOSTS. No direct fallback.");
  }
  const origin = new URL(seed).origin;
  function checkTarget(raw: string) {
    const url = new URL(raw);
    if (!["http:", "https:"].includes(url.protocol) || url.origin !== origin || url.username || url.password ||
        url.port || isLinkedInUrl(raw)) throw new ProtectedReadError("Protected reads require one public origin without credentials.");
    return url;
  }
  checkTarget(seed);
  async function get(url: string, robots: boolean) {
    try {
      await admitMeteredProxy(proxy, env);
      await pacing.wait(url);
      options.signal?.throwIfAborted();
      const result = await (options.fetchBytes ?? fetchDocumentBytes)(url, {
        proxy, protectedRead: true, maxBytes: robots ? 512 * 1024 : 2 * 1024 * 1024,
        timeoutMs: robots ? 5000 : 15000, ...(options.signal ? { signal: options.signal } : {}),
      });
      if (!robots) options.onStatus?.(result.status);
      if (robots && (result.status === 404 || result.status === 410)) return "";
      if (result.status < 200 || result.status >= 300) throw new ProtectedReadError(`Protected GET stopped at HTTP ${result.status}.`);
      if (!/^(text\/(html|plain)|application\/xhtml\+xml)\b/i.test(result.contentType)) {
        throw new ProtectedReadError("Protected GET requires a text or HTML response.");
      }
      return new TextDecoder().decode(result.bytes);
    } catch (error) {
      if (error instanceof ProtectedReadError) throw error;
      // Transport errors may include the full proxy URL.
      throw new ProtectedReadError("Protected exit paused or request failed. No direct fallback.");
    }
  }
  const robots = await get(origin + "/robots.txt", true);
  if (/^\s*</.test(robots)) throw new ProtectedReadError("Unexpected HTML at robots.txt. Protected read stopped.");
  const allowed = parseRobots(robots, "hypercrawl");
  const delay = Math.min(MAX_ROBOTS_CRAWL_DELAY_MS, (robotsCrawlDelaySeconds(robots, "hypercrawl") ?? 0) * 1000);
  if (delays.size >= 1000) delays.delete(delays.keys().next().value!);
  delays.set(origin, delay);
  const canRead = (raw: string) => {
    const url = checkTarget(raw);
    return allowed(url.pathname + url.search);
  };
  return {
    canRead,
    async read(raw: string) {
      if (!canRead(raw)) throw new ProtectedReadError("Disallowed by robots.txt.");
      return get(raw, false);
    },
  };
}
