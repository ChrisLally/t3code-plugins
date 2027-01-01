import * as Schema from "effect/Schema";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { usePlugins, usePluginState } from "./registry";
import { pluginSurface, useSurfaceChoices, type PluginSurfaceId } from "./surfaces";
import type { FrontendPlugin, PluginSidebarAction } from "./types";
import { qualifyContributionId } from "./validate";

const hiddenSchema = Schema.Array(Schema.String);
const noneHidden: readonly string[] = [];
const inlineLimit = 3;

export interface SidebarAction {
  readonly id: string;
  readonly pluginId: string;
  readonly action: PluginSidebarAction;
  /** Absent when the action opens a dialog. */
  readonly surfaceId?: PluginSurfaceId;
}

/** Skips actions for a tab the user turned off in the plugin's settings. */
export function sidebarActions(
  plugins: readonly FrontendPlugin[],
  choices: Readonly<Record<string, boolean>>,
): SidebarAction[] {
  return plugins.flatMap((plugin) =>
    (plugin.contribute?.sidebarActions ?? []).flatMap((action) => {
      const id = qualifyContributionId(plugin.id, action.id);
      if (!("surface" in action.opens)) return [{ id, pluginId: plugin.id, action }];
      const { surface } = action.opens;
      const surfaceId: PluginSurfaceId =
        surface === true ? `plugin:${plugin.id}` : `plugin:${plugin.id}/${surface}`;
      return pluginSurface(surfaceId, plugins, choices)
        ? [{ id, pluginId: plugin.id, action, surfaceId }]
        : [];
    }),
  );
}

/** The overflow button takes one of the slots, so it never replaces a single action. */
export function splitSidebarActions<T>(actions: readonly T[]) {
  const inline = actions.length > inlineLimit ? inlineLimit - 1 : inlineLimit;
  return { inline: actions.slice(0, inline), overflow: actions.slice(inline) };
}

// T3 rejects unknown IDs in its own hidden navigation list, so plugin actions are stored apart.
export function useSidebarActions() {
  const plugins = usePlugins();
  const { catalog } = usePluginState();
  const [choices] = useSurfaceChoices();
  const [hidden, setHidden] = useLocalStorage(
    `frontend.plugins.hiddenSidebarActions.${catalog?.installation}`,
    noneHidden,
    hiddenSchema,
  );
  const actions = sidebarActions(plugins, choices);
  return {
    actions,
    visible: actions.filter(({ id }) => !hidden.includes(id)),
    setVisible: (id: string, visible: boolean) =>
      setHidden((current) => {
        const others = current.filter((value) => value !== id);
        return visible ? others : [...others, id];
      }),
    showAll: () => setHidden([]),
  };
}
