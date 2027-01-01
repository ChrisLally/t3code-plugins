import { setThreadDetailsItem } from "~/components/chat/threadDetailsItems";
import { getClientSettings, updateClientSettings, useClientSettings } from "~/hooks/useSettings";
import { usePlugins } from "./registry";
import { viewOptions, type PluginSurfaceId } from "./views";

export function useThreadDetailChoices() {
  return useClientSettings((settings) => settings.threadDetailsItems);
}

export function setThreadDetail(id: PluginSurfaceId, visible: boolean) {
  const items = setThreadDetailsItem(getClientSettings(), { id }, visible);
  return updateClientSettings({ threadDetailsItems: items });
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
