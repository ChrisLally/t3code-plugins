// oxlint-disable-next-line typescript/triple-slash-reference -- Standalone Worker outside a tsconfig includes ambient asset types explicitly.
/// <reference path="./assets.d.ts" />
import { initWasm } from "@resvg/resvg-wasm";
import wasm from "@resvg/resvg-wasm/index_bg.wasm";
import regular from "../mobile-nitro/src/assets/fonts/DMSans_400Regular.ttf";
import bold from "../mobile-nitro/src/assets/fonts/DMSans_700Bold.ttf";
import logo from "./public/logo.svg";
import { cardImages, renderCard } from "./socialCard";
import type * as Worker from "@cloudflare/workers-types";
declare const HTMLRewriter: typeof Worker.HTMLRewriter;
declare const Response: typeof Worker.Response;
declare const caches: Worker.CacheStorage;
import { loadCatalog, loadDetail, loadImage, ttl, type Plugin, type Listing } from "./catalog";

// Keep the last successful response available after the five-minute refresh window.
const cacheHeaders = { "Cache-Control": "public, max-age=86400" };

async function catalog(
  url: URL,
  ctx: Worker.ExecutionContext,
  requestedId?: string,
  isPack = false,
) {
  const cache = await caches.open("plugin-catalog");
  const key = new URL("/api/catalog-v3", url).href;
  const hit = await cache.match(key);
  async function refresh() {
    const plugins = await loadCatalog();
    // oxlint-disable-next-line effecttsgo/global-date -- The edge cache outlives individual Worker requests.
    const headers = { ...cacheHeaders, "X-Refresh-After": String(Date.now() + ttl * 1000) };
    await cache.put(key, Response.json(plugins, { headers }));
    return plugins;
  }
  if (!hit) return refresh();
  const plugins = await hit.json<Listing>();
  // oxlint-disable-next-line effecttsgo/global-date -- Compare against the cached absolute deadline.
  if (Date.now() >= Number(hit.headers.get("X-Refresh-After"))) {
    // A newly shared URL may be newer than this edge's cached listing.
    if (
      requestedId &&
      !(isPack ? plugins.packs : plugins.plugins).some((plugin) => plugin.id === requestedId)
    )
      return refresh();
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

let renderer: Promise<void> | undefined;

function imagePath(id: string, sha: string) {
  return `/og/catalog/${id}.png?v=${sha}`;
}

async function pluginImage(url: URL, listing: Listing, id: string, file: string) {
  const plugin = listing.plugins.find((item) => item.id === id);
  if (!plugin) return undefined;
  const cache = await caches.open("plugin-images");
  const pinned = new URL(url.pathname, url);
  pinned.searchParams.set("v", plugin.sha);
  const hit = await cache.match(pinned.href);
  if (hit) return hit;
  const found = await loadImage(listing, id, file);
  if (!found) return undefined;
  const response = new Response(found.bytes, {
    headers: {
      "Content-Type": found.type,
      // An open page can request an older revision and receive the current image.
      "Cache-Control":
        url.searchParams.get("v") === plugin.sha
          ? "public, max-age=31536000, immutable"
          : "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
  if (url.searchParams.get("v") === plugin.sha) await cache.put(pinned.href, response.clone());
  return response;
}

function dataUrl({ bytes, type }: { bytes: Uint8Array; type: string }) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `data:${type};base64,${btoa(binary)}`;
}

async function socialImage(url: URL, plugin: Plugin, listing: Listing) {
  const cache = await caches.open("social-cards");
  const key = new URL(imagePath(plugin.id, plugin.sha), url).href;
  if (url.searchParams.get("v") !== plugin.sha) {
    const hit = await cache.match(key);
    if (hit) return hit;
  }
  renderer ??= initWasm(wasm);
  const art = async (file?: string) => {
    const found = file && (await loadImage(listing, plugin.id, file));
    return found ? dataUrl(found) : undefined;
  };
  const files = cardImages(plugin);
  const [icon, shot] = await Promise.all([art(files.icon), art(files.shot), renderer]);
  const fonts = [new Uint8Array(regular), new Uint8Array(bold)];
  const bytes = renderCard(logo, fonts, plugin, { icon, shot });
  const response = new Response(bytes, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=300, s-maxage=86400",
    },
  });
  await cache.put(key, response.clone());
  return response;
}

export default {
  async fetch(
    request: Worker.Request,
    env: { ASSETS: Worker.Fetcher },
    ctx: Worker.ExecutionContext,
  ) {
    const url = new URL(request.url);
    const pack = /^\/catalog\/packs\/([a-z0-9-]+)\/?$/.exec(url.pathname);
    const detail = /^\/catalog\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(url.pathname);
    const image = /^\/og\/catalog\/([a-z0-9-]+)\.png$/.exec(url.pathname);
    const art = /^\/catalog\/images\/([a-z0-9-]+)\/(.+)$/.exec(url.pathname);
    if (!pack && !detail && !image && !art && url.pathname !== "/api/catalog")
      return env.ASSETS.fetch(request);
    if (request.method !== "GET" && request.method !== "HEAD")
      return new Response(null, { status: 405 });
    try {
      // A shared link can still use its pinned image during a GitHub outage.
      const revision = url.searchParams.get("v");
      if (image && revision && /^[a-f0-9]{40}([a-f0-9]{24})?$/.test(revision)) {
        const cache = await caches.open("social-cards");
        const hit = await cache.match(url.origin + imagePath(image[1], revision));
        if (hit) return hit;
      }
      const id = (detail ?? image ?? pack ?? art)?.[1];
      const listing = await catalog(url, ctx, id, !!pack);
      const headers = { "Cache-Control": "no-store" };
      if (art) {
        const found = await pluginImage(url, listing, art[1], art[2]);
        return found ?? new Response("Plugin image not found.", { status: 404, headers });
      }
      if (pack) {
        const group = listing.packs.find((item) => item.id === id);
        if (!group) return new Response("Plugin pack not found.", { status: 404, headers });
        const shell = await env.ASSETS.fetch(new URL("/pack-detail/", url).href);
        if (!shell.ok) throw Error("Missing pack detail template");
        const members = group.plugins.map((name) =>
          listing.plugins.find((item) => item.id === name)!,
        );
        const payload = JSON.stringify({ plugins: members, packs: [group] }).replaceAll(
          "<",
          "\\u003c",
        );
        return new HTMLRewriter()
          .on("head title", { element: (el) => void el.setInnerContent(group.title) })
          .on('link[rel="canonical"]', {
            element: (el) => void el.setAttribute("href", url.origin + url.pathname),
          })
          .on("#pack-data", {
            element: (el) => void el.setInnerContent(payload, { html: true }),
          })
          .transform(
            new Response(shell.body, {
              headers: { "Content-Type": "text/html; charset=utf-8", ...headers },
            }),
          );
      }
      if (!detail && !image) return Response.json(listing, { headers });
      const plugin = listing.plugins.find((item) => item.id === id);
      if (!plugin) return env.ASSETS.fetch(request);
      if (image) return await socialImage(url, plugin, listing);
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
        .on('meta[property="og:image"], meta[name="twitter:image"]', {
          element: (el) =>
            void el.setAttribute("content", url.origin + imagePath(plugin.id, plugin.sha)),
        })
        .on('meta[property="og:image:alt"], meta[name="twitter:image:alt"]', {
          element: (el) => void el.setAttribute("content", `${plugin.title} plugin for T3 Code`),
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
