import { loadCatalog, loadDetail, loadImage, ttl, type Plugin, type Listing } from "./catalog.ts";

// Blume serves the site directly in development, without Cloudflare's asset binding.
export function devCatalog() {
  let current: Listing | undefined;
  let pending: Promise<Listing> | undefined;
  let expires = 0;

  function refresh() {
    pending ??= loadCatalog()
      .then((plugins) => {
        current = plugins;
        expires = performance.now() + ttl * 1000;
        return plugins;
      })
      .finally(() => {
        pending = undefined;
      });
    return pending;
  }

  async function load(path: string) {
    const listing = path === "/api/catalog";
    const find = (item: Plugin) => path === "/api/catalog/" + item.id;
    if (!current || performance.now() >= expires) {
      if (!current || (!listing && !current.plugins.some(find))) {
        await refresh();
      } else if (!pending) {
        void refresh().catch((error) => {
          expires = performance.now() + 30000;
          // oxlint-disable-next-line effecttsgo/global-console -- Report failures in the Blume dev server.
          console.error("Plugin catalog refresh failed", error);
        });
      }
    }
    if (listing) return current;
    const plugin = current?.plugins.find(find);
    return plugin && loadDetail(plugin);
  }

  return {
    load,
    async image(id: string, file: string) {
      return loadImage(current ?? (await refresh()), id, file);
    },
  };
}
