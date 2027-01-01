import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { useClosedViewStore } from "../closedViewStore";
import { reopenClosedView } from "../reopenClosedView";
import {
  migratePersistedRightPanelState,
  selectThreadRightPanelState,
  useRightPanelStore,
} from "../rightPanelStore";
import * as pluginSurfaces from "./views";

afterEach(() => {
  vi.restoreAllMocks();
  useClosedViewStore.setState({ entries: [] });
  useRightPanelStore.setState({ byThreadKey: {}, userActionRevisionByThreadKey: {} });
});

it("focuses an existing plugin surface and reopens it after closing", async () => {
  const threadRef = {
    environmentId: "local" as ScopedThreadRef["environmentId"],
    threadId: "thread-1" as ScopedThreadRef["threadId"],
  };
  const panels = useRightPanelStore.getState();
  const current = () =>
    selectThreadRightPanelState(useRightPanelStore.getState().byThreadKey, threadRef);
  const id = "plugin:counter/main";
  panels.openPlugin(threadRef, id);
  panels.openPlugin(threadRef, "plugin:github-dashboard/main");
  panels.openPlugin(threadRef, id);
  expect(current().surfaces).toHaveLength(2);
  expect(current().activeSurfaceId).toBe(id);
  panels.closeSurface(threadRef, id);
  expect(current().activeSurfaceId).toBe("plugin:github-dashboard/main");
  const entry = useClosedViewStore.getState().entries[0]!;
  vi.spyOn(pluginSurfaces, "pluginSurface").mockReturnValueOnce({
    id: "main",
    places: ["panel", "dialog"],
    needsChat: false,
    defaults: undefined,
    icon: undefined,
    title: "Counter",
    html: "",
    revision: "1",
    connect: [],
  });
  expect(await reopenClosedView(entry, { openPreview: vi.fn(), workspaceAvailable: true })).toBe(
    true,
  );
  expect(current().activeSurfaceId).toBe(id);
});

it("restores only well-formed plugin IDs and discards any stored page data", () => {
  const id = "plugin:counter/main";
  const state = migratePersistedRightPanelState({
    byThreadKey: {
      thread: {
        isOpen: true,
        activeSurfaceId: id,
        surfaces: [
          { kind: "plugin", id, html: "stale" },
          { kind: "plugin", id: "plugin:counter" },
          { kind: "plugin", id: "plugin:settings-surfaces/archived" },
          { kind: "plugin", id: "plugin:../unknown" },
          { kind: "plugin", id: "plugin:counter/../unknown" },
        ],
      },
    },
  });
  expect(state.byThreadKey.thread?.surfaces).toEqual([
    { kind: "plugin", id },
    { kind: "plugin", id: "plugin:settings-surfaces/archived" },
  ]);
  expect(state.byThreadKey.thread?.activeSurfaceId).toBe(id);
});

it("keeps panel shortcuts independent of the add menu and place order", () => {
  const view = {
    id: "log",
    title: "Log",
    places: ["dialog", "panel"] as const,
    needsChat: true,
    Component: () => null,
  };
  const plugin = { id: "tabs", contribute: { views: [view] } };
  const id = "plugin:tabs/log";
  expect(pluginSurfaces.viewOptions(plugin, {})[0]).toMatchObject({
    panel: true,
    sidebar: false,
    sidebarOpens: "panel",
  });
  const choices = { [id]: { panel: false, sidebar: true } };
  expect(pluginSurfaces.pluginSurfaceActions([plugin], choices, vi.fn())).toEqual([]);
  expect(pluginSurfaces.pluginSurface(id, [plugin], choices)).toBe(view);
  expect(
    pluginSurfaces.pluginSurface(id, [plugin], {
      [id]: { ...choices[id], sidebarOpens: "dialog" },
    }),
  ).toBeUndefined();
  expect(pluginSurfaces.pluginSurface(id, [], choices)).toBeUndefined();
});
it("moves actions to the overflow menu only when more than three are visible", () => {
  expect(pluginSurfaces.splitSidebarActions([1, 2, 3])).toEqual({
    inline: [1, 2, 3],
    overflow: [],
  });
  expect(pluginSurfaces.splitSidebarActions([1, 2, 3, 4])).toEqual({
    inline: [1, 2],
    overflow: [3, 4],
  });
});

it("limits quick changes to pinned and default shortcuts and resets visibility alone", () => {
  const shared = {
    title: "Demo",
    places: ["panel", "dialog"] as const,
    needsChat: false,
    Component: () => null,
  };
  const plugins = [
    {
      id: "demo",
      contribute: {
        views: [
          { ...shared, id: "pinned" },
          { ...shared, id: "hidden" },
          { ...shared, id: "default", defaults: { sidebar: true } },
        ],
      },
    },
  ];
  const choices = {
    "plugin:demo/pinned": { sidebar: true, panel: false, sidebarOpens: "dialog" as const },
    "plugin:demo/default": { sidebar: false },
  };
  const before = pluginSurfaces.sidebarEntries(plugins, choices);
  expect(before.actions.map((item) => item.view.id)).toEqual(["pinned", "default"]);
  expect(before.visible.map((item) => item.view.id)).toEqual(["pinned"]);
  expect(before.changed).toBe(true);
  const reset = pluginSurfaces.resetSidebar(choices);
  const after = pluginSurfaces.sidebarEntries(plugins, reset);
  expect(after.visible.map((item) => item.view.id)).toEqual(["default"]);
  expect(after.changed).toBe(false);
  expect(pluginSurfaces.viewOptions(plugins[0]!, reset)[0]).toMatchObject({
    sidebar: false,
    panel: false,
    sidebarOpens: "dialog",
  });
});
