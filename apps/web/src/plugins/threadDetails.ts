import { usePlugins } from "./registry";
import { updateViewChoice, useViewChoices, viewOptions, type PluginSurfaceId } from "./views";

export function useThreadDetailChoices(): Readonly<Record<string, boolean>> {
  const [choices] = useViewChoices();
  return Object.fromEntries(
    Object.entries(choices).map(([id, choice]) => [id, choice.threadDetails === true]),
  );
}

export function setThreadDetail(id: PluginSurfaceId, visible: boolean) {
  updateViewChoice(id, { threadDetails: visible });
}

export function useThreadDetailViews() {
  const choices = useThreadDetailChoices();
  return usePlugins().flatMap((plugin) =>
    viewOptions(plugin, {}).flatMap(({ id, pluginId, view }) =>
      "ThreadDetails" in view && view.ThreadDetails
        ? [
            {
              id,
              pluginId,
              title: view.title,
              Component: view.ThreadDetails,
              enabled: choices[id] === true,
            },
          ]
        : [],
    ),
  );
}
