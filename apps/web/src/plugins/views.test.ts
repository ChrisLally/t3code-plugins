import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { useClosedViewStore } from "../closedViewStore";
import { reopenClosedView } from "../reopenClosedView";
import {
  migratePersistedRightPanelState,
  selectThreadRightPanelState,
  useRightPanelStore,
} from "../rightPanelStore";
import { setThreadDetail, useThreadDetailChoices } from "./threadDetails";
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
it("lets a view without places open in the panel or a dialog", () => {
  const view = { id: "log", title: "Log", needsChat: true, Component: () => null };
  const plugin = { id: "tabs", contribute: { views: [view] } };
  const id = "plugin:tabs/log";
  expect(pluginSurfaces.viewOptions(plugin, {})[0]).toMatchObject({
    view: { ...view, places: ["panel", "dialog"] },
    panel: true,
    sidebar: false,
    sidebarOpens: "panel",
  });
  expect(pluginSurfaces.pluginSurface(id, [plugin], {})?.places).toEqual(["panel", "dialog"]);
  expect(
    pluginSurfaces.viewOptions(plugin, { [id]: { sidebarOpens: "dialog" } })[0]?.sidebarOpens,
  ).toBe("dialog");
});
it("retains explicit sidebar choices until reset and preserves other view settings", () => {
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
    "plugin:demo/pinned": {
      sidebar: true,
      panel: false,
      sidebarOpens: "dialog" as const,
      threadDetails: true,
    },
    "plugin:demo/default": { sidebar: false },
  };
  const before = pluginSurfaces.sidebarEntries(plugins, choices);
  expect(before.actions.map((item) => item.sidebarConfigured)).toEqual([true, false, true]);
  const unchecked = pluginSurfaces.sidebarEntries(plugins, {
    "plugin:demo/pinned": { sidebar: false },
  });
  expect(unchecked.actions[0]).toMatchObject({ sidebarConfigured: true, sidebar: false });
  expect(unchecked.changed).toBe(true);
  expect(before.visible.map((item) => item.view.id)).toEqual(["pinned"]);
  expect(before.changed).toBe(true);
  const reset = pluginSurfaces.resetSidebar(choices);
  expect(reset["plugin:demo/pinned"]).toEqual({
    panel: false,
    sidebarOpens: "dialog",
    threadDetails: true,
  });
  const after = pluginSurfaces.sidebarEntries(plugins, reset);
  expect(after.visible.map((item) => item.view.id)).toEqual(["default"]);
  expect(after.changed).toBe(false);
  expect(pluginSurfaces.viewOptions(plugins[0]!, reset)[0]).toMatchObject({
    sidebar: false,
    panel: false,
    sidebarOpens: "dialog",
  });
});

it("keeps Thread details off until chosen and keeps other choices when one changes", () => {
  const read = () => {
    let result: unknown[] = [];
    renderToStaticMarkup(
      createElement(() => {
        result = [pluginSurfaces.useViewChoices()[0], useThreadDetailChoices()];
        return null;
      }),
    );
    return result;
  };
  const first = "plugin:demo/first";
  const second = "plugin:demo/second";
  const panelChoices = { panel: false, sidebarOpens: "dialog" } as const;
  pluginSurfaces.updateViewChoice(first, panelChoices);
  setThreadDetail(second, true);
  expect(read()[1]).toEqual({ [first]: false, [second]: true });
  setThreadDetail(first, true);
  pluginSurfaces.updateViewChoice(first, { sidebar: true });
  setThreadDetail(second, false);
  expect(read()).toEqual([
    {
      [first]: { ...panelChoices, threadDetails: true, sidebar: true },
      [second]: { threadDetails: false },
    },
    { [first]: true, [second]: false },
  ]);
});

it("keeps the user's order as views and plugins come and go, and resets it with the sidebar", () => {
  const plugin = (id: string, ...views: string[]) => ({
    id,
    contribute: {
      views: views.map((view) => ({
        id: view,
        title: view,
        needsChat: false,
        Component: () => null,
        defaults: { sidebar: true },
      })),
    },
  });
  const a = plugin("a", "one", "two");
  const b = plugin("b", "three");
  const ids = ["plugin:a/one", "plugin:a/two", "plugin:b/three"];
  const [one, two, three] = ids as [string, string, string];
  const shown = (plugins: (typeof a)[], order: readonly string[]) =>
    pluginSurfaces.sidebarEntries(plugins, {}, order).visible.map((item) => item.id);
  expect(shown([a, b], [])).toEqual(ids);

  const first = pluginSurfaces.moveView([], ids, three, one);
  expect(shown([a, b], first)).toEqual([three, one, two]);
  expect(pluginSurfaces.moveView(first, ids, three, two)).toEqual([one, two, three]);
  expect(
    pluginSurfaces.pluginSurfaceActions([a, b], {}, vi.fn(), first).map((item) => item.id),
  ).toEqual([three, one, two]);

  // Moving something while a plugin is off keeps that plugin's place. New views go last.
  const whileOff = pluginSurfaces.moveView(first, [one, two], two, one);
  expect(whileOff).toEqual([three, two, one]);
  expect(shown([plugin("c", "new"), a, b], whileOff)).toEqual([three, two, one, "plugin:c/new"]);

  expect(pluginSurfaces.sidebarEntries([a, b], {}, first).changed).toBe(true);
  expect(pluginSurfaces.sidebarEntries([a, b], {}).changed).toBe(false);
});
