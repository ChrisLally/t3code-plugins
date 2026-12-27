import { BlocksIcon } from "lucide-react";
import type { ThreadRightPanelState, useRightPanelStore } from "../rightPanelStore";
import {
  getRegisteredPlugins,
  usePlugins,
  pluginSnapshot,
  subscribe as subscribePlugins,
} from "./registry";
import type { FrontendPlugin } from "./types";

export type PluginSurfaceId = `plugin:${string}`;

export function pluginSurface(id: string, plugins = getRegisteredPlugins()) {
  return plugins.find((plugin) => "plugin:" + plugin.id === id)?.htmlSurface;
}

export function pluginSurfaceActions(
  plugins: readonly FrontendPlugin[],
  open?: (id: PluginSurfaceId) => void,
) {
  if (!open) return [];
  return plugins.flatMap(({ id, htmlSurface }) => {
    if (!htmlSurface) return [];
    const surfaceId: PluginSurfaceId = `plugin:${id}`;
    return [
      {
        // T3 uses label as the action key and to identify its Browser submenu.
        label: surfaceId,
        pluginTitle: htmlSurface.title,
        icon: BlocksIcon,
        shortcut: "",
        available: true as const,
        disabledReason: "",
        onClick: () => open(surfaceId),
      },
    ];
  });
}

export function usePluginSurfaceActions(open?: (id: PluginSurfaceId) => void) {
  return pluginSurfaceActions(usePlugins(), open);
}

export function watchPluginTabs(
  store: typeof useRightPanelStore,
  withoutSurfaces: (
    thread: ThreadRightPanelState,
    closing: ReadonlySet<string>,
  ) => ThreadRightPanelState,
) {
  function prunePluginTabs() {
    const registry = pluginSnapshot();
    if (!registry.catalog || registry.busy) return;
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
  return unsubscribePlugins;
}
