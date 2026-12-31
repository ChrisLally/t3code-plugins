import type * as Worker from "@cloudflare/workers-types";
declare const HTMLRewriter: typeof Worker.HTMLRewriter;
declare const Response: typeof Worker.Response;
declare const caches: Worker.CacheStorage;
import { loadCatalog, loadDetail, ttl, type Plugin } from "./catalog";

// Keep the last successful response available after the five-minute refresh window.
const cacheHeaders = { "Cache-Control": "public, max-age=86400" };

async function catalog(url: URL, ctx: Worker.ExecutionContext, requestedId?: string) {
  const cache = await caches.open("plugin-catalog");
  const key = new URL("/api/catalog", url).href;
  const hit = await cache.match(key);
  async function refresh() {
    const plugins = await loadCatalog();
    // oxlint-disable-next-line effecttsgo/global-date -- The edge cache outlives individual Worker requests.
    const headers = { ...cacheHeaders, "X-Refresh-After": String(Date.now() + ttl * 1000) };
    await cache.put(key, Response.json(plugins, { headers }));
    return plugins;
  }
  if (!hit) return refresh();
  const plugins = await hit.json<Plugin[]>();
  // oxlint-disable-next-line effecttsgo/global-date -- Compare against the cached absolute deadline.
  if (Date.now() >= Number(hit.headers.get("X-Refresh-After"))) {
    // A newly shared URL may be newer than this edge's cached listing.
    if (requestedId && !plugins.some((plugin) => plugin.id === requestedId)) return refresh();
    // Avoid retrying GitHub on every visit during a burst or outage.
    async function refreshInBackground() {
      const marker = key + "/refresh";
      if (await cache.match(marker)) return;
      await cache.put(
        marker,
        new Response("pending", { headers: { "Cache-Control": "public, max-age=30" } }),
      );
      await refresh();
    }
    ctx.waitUntil(
      refreshInBackground().catch((error) => {
        // oxlint-disable-next-line effecttsgo/global-console -- Preserve the last good snapshot on errors.
        console.error("Plugin catalog refresh failed", error);
      }),
    );
  }
  return plugins;
}

async function cachedDetail(url: URL, plugin: Plugin) {
  const cache = await caches.open("plugin-catalog");
  const key = new URL(`/api/catalog/${plugin.sha}/${plugin.id}`, url).href;
  const hit = await cache.match(key);
  if (hit) return hit.json<Awaited<ReturnType<typeof loadDetail>>>();
  const data = await loadDetail(plugin);
  await cache.put(key, Response.json(data, { headers: cacheHeaders }));
  return data;
}

export default {
  async fetch(
    request: Worker.Request,
    env: { ASSETS: Worker.Fetcher },
    ctx: Worker.ExecutionContext,
  ) {
    const url = new URL(request.url);
    const detail = /^\/catalog\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(url.pathname);
    if (!detail && url.pathname !== "/api/catalog") return env.ASSETS.fetch(request);
    if (request.method !== "GET" && request.method !== "HEAD")
      return new Response(null, { status: 405 });
    try {
      const plugins = await catalog(url, ctx, detail?.[1]);
      const headers = { "Cache-Control": "no-store" };
      if (!detail) return Response.json(plugins, { headers });
      const plugin = plugins.find((item) => item.id === detail[1]);
      if (!plugin) return env.ASSETS.fetch(request);
      const [shell, data] = await Promise.all([
        env.ASSETS.fetch(new URL("/plugin-detail/", url).href),
        cachedDetail(url, plugin),
      ]);
      if (!shell.ok) throw Error("Missing plugin detail template");
      return new HTMLRewriter()
        .on("head title", { element: (el) => void el.setInnerContent(plugin.title) })
        .on('meta[property="og:title"], meta[name="twitter:title"]', {
          element: (el) => void el.setAttribute("content", plugin.title),
        })
        .on(
          'meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]',
          {
            element: (el) => void el.setAttribute("content", plugin.description ?? plugin.title),
          },
        )
        .on('link[rel="canonical"]', {
          element: (el) => void el.setAttribute("href", url.origin + url.pathname),
        })
        .on('meta[property="og:url"]', {
          element: (el) => void el.setAttribute("content", url.origin + url.pathname),
        })
        .on("#plugin-data", {
          element: (el) =>
            void el.setInnerContent(JSON.stringify(data).replaceAll("<", "\\u003c"), {
              html: true,
            }),
        })
        .transform(
          new Response(shell.body, {
            headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
          }),
        );
    } catch (error) {
      // oxlint-disable-next-line effecttsgo/global-console -- Report catalog failures in the native runtime.
      console.error("Plugin catalog unavailable", error);
      return new Response("Could not load the community catalog. Please try again shortly.", {
        status: 503,
        headers: { "Cache-Control": "no-store", "Retry-After": "30" },
      });
    }
  },
};
