import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ContextMenuItem } from "@t3tools/contracts/ipc";
import { useNavigate } from "@tanstack/react-router";
import type { MouseEvent } from "react";
import { RightPanelTabs, type RightPanelTabsProps } from "../../components/RightPanelTabs";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { readLocalApi } from "../../localApi";
import { useRightPanelStore } from "../../rightPanelStore";
import { ManagerPart } from "../manager/ManagerPart";
import { usePlugins } from "../registry";
import {
  type PluginSurfaceId,
  pluginSurface,
  pluginSurfaceActions,
  updateViewChoice,
  useSidebarActions,
  useViewChoices,
  useViewOrder,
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
  const [order] = useViewOrder();
  const { actions: views } = useSidebarActions();
  const navigate = useNavigate();
  const actions = pluginSurfaceActions(
    plugins,
    choices,
    (id) => useRightPanelStore.getState().openPlugin(threadRef, id),
    order,
  );
  const handleContextMenu = async (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const api = readLocalApi();
    if (!api) return;
    const threads = Object.values(useRightPanelStore.getState().byThreadKey);
    const items: ContextMenuItem<PluginSurfaceId | "manage">[] = views
      .filter(({ view }) => view.places.includes("panel"))
      .map(({ id, view, panel, sidebar, sidebarOpens }) => {
        // Without a sidebar shortcut that opens the panel, hiding the view closes its tabs.
        const closesTabs =
          panel &&
          !(sidebar && sidebarOpens === "panel") &&
          threads.some((thread) => thread.surfaces.some((tab) => tab.id === id));
        return {
          id,
          label: view.title,
          checked: panel,
          ...(closesTabs && { detail: "Closes its tabs" }),
        };
      });
    items.push({ id: "manage", label: "Manage plugin views…", separatorBefore: true });
    const choice = await api.contextMenu.show(
      items,
      { x: event.clientX, y: event.clientY },
      contextMenuSourceOf(event),
    );
    if (choice === "manage") void navigate({ to: "/settings/plugins" });
    else if (choice)
      updateViewChoice(choice, { panel: !items.find(({ id }) => id === choice)?.checked });
  };
  const items = (place: "menu" | "launcher") =>
    actions.length ? (
      // Lets every row share one handler without changing the menu's layout.
      <div className="contents" onContextMenu={(event) => void handleContextMenu(event)}>
        <ManagerPart>{(ui) => <ui.PanelItems place={place} items={actions} />}</ManagerPart>
      </div>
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
