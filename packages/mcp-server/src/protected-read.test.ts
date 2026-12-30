import { createServer as httpServer } from "node:http";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { setEgressResolver } from "@hypercrawl/core";
import { readRoute } from "@hypercrawl/bridge";
import { routeToolCall } from "./toolsets.js";
import { createServer } from "./index.js";
import { protectedReader } from "./protected-read.js";

const page = "<main><h1>Example article</h1><p>" + "An example page with enough text for extraction. ".repeat(20) +
  '</p><a href="/skip">excluded</a><a href="/next">next</a><a href="http://elsewhere.test/">other</a></main>';
const cleanup: Array<() => unknown> = [];
beforeEach(() => {
  setEgressResolver(async () => [{ address: "93.184.216.34", family: 4 }]);
  vi.stubEnv("HYPERCRAWL_PROTECTED_PROXY", undefined);
  vi.stubEnv("HYPERCRAWL_METERED_PROXY_PAUSED", "0");
  vi.stubEnv("HYPERCRAWL_METERED_PROXY_PAUSE_FILE", "");
});
afterEach(async () => {
  for (const close of cleanup.splice(0)) await close();
  vi.unstubAllEnvs();
  setEgressResolver(null);
});

async function fixture() {
  const fetchHtml = vi.fn(async () => page);
  const server = createServer({ tenantId: "fixture", version: "test", toolsets: "verbs", fetchHtml,
    registry: { recordRequest: async () => {} } as never });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "read-test", version: "1" });
  await Promise.all([server.connect(a), client.connect(b)]);
  cleanup.push(() => Promise.all([client.close(), server.close()]));
  const read = (args: Record<string, unknown>) => client.callTool({ name: "hypercrawl_read", arguments: args });
  return { client, fetchHtml, read };
}

// Terminate the CONNECT tunnel here. No upstream socket, browser, credentials or paid exit.
async function fakeProxy(status = 200) {
  const requests: string[] = [];
  const proxy = httpServer();
  proxy.on("connect", (req, socket) => {
    socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    socket.once("data", data => {
      const path = String(data).split(" ")[1];
      requests.push(`${req.url}${path}`);
      const robots = path === "/robots.txt";
      const body = robots ? "User-agent: *\nDisallow: /skip" : page;
      socket.end(`HTTP/1.1 ${robots ? 200 : status} Response\r\nContent-Type: text/${robots ? "plain" : "html"}\r\n` +
        "Location: http://elsewhere.test/\r\nConnection: close\r\nContent-Length: " + Buffer.byteLength(body) + "\r\n\r\n" + body);
    });
  });
  await new Promise<void>(resolve => proxy.listen(0, "127.0.0.1", resolve));
  cleanup.push(() => proxy.close());
  const address = proxy.address() as { port: number };
  vi.stubEnv("HYPERCRAWL_PROTECTED_PROXY", "http://127.0.0.1:" + address.port);
  vi.stubEnv("HYPERCRAWL_METERED_PROXY_HOSTS", "127.0.0.1");
  return requests;
}

it("keeps a one-off read on the engine and distinguishes exact host boundaries", async () => {
  const { client, read, fetchHtml } = await fixture();
  expect(client.getInstructions()).toContain("protectIp");
  expect(readRoute({ url: "https://m.Instagram.com./" })).toBe("protected");
  expect(readRoute({ url: "https://www.indeed.com/" })).toBe("protected");
  expect(readRoute({ url: "https://linkedin.com/feed/" })).toBe("device");
  expect((await read({ url: "https://reddit.com.example.test/" })).isError).toBeFalsy();
  expect(fetchHtml).toHaveBeenCalledTimes(1);
});

it("never downgrades missing or paused protection or silently changes identities", async () => {
  const { read, fetchHtml } = await fixture();
  for (const args of [
    { url: "https://x.com/", protectIp: false }, { url: "https://www.linkedin.com/feed/" },
    { url: "https://docs.test/", protectIp: true, public: true }, { url: "https://docs.test/", mode: "site" },
    { url: "https://docs.test/", protectIp: true, actions: [] },
  ]) expect((await read(args)).isError).toBe(true);
  const requests = await fakeProxy();
  vi.stubEnv("HYPERCRAWL_METERED_PROXY_PAUSED", "1");
  expect((await read({ url: "https://reddit.com/" })).isError).toBe(true);
  expect(requests).toEqual([]);
  expect(fetchHtml).not.toHaveBeenCalled();
});

it("pins robots, seed and allowed links to the same proxy, with no direct preflight or sitemap", async () => {
  const requests = await fakeProxy();
  const { read, fetchHtml } = await fixture();
  const result = await read({ url: "http://docs.test/", mode: "site", maxPages: 3 });
  expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
  expect(requests).toEqual(["docs.test:80/robots.txt", "docs.test:80/", "docs.test:80/next"]);
  expect(fetchHtml).not.toHaveBeenCalled();
});

it("protects explicit and automatic page reads from the first request", async () => {
  const requests = await fakeProxy();
  const { read, fetchHtml } = await fixture();
  for (const args of [{ url: "http://docs.gov/", protectIp: true }, { url: "http://reddit.com/" }]) {
    const result = await read(args);
    expect(result._meta).toMatchObject({ via: "protected" });
    expect(result.structuredContent).toEqual({ httpStatus: 200, isError: false });
  }
  expect(requests).toEqual(["docs.gov:80/robots.txt", "docs.gov:80/", "reddit.com:80/robots.txt", "reddit.com:80/"]);
  expect(fetchHtml).not.toHaveBeenCalled();
});

it("reports a protected page refusal, not the status of robots.txt", async () => {
  const requests = await fakeProxy(429);
  const { read } = await fixture();
  const result = await read({ url: "http://docs.test/", protectIp: true });
  expect(result.isError).toBe(true);
  expect(result.structuredContent).toEqual({ httpStatus: 429, isError: true });
  expect(requests).toEqual(["docs.test:80/robots.txt", "docs.test:80/"]);
});

it.each([302, 429])("stops on HTTP %i without retries", async status => {
  const requests = await fakeProxy(status);
  const { read, fetchHtml } = await fixture();
  const result = await read({ url: "http://docs.test/", mode: "site" });
  expect(result.isError).toBe(true);
  expect(JSON.stringify(result.content)).toContain(String(status));
  expect(requests).toEqual(["docs.test:80/robots.txt", "docs.test:80/"]);
  expect(fetchHtml).not.toHaveBeenCalled();
});

it("does not expose proxy errors or use unlisted exits", async () => {
  const env = { HYPERCRAWL_PROTECTED_PROXY: "https://proxy.test", HYPERCRAWL_METERED_PROXY_HOSTS: "other.test" };
  const fetchBytes = vi.fn(async () => { throw new Error("sensitive upstream details"); });
  await expect(protectedReader("https://docs.test/", { env, fetchBytes })).rejects.toThrow("Configure");
  expect(fetchBytes).not.toHaveBeenCalled();
  env.HYPERCRAWL_METERED_PROXY_HOSTS = "proxy.test";
  await expect(protectedReader("https://docs.test/", { env, fetchBytes })).rejects.toThrow(/^Protected exit paused or request failed. No direct fallback\.$/);
});


it("keeps explicit protection on the legacy crawl facade or refuses incompatible modes", () => {
  const args = { url: "https://example.test/", protectIp: true };
  expect(routeToolCall("hypercrawl_crawl", args)).toMatchObject({ args: { protectIp: true } });
  expect(routeToolCall("hypercrawl_crawl", { ...args, mode: "site" })).toMatchObject({ args: { fetchMode: "protected" } });
  for (const mode of ["map", "public"]) {
    expect(routeToolCall("hypercrawl_crawl", { ...args, mode })).toHaveProperty("error");
  }
});
