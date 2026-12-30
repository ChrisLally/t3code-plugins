import { loadCatalog, loadDetail, ttl } from "./catalog.ts";

// Blume serves the site directly in development, without Cloudflare's asset binding.
export function devCatalog() {
  let current: ReturnType<typeof loadCatalog> | undefined;
  let expires = 0;
  return async (path: string) => {
    if (!current || performance.now() >= expires) {
      expires = performance.now() + ttl * 1000;
      current = loadCatalog().catch((error) => {
        current = undefined;
        throw error;
      });
    }
    const plugins = await current;
    if (path === "/api/catalog") return plugins;
    const plugin = plugins.find((item) => path === "/api/catalog/" + item.id);
    return plugin && loadDetail(plugin);
  };
}
