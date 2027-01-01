import type { ContextMenuItem } from "@t3tools/contracts/ipc";
import type { PluginToolsTab, FrontendPlugin } from "./types";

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

    const surface = plugin.contribute?.surface;
    if (
      surface !== undefined &&
      (plugin.htmlSurface ||
        typeof surface?.title !== "string" ||
        !surface.title.trim() ||
        typeof surface.Component !== "function")
    ) {
      throw Error(`Invalid or conflicting surface in "${plugin.id}".`);
    }

    const surfaces = plugin.contribute?.surfaces ?? [];
    if (!Array.isArray(surfaces) || (surfaces.length && plugin.htmlSurface))
      throw Error(`Invalid or conflicting surfaces in "${plugin.id}".`);
    for (const option of surfaces) {
      claimContribution("surfaces", plugin.id, option?.id);
      if (
        typeof option.title !== "string" ||
        !option.title.trim() ||
        typeof option.Component !== "function" ||
        (option.defaultOn !== undefined && typeof option.defaultOn !== "boolean")
      )
        throw Error(`Invalid surface "${option.id}" in "${plugin.id}".`);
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
    const header = plugin.contribute?.chatHeader ?? [];
    if (!Array.isArray(header)) throw Error(`Invalid chatHeader in "${plugin.id}".`);
    for (const item of header) {
      if (typeof item?.id !== "string" || typeof item.value !== "function")
        throw Error(`Invalid chatHeader contribution in "${plugin.id}".`);
      claimContribution("chatHeader", plugin.id, item.id);
    }
    const actions = plugin.contribute?.sidebarActions ?? [];
    if (!Array.isArray(actions)) throw Error(`Invalid sidebarActions in "${plugin.id}".`);
    for (const action of actions) {
      claimContribution("sidebarActions", plugin.id, action?.id);
      const { label, icon, opens } = action;
      // React also accepts memo and forwardRef objects, which Lucide icons use.
      const validIcon =
        typeof icon === "function" ||
        (typeof icon === "object" && icon !== null && "$$typeof" in icon);
      if (typeof label !== "string" || !label.trim() || !validIcon)
        throw Error(`Sidebar action "${action.id}" in "${plugin.id}" needs a label and an icon.`);
      const target = opens?.surface;
      const known =
        target === true ? surface : surfaces.some((option: { id: string }) => option.id === target);
      if (target === undefined ? typeof opens?.Dialog !== "function" : !known || "Dialog" in opens)
        throw Error(
          `Sidebar action "${action.id}" in "${plugin.id}" must open a Dialog component or one of the plugin's own surfaces.`,
        );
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
