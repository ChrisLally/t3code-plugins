import { expect, it } from "vite-plus/test";
import { sidebarActions, splitSidebarActions } from "./sidebarActions";
import type { FrontendPlugin } from "./types";

const Component = () => null;

it("opens the owning plugin's surface and drops actions for a tab the user turned off", () => {
  const plugin = (id: string): FrontendPlugin => ({
    id,
    contribute: {
      surfaces: [{ id: "log", title: "Log", Component, defaultOn: true }],
      sidebarActions: [
        { id: "log", label: "Log", icon: Component, opens: { surface: "log" } },
        { id: "note", label: "Note", icon: Component, opens: { Dialog: Component } },
      ],
    },
  });
  const ids = (choices: Record<string, boolean>) =>
    sidebarActions([plugin("one"), plugin("two")], choices).map(({ id, surfaceId }) => [
      id,
      surfaceId,
    ]);
  expect(ids({})).toEqual([
    ["one.log", "plugin:one/log"],
    ["one.note", undefined],
    ["two.log", "plugin:two/log"],
    ["two.note", undefined],
  ]);
  expect(ids({ "plugin:one/log": false }).map(([id]) => id)).toEqual([
    "one.note",
    "two.log",
    "two.note",
  ]);
});

it("moves actions to the overflow menu only when more than three are visible", () => {
  expect(splitSidebarActions([1, 2, 3])).toEqual({ inline: [1, 2, 3], overflow: [] });
  expect(splitSidebarActions([1, 2, 3, 4])).toEqual({ inline: [1, 2], overflow: [3, 4] });
});
