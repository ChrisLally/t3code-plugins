import type * as Worker from "@cloudflare/workers-types";
declare const HTMLRewriter: typeof Worker.HTMLRewriter;
declare const Response: typeof Worker.Response;
declare const caches: Worker.CacheStorage;
import { loadCatalog, loadDetail, ttl, type Plugin } from "./catalog";

async function cached<T>(key: URL, load: () => Promise<T>): Promise<T> {
  const cache = await caches.open("plugin-catalog");
  const hit = await cache.match(key.href);
  if (hit) return hit.json<T>();
  const value = await load();
  await cache.put(
    key.href,
    Response.json(value, {
      headers: { "Cache-Control": "public, max-age=" + ttl },
    }),
  );
  return value;
}

export default {
  async fetch(request: Worker.Request, env: { ASSETS: Worker.Fetcher }) {
    const url = new URL(request.url);
    const detail = /^\/catalog\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(url.pathname);
    if (!detail && url.pathname !== "/api/catalog") return env.ASSETS.fetch(request);
    if (request.method !== "GET" && request.method !== "HEAD")
      return new Response(null, { status: 405 });
    try {
      const plugins = await cached<Plugin[]>(new URL("/api/catalog", url), loadCatalog);
      const headers = { "Cache-Control": "no-store" };
      if (!detail) return Response.json(plugins, { headers });
      const plugin = plugins.find((item) => item.id === detail[1]);
      if (!plugin) return env.ASSETS.fetch(request);
      const [shell, data] = await Promise.all([
        env.ASSETS.fetch(new URL("/plugin-detail/", url).href),
        cached(new URL(`/api/catalog/${plugin.sha}/${plugin.id}`, url), () => loadDetail(plugin)),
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
