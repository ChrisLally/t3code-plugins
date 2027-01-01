import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { RightPanelTabs, type RightPanelTabsProps } from "../../components/RightPanelTabs";
import { useRightPanelStore } from "../../rightPanelStore";
import { ManagerPart } from "../manager/ManagerPart";
import { usePlugins } from "../registry";
import {
  type PluginSurfaceId,
  pluginSurface,
  pluginSurfaceActions,
  useViewChoices,
} from "../views";

export type RightPanelTabsWithPluginsProps = Omit<RightPanelTabsProps, "additionalSurfaces"> & {
  threadRef: ScopedThreadRef;
};

function renderPluginIcon(id: PluginSurfaceId) {
  return <ManagerPart>{(ui) => <ui.ViewIcon id={id} className="size-3 shrink-0" />}</ManagerPart>;
}

export function RightPanelTabsWithPlugins({ threadRef, ...props }: RightPanelTabsWithPluginsProps) {
  const plugins = usePlugins();
  const [choices] = useViewChoices();
  const actions = pluginSurfaceActions(plugins, choices, (id) =>
    useRightPanelStore.getState().openPlugin(threadRef, id),
  );
  const items = (place: "menu" | "launcher") =>
    actions.length ? (
      <ManagerPart>{(ui) => <ui.PanelItems place={place} items={actions} />}</ManagerPart>
    ) : null;

  return (
    <RightPanelTabs
      {...props}
      additionalSurfaces={{
        menu: items("menu"),
        launcher: items("launcher"),
        title: (id) => pluginSurface(id, plugins, choices)?.title ?? id,
        icon: renderPluginIcon,
      }}
    />
  );
}
