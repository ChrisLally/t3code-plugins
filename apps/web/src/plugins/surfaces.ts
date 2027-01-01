import * as Schema from "effect/Schema";
import { BlocksIcon } from "lucide-react";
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
import type { FrontendPlugin } from "./types";

export type PluginSurfaceId = `plugin:${string}`;

type Choices = Readonly<Record<string, boolean>>;
const choicesSchema = Schema.Record(Schema.String, Schema.Boolean);
const noChoices: Choices = {};

const choicesKey = (installation: string | undefined) =>
  `frontend.plugins.surfaces.${installation}`;

export function useSurfaceChoices() {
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

/** The tabs a plugin lets users pick, with the saved choice for each. */
export function surfaceOptions({ id: pluginId, contribute }: FrontendPlugin, choices: Choices) {
  return (contribute?.surfaces ?? []).map((surface) => {
    const id: PluginSurfaceId = `plugin:${pluginId}/${surface.id}`;
    return { id, surface, on: choices[id] ?? surface.defaultOn ?? false };
  });
}

function availableSurfaces(plugin: FrontendPlugin, choices: Choices) {
  const single = plugin.htmlSurface ?? plugin.contribute?.surface;
  const id: PluginSurfaceId = `plugin:${plugin.id}`;
  return [
    ...(single ? [{ id, surface: single }] : []),
    ...surfaceOptions(plugin, choices).filter(({ on }) => on),
  ];
}

export const surfacePluginId = (id: PluginSurfaceId) => id.slice("plugin:".length).split("/")[0]!;

export function pluginSurface(
  id: PluginSurfaceId,
  plugins = getRegisteredPlugins(),
  choices: Choices = readChoices(),
) {
  const plugin = plugins.find((item) => item.id === surfacePluginId(id));
  return plugin && availableSurfaces(plugin, choices).find((item) => item.id === id)?.surface;
}

export function pluginSurfaceActions(
  plugins: readonly FrontendPlugin[],
  choices: Choices,
  open?: (id: PluginSurfaceId) => void,
) {
  if (!open) return [];
  return plugins.flatMap((plugin) =>
    availableSurfaces(plugin, choices).map(({ id, surface }) => ({
      // T3 uses label as the action key and to identify its Browser submenu.
      label: id,
      pluginTitle: surface.title,
      icon: BlocksIcon,
      shortcut: "",
      available: true as const,
      disabledReason: "",
      onClick: () => open(id),
    })),
  );
}

export function usePluginSurfaceActions(open?: (id: PluginSurfaceId) => void) {
  const [choices] = useSurfaceChoices();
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
    const changed: Record<string, ThreadRightPanelState> = {};
    for (const [key, thread] of Object.entries(byThreadKey)) {
      const stale = thread.surfaces.filter(
        (tab) => tab.kind === "plugin" && !pluginSurface(tab.id),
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
