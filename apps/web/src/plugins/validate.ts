import type { ContextMenuItem } from "@t3tools/contracts/ipc";
import type { PluginToolsTab, FrontendPlugin, ViewPlace } from "./types";

/** Every place a view can open, and what a view supports when it leaves out `places`. */
export const viewPlaces: readonly ViewPlace[] = Object.freeze<ViewPlace[]>(["panel", "dialog"]);

function isViewIcon(icon: unknown) {
  if (typeof icon === "function") return true;
  // The full list loads on demand, so an unknown name fails when it renders.
  if (typeof icon === "string") return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(icon);
  if (!icon || typeof icon !== "object") return false;
  if ("$$typeof" in icon) return true;
  const [[kind, image] = [], ...extra] = Object.entries(icon);
  return (
    !extra.length &&
    (kind === "src" || kind === "mask") &&
    typeof image === "string" &&
    /^data:image\/(png|svg\+xml|jpeg|webp)[;,]/.test(image)
  );
}

const contributions = new Set(
  Object.keys({
    views: true,
    appearanceToggles: true,
    messageActions: true,
    selectionMenu: true,
    chatHeader: true,
    composerActions: true,
    composerBanners: true,
    sidebarFooter: true,
    projectSettings: true,
    projectMenu: true,
    toolsWrapper: true,
    toolsTabs: true,
  } satisfies Record<keyof NonNullable<FrontendPlugin["contribute"]>, true>),
);
const PLUGIN_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const HASH_SEGMENT_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const MENU_ACTION_PREFIX = "plugin:";

export function qualifyContributionId(pluginId: string, localId: string): string {
  return `${pluginId}.${localId}`;
}

export function firstHashSegment(hash: string): string {
  const normalized = hash.startsWith("#") ? hash.slice(1) : hash;
  const slashIndex = normalized.indexOf("/");
  return slashIndex === -1 ? normalized : normalized.slice(0, slashIndex);
}

export function matchesToolsTabHash(tab: PluginToolsTab, hash: string): boolean {
  if (!hash) return false;
  if (firstHashSegment(hash) !== tab.hashSegment) return false;
  return tab.matchesHash ? tab.matchesHash(hash) : hash === tab.hashSegment;
}

/**
 * Validates the complete compiled-in plugin registry regardless of current runtime visibility.
 * Rejects duplicate plugin IDs, duplicate qualified contribution IDs, competing exclusive
 * replacements, and ambiguous Tools hash prefixes.
 */
export function validatePlugins(plugins: readonly FrontendPlugin[]): void {
  const seenPluginIds = new Set<string>();
  const seenContributions = new Map<string, string>();
  const layoutOwners = new Map<string, string>();
  const replacementOwners = new Map<string, string>();
  const hashSegmentOwners = new Map<string, string>();

  const claimContribution = (surface: string, pluginId: string, localId: string) => {
    if (!PLUGIN_ID_PATTERN.test(localId)) {
      throw new Error(
        `Invalid contribution id "${localId}" on ${surface} in plugin "${pluginId}".`,
      );
    }
    const qualified = qualifyContributionId(pluginId, localId);
    const key = `${surface}:${qualified}`;
    const existing = seenContributions.get(key);
    if (existing) {
      throw new Error(
        `Plugin conflict: ${surface} contribution "${qualified}" is registered twice by "${existing}" and "${pluginId}".`,
      );
    }
    seenContributions.set(key, pluginId);
  };

  const claimReplacement = (surface: string, pluginId: string) => {
    const existing = replacementOwners.get(surface);
    if (existing) {
      throw new Error(
        `Plugin conflict: replace.${surface} has multiple owners: "${existing}" and "${pluginId}". Only one replacement is permitted.`,
      );
    }
    replacementOwners.set(surface, pluginId);
  };

  const claimHashSegment = (segment: string, owner: string) => {
    if (!HASH_SEGMENT_PATTERN.test(segment)) {
      throw new Error(
        `Invalid Tools hash segment "${segment}" declared by "${owner}". Expected a single lowercase segment.`,
      );
    }
    const existing = hashSegmentOwners.get(segment);
    if (existing) {
      throw new Error(
        `Plugin conflict: Settings → Tools hash segment "${segment}" is claimed by both "${existing}" and "${owner}".`,
      );
    }
    hashSegmentOwners.set(segment, owner);
  };

  for (const plugin of plugins) {
    if (!PLUGIN_ID_PATTERN.test(plugin.id)) {
      throw new Error(
        `Invalid plugin id "${plugin.id}". Expected lowercase alphanumeric segments separated by hyphens.`,
      );
    }
    if (seenPluginIds.has(plugin.id)) {
      throw new Error(`Plugin conflict: duplicate plugin id "${plugin.id}".`);
    }
    seenPluginIds.add(plugin.id);
    if ("Provider" in plugin)
      throw Error(`"${plugin.id}" uses a retired root provider. Install an updated plugin.`);
    if (plugin.Runtime !== undefined && typeof plugin.Runtime !== "function")
      throw Error(`Invalid Runtime component in "${plugin.id}".`);
    if (plugin.SettingsPanel !== undefined && typeof plugin.SettingsPanel !== "function")
      throw Error(`Invalid SettingsPanel component in "${plugin.id}".`);

    for (const key of Object.keys(plugin.contribute ?? {})) {
      if (!contributions.has(key))
        throw Error(`Unknown contribution "${key}" in "${plugin.id}". Update the plugin.`);
    }
    const views = plugin.contribute?.views;
    if (views !== undefined && (!Array.isArray(views) || plugin.htmlSurface))
      throw Error(`Invalid views in "${plugin.id}".`);
    for (const view of views ?? []) {
      claimContribution("views", plugin.id, view?.id);
      const { places = viewPlaces, defaults, icon, dialogSize } = view;
      if (
        typeof view.title !== "string" ||
        !view.title.trim() ||
        typeof view.Component !== "function" ||
        (view.ThreadDetails !== undefined && typeof view.ThreadDetails !== "function") ||
        typeof view.needsChat !== "boolean" ||
        (icon !== undefined && !isViewIcon(icon)) ||
        !Array.isArray(places) ||
        !places.length ||
        new Set(places).size !== places.length ||
        places.some((place) => !viewPlaces.includes(place)) ||
        (dialogSize !== undefined && (dialogSize !== "wide" || !places.includes("dialog"))) ||
        (defaults !== undefined &&
          (!defaults ||
            typeof defaults !== "object" ||
            Array.isArray(defaults) ||
            Object.keys(defaults).some(
              (key) => !["panel", "sidebar", "sidebarOpens"].includes(key),
            ) ||
            (defaults.panel !== undefined && typeof defaults.panel !== "boolean") ||
            (defaults.sidebar !== undefined && typeof defaults.sidebar !== "boolean") ||
            (defaults.panel && !places.includes("panel")) ||
            (defaults.sidebarOpens !== undefined && !places.includes(defaults.sidebarOpens))))
      )
        throw Error(
          `Invalid view "${view.id}" in "${plugin.id}". Check icon, places, dialogSize and defaults.`,
        );
    }

    const toggles = plugin.contribute?.appearanceToggles ?? [];
    if (!Array.isArray(toggles)) throw Error(`Invalid appearance toggles in "${plugin.id}".`);
    for (const toggle of toggles) {
      if (
        typeof toggle?.id !== "string" ||
        typeof toggle.title !== "string" ||
        !toggle.title.trim() ||
        typeof toggle.description !== "string" ||
        !toggle.description.trim() ||
        (toggle.searchTerms !== undefined &&
          (!Array.isArray(toggle.searchTerms) ||
            toggle.searchTerms.some((term: unknown) => typeof term !== "string"))) ||
        typeof toggle.layout !== "string" ||
        !toggle.layout.trim()
      )
        throw Error(`Invalid appearance toggle in "${plugin.id}".`);
      if (typeof toggle.css !== "string" || !toggle.css.trim())
        throw Error(
          `Appearance toggle "${toggle.id}" has no CSS. Update "${plugin.id}" in Settings → Plugins.`,
        );
      claimContribution("appearanceToggles", plugin.id, toggle.id);
      const owner = layoutOwners.get(toggle.layout);
      const qualified = qualifyContributionId(plugin.id, toggle.id);
      if (owner)
        throw Error(
          `Plugin conflict: ${toggle.layout} is claimed by both "${owner}" and "${qualified}".`,
        );
      layoutOwners.set(toggle.layout, qualified);
    }
    for (const slot of ["messageActions", "selectionMenu"] as const) {
      const actions = plugin.contribute?.[slot] ?? [];
      if (!Array.isArray(actions)) throw Error(`Invalid ${slot} in "${plugin.id}".`);
      for (const action of actions) {
        if (
          typeof action?.id !== "string" ||
          typeof action.label !== "string" ||
          !action.label.trim() ||
          typeof action.run !== "function"
        )
          throw Error(`Invalid ${slot} action in "${plugin.id}".`);
        claimContribution(slot, plugin.id, action.id);
      }
    }
    for (const slot of ["chatHeader", "composerActions", "composerBanners"] as const) {
      const items = plugin.contribute?.[slot] ?? [];
      if (!Array.isArray(items)) throw Error(`Invalid ${slot} in "${plugin.id}".`);
      for (const item of items) {
        if (typeof item?.id !== "string" || typeof item.value !== "function")
          throw Error(`Invalid ${slot} contribution in "${plugin.id}".`);
        claimContribution(slot, plugin.id, item.id);
      }
    }
    for (const item of plugin.contribute?.sidebarFooter ?? []) {
      claimContribution("sidebarFooter", plugin.id, item.id);
    }
    for (const item of plugin.contribute?.projectSettings ?? []) {
      claimContribution("projectSettings", plugin.id, item.id);
    }
    for (const item of plugin.contribute?.projectMenu ?? []) {
      claimContribution("projectMenu", plugin.id, item.id);
    }
    for (const item of plugin.contribute?.toolsWrapper ?? []) {
      claimContribution("toolsWrapper", plugin.id, item.id);
    }
    for (const tab of plugin.contribute?.toolsTabs ?? []) {
      claimContribution("toolsTabs", plugin.id, tab.id);
      claimHashSegment(tab.hashSegment, qualifyContributionId(plugin.id, tab.id));
    }

    if (plugin.replace?.settingsAccount) {
      claimReplacement("settingsAccount", plugin.id);
    }
    if (plugin.replace?.accountDialog) {
      claimReplacement("accountDialog", plugin.id);
    }
    if (plugin.replace?.toolsMcpPanel) {
      claimReplacement("toolsMcpPanel", plugin.id);
      for (const segment of plugin.replace.toolsMcpPanel.hashSegments ?? []) {
        claimHashSegment(segment, `${plugin.id}.replace.toolsMcpPanel`);
      }
    }
  }
}

/** Prefixes every menu item ID (including nested submenu children) with the owning plugin ID. */
export function qualifyMenuItems(
  pluginId: string,
  items: readonly ContextMenuItem[],
): ContextMenuItem[] {
  const prefix = `${MENU_ACTION_PREFIX}${pluginId}:`;
  return items.map((item) => ({
    ...item,
    id: `${prefix}${item.id}`,
    ...(item.children ? { children: qualifyMenuItems(pluginId, item.children) } : {}),
  }));
}

export function parseQualifiedMenuAction(
  actionId: string | null,
): { readonly pluginId: string; readonly localId: string } | null {
  if (!actionId || !actionId.startsWith(MENU_ACTION_PREFIX)) return null;
  const rest = actionId.slice(MENU_ACTION_PREFIX.length);
  const sep = rest.indexOf(":");
  if (sep <= 0 || sep === rest.length - 1) return null;
  return {
    pluginId: rest.slice(0, sep),
    localId: rest.slice(sep + 1),
  };
}

/**
 * Preserves only valid Settings → Tools tab or MCP-detail fragments when T3 settings scope changes.
 * One-time settings search targets (e.g. `#mcp-servers`) and hashes on other pages clear to `""`.
 */
export function resolveToolsScopeHash(
  location: { readonly pathname: string; readonly hash: string },
  plugins: readonly FrontendPlugin[],
): string {
  if (location.pathname !== "/settings/tools" || !location.hash) return "";
  const hash = location.hash.startsWith("#") ? location.hash.slice(1) : location.hash;
  if (!hash) return "";

  for (const plugin of plugins) {
    const mcpPanel = plugin.replace?.toolsMcpPanel;
    if (mcpPanel?.matchesHash) {
      const segments = mcpPanel.hashSegments;
      if ((!segments || segments.includes(firstHashSegment(hash))) && mcpPanel.matchesHash(hash)) {
        return hash;
      }
    }
    for (const tab of plugin.contribute?.toolsTabs ?? []) {
      if (matchesToolsTabHash(tab, hash)) {
        return hash;
      }
    }
  }
  return "";
}
