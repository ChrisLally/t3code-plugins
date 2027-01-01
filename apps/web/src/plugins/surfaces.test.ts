import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { useClosedViewStore } from "../closedViewStore";
import { reopenClosedView } from "../reopenClosedView";
import {
  migratePersistedRightPanelState,
  selectThreadRightPanelState,
  useRightPanelStore,
} from "../rightPanelStore";
import * as pluginSurfaces from "./surfaces";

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
  const id = "plugin:counter";
  panels.openPlugin(threadRef, id);
  panels.openPlugin(threadRef, "plugin:github-dashboard");
  panels.openPlugin(threadRef, id);
  expect(current().surfaces).toHaveLength(2);
  expect(current().activeSurfaceId).toBe(id);
  panels.closeSurface(threadRef, id);
  expect(current().activeSurfaceId).toBe("plugin:github-dashboard");
  const entry = useClosedViewStore.getState().entries[0]!;
  vi.spyOn(pluginSurfaces, "pluginSurface").mockReturnValueOnce({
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
  const id = "plugin:counter";
  const state = migratePersistedRightPanelState({
    byThreadKey: {
      thread: {
        isOpen: true,
        activeSurfaceId: id,
        surfaces: [
          { kind: "plugin", id, html: "stale" },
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

it("offers only the surfaces a user has turned on, using defaults until they choose", () => {
  const Component = () => null;
  const plugin = {
    id: "tabs",
    contribute: {
      surface: { title: "Always", Component },
      surfaces: [
        { id: "first", title: "First", defaultOn: true, Component },
        { id: "second", title: "Second", Component },
      ],
    },
  };
  const titles = (choices: Record<string, boolean>) =>
    pluginSurfaces
      .pluginSurfaceActions([plugin], choices, vi.fn())
      .map(({ pluginTitle }) => pluginTitle);
  expect(titles({})).toEqual(["Always", "First"]);
  const choices = { "plugin:tabs/first": false, "plugin:tabs/second": true };
  expect(titles(choices)).toEqual(["Always", "Second"]);
  expect(pluginSurfaces.pluginSurface("plugin:tabs/first", [plugin], choices)).toBeUndefined();
  expect(pluginSurfaces.pluginSurface("plugin:tabs/second", [plugin], choices)?.title).toBe(
    "Second",
  );
});
