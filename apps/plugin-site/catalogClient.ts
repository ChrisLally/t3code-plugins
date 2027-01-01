// oxlint-disable effecttsgo/global-fetch -- The standalone site uses native web APIs without an Effect runtime.
import { catalogSearchText } from "../web/src/plugins/catalog";
import type { Plugin, Listing } from "./catalog";

export function mark(element: HTMLElement, plugin: Plugin) {
  const { icon, images } = plugin;
  if (!icon) return;
  if (typeof icon !== "string" && "mask" in icon) {
    const mask = document.createElement("span");
    mask.style.mask = `url(${images[icon.mask]}) center / contain no-repeat`;
    element.replaceChildren(mask);
    return;
  }
  const img = (path: string, theme = "") => {
    const image = new Image();
    image.alt = "";
    image.src = images[path];
    image.className = theme;
    return image;
  };
  if (typeof icon === "string") element.replaceChildren(img(icon));
  else if ("src" in icon) element.replaceChildren(img(icon.src));
  else element.replaceChildren(img(icon.light, "light"), img(icon.dark, "dark"));
}

export async function populate(root: HTMLElement) {
  const status = root.querySelector<HTMLElement>("[data-load]")!;
  try {
    const data = root.querySelector("#pack-data")?.textContent;
    const listing: Listing = (data && JSON.parse(data)) || (await fetchListing());
    let plugins = listing.plugins;
    const packs = root.querySelector<HTMLTemplateElement>("template[data-packs]");
    if (packs) {
      for (const pack of listing.packs) {
        const card = packs.content.firstElementChild!.cloneNode(true) as HTMLAnchorElement;
        card.href = "/catalog/packs/" + pack.id;
        card.dataset.id = pack.id;
        card.querySelector("strong")!.textContent = pack.title;
        card.querySelector("[data-description]")!.textContent = pack.description;
        card.querySelector("small")!.textContent =
          pack.plugins.length + " " + (pack.plugins.length === 1 ? "plugin" : "plugins");
        card.dataset.search = catalogSearchText(pack.id, pack.title, pack.description, [
          "pack",
          card.querySelector("small")!.textContent!,
        ]);
        packs.before(card);
      }
      packs.remove();
    }
    if (root.hasAttribute("data-pack-page")) {
      const id = location.pathname.split("/").filter(Boolean).at(-1);
      const pack = listing.packs.find((item) => item.id === id);
      if (!pack) throw Error("Unknown plugin pack");
      root.querySelector("h1")!.textContent = pack.title;
      root.querySelector("[data-summary]")!.textContent = pack.description;
      document.title = pack.title + " · Plugin pack";
      plugins = pack.plugins.map((name) => listing.plugins.find((item) => item.id === name)!);
    }
    for (const template of root.querySelectorAll<HTMLTemplateElement>("template[data-plugins]")) {
      const fragment = document.createDocumentFragment();
      for (const [index, plugin] of plugins.entries()) {
        const item = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
        mark(item.querySelector(".mark")!, plugin);
        item.querySelector("strong")!.append(plugin.title);
        item.querySelector("[data-description]")!.textContent = plugin.description ?? "";
        const link = item instanceof HTMLAnchorElement ? item : item.querySelector("a");
        if (link) link.href = "/catalog/" + plugin.id;
        const kind = item.querySelector("[data-kind]");
        if (kind) kind.textContent = plugin.kind;
        const permissions = item.querySelector("[data-access]");
        if (permissions) permissions.textContent = plugin.access;
        item.dataset.id = plugin.id;
        if (item.matches("a, .card"))
          item.dataset.search = catalogSearchText(plugin.id, plugin.title, plugin.description, [
            ...(plugin.keywords ?? []),
            plugin.kind,
          ]);
        const toggle = item.querySelector("input");
        if (toggle) {
          item.hidden = index >= 3;
          toggle.checked = index < 2;
          toggle.setAttribute("aria-label", plugin.title);
        }
        fragment.append(item);
      }
      template.replaceWith(fragment);
    }
    status.remove();
    return true;
  } catch (error) {
    // oxlint-disable-next-line effecttsgo/global-console -- Report catalog failures in the native runtime.
    console.error(error);
    status.removeAttribute("aria-label");
    status.className = "empty";
    status.textContent = "Couldn’t load plugins. ";
    const retry = document.createElement("button");
    retry.textContent = "Retry";
    retry.onclick = () => location.reload();
    status.append(retry);
    return false;
  }
}

async function fetchListing(): Promise<Listing> {
  const response = await fetch("/api/catalog", { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error("Catalog returned " + response.status);
  return response.json();
}
