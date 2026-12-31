// oxlint-disable effecttsgo/global-fetch -- The standalone site uses native web APIs without an Effect runtime.
import type { Plugin } from "./catalog";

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
    const response = await fetch("/api/catalog", { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw Error("Catalog returned " + response.status);
    const plugins: Plugin[] = await response.json();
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
