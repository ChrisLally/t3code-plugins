import * as Schema from "effect/Schema";

import {
  readLocalStorageValue,
  subscribeLocalStorageKey,
  useLocalStorage,
} from "../hooks/useLocalStorage";
import type { ThreadRightPanelState, useRightPanelStore } from "../rightPanelStore";
import {
  getRegisteredPlugins,
  usePlugins,
  usePluginState,
  pluginSnapshot,
  subscribe as subscribePlugins,
} from "./registry";
import type { FrontendPlugin, ViewPlace } from "./types";

export type PluginSurfaceId = `plugin:${string}/${string}`;
const choicesSchema = Schema.Record(
  Schema.String,
  Schema.Struct({
    panel: Schema.optional(Schema.Boolean),
    sidebar: Schema.optional(Schema.Boolean),
    sidebarOpens: Schema.optional(Schema.Literals(["panel", "dialog"])),
  }),
);
type Choices = typeof choicesSchema.Type;
const noChoices: Choices = {};

const choicesKey = (installation: string | undefined) => `frontend.plugins.views.${installation}`;

export function useViewChoices() {
  const { catalog } = usePluginState();
  return useLocalStorage(choicesKey(catalog?.installation), noChoices, choicesSchema);
}

function readChoices() {
  return readLocalStorageValue(
    choicesKey(pluginSnapshot().catalog?.installation),
    noChoices,
    choicesSchema,
  );
}

export function pluginViews(plugin: FrontendPlugin) {
  const html = plugin.htmlSurface;
  return html
    ? [
        {
          ...html,
          id: "main",
          needsChat: false,
          places: ["panel", "dialog"] as readonly ViewPlace[],
          defaults: undefined,
          icon: undefined,
        },
      ]
    : (plugin.contribute?.views ?? []);
}
export function viewOptions(plugin: FrontendPlugin, choices: Choices) {
  return pluginViews(plugin).map((view) => {
    const id: PluginSurfaceId = `plugin:${plugin.id}/${view.id}`;
    const saved = choices[id];
    const supportsPanel = view.places.includes("panel");
    const defaultSidebar = view.defaults?.sidebar ?? !supportsPanel;
    const panel = supportsPanel && (saved?.panel ?? view.defaults?.panel ?? true);
    const sidebar = saved?.sidebar ?? defaultSidebar;
    const sidebarOpens =
      saved?.sidebarOpens && view.places.includes(saved.sidebarOpens)
        ? saved.sidebarOpens
        : (view.defaults?.sidebarOpens ?? (supportsPanel ? "panel" : "dialog"));
    return { id, pluginId: plugin.id, view, panel, sidebar, sidebarOpens, defaultSidebar };
  });
}
export type SidebarAction = ReturnType<typeof viewOptions>[number];
export function sidebarEntries(plugins: readonly FrontendPlugin[], choices: Choices) {
  const actions = plugins
    .flatMap((plugin) => viewOptions(plugin, choices))
    .filter((item) => item.sidebar || item.defaultSidebar);
  return {
    actions,
    visible: actions.filter((item) => item.sidebar),
    changed: actions.some((item) => item.sidebar !== item.defaultSidebar),
  };
}

export function resetSidebar(choices: Choices): Choices {
  return Object.fromEntries(
    Object.entries(choices).map(([id, { panel, sidebarOpens }]) => [id, { panel, sidebarOpens }]),
  );
}

export function useSidebarActions() {
  const [choices, set] = useViewChoices();
  return {
    ...sidebarEntries(usePlugins(), choices),
    resetLabel: "Restore default navigation entries",
    setVisible: (id: string, sidebar: boolean) =>
      set((current) => ({ ...current, [id]: { ...current[id], sidebar } })),
    reset: () => set(resetSidebar),
  };
}

const inlineLimit = 3;
/** The overflow button takes one of the slots, so it never replaces a single action. */
export function splitSidebarActions<T>(actions: readonly T[]) {
  const inline = actions.length > inlineLimit ? inlineLimit - 1 : inlineLimit;
  return { inline: actions.slice(0, inline), overflow: actions.slice(inline) };
}

export const surfacePluginId = (id: PluginSurfaceId) => id.slice("plugin:".length).split("/")[0]!;

export function pluginSurface(
  id: PluginSurfaceId,
  plugins = getRegisteredPlugins(),
  choices: Choices = readChoices(),
) {
  const plugin = plugins.find((item) => item.id === surfacePluginId(id));
  return (
    plugin &&
    viewOptions(plugin, choices).find(
      (item) => item.id === id && (item.panel || (item.sidebar && item.sidebarOpens === "panel")),
    )?.view
  );
}

export function pluginSurfaceActions(
  plugins: readonly FrontendPlugin[],
  choices: Choices,
  open?: (id: PluginSurfaceId) => void,
) {
  if (!open) return [];
  return plugins.flatMap((plugin) =>
    viewOptions(plugin, choices)
      .filter((item) => item.panel)
      .map(({ id, view: surface }) => ({
        // T3 uses label as the action key and to identify its Browser submenu.
        label: id,
        pluginTitle: surface.title,
        viewId: id,
        shortcut: "",
        available: true as const,
        disabledReason: "",
        onClick: () => open(id),
      })),
  );
}

export function usePluginSurfaceActions(open?: (id: PluginSurfaceId) => void) {
  const [choices] = useViewChoices();
  return pluginSurfaceActions(usePlugins(), choices, open);
}

export function watchPluginTabs(
  store: typeof useRightPanelStore,
  withoutSurfaces: (
    thread: ThreadRightPanelState,
    closing: ReadonlySet<string>,
  ) => ThreadRightPanelState,
) {
  let watchedKey: string | undefined;
  let unsubscribeChoices = () => {};
  function prunePluginTabs() {
    const registry = pluginSnapshot();
    if (!registry.catalog || registry.busy) return;
    const key = choicesKey(registry.catalog.installation);
    if (key !== watchedKey) {
      unsubscribeChoices();
      unsubscribeChoices = subscribeLocalStorageKey(key, prunePluginTabs);
      watchedKey = key;
    }
    const { byThreadKey } = store.getState();
    const choices = readChoices();
    const registryPlugins = getRegisteredPlugins();
    const changed: Record<string, ThreadRightPanelState> = {};
    for (const [key, thread] of Object.entries(byThreadKey)) {
      const stale = thread.surfaces.filter(
        (tab) => tab.kind === "plugin" && !pluginSurface(tab.id, registryPlugins, choices),
      );
      if (stale.length) changed[key] = withoutSurfaces(thread, new Set(stale.map((tab) => tab.id)));
    }
    if (Object.keys(changed).length)
      store.setState({ byThreadKey: { ...byThreadKey, ...changed } });
  }
  const unsubscribePlugins = subscribePlugins(prunePluginTabs);

  prunePluginTabs();
  return () => {
    unsubscribePlugins();
    unsubscribeChoices();
  };
}
