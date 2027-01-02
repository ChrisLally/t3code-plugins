import { expect, it } from "vite-plus/test";
import type { FrontendPlugin } from "./types";
import {
  parseQualifiedMenuAction,
  qualifyMenuItems,
  resolveToolsScopeHash,
  validatePlugins,
} from "./validate";

function tab(id: string) {
  return { id, label: id, hashSegment: id, Component: () => null };
}

const workspace: FrontendPlugin = {
  id: "workspace",
  contribute: { toolsTabs: [tab("apps")] },
  replace: {
    accountDialog: () => null,
    toolsMcpPanel: {
      Component: () => null,
      hashSegments: ["servers"],
      matchesHash: (hash) => hash.startsWith("servers/"),
    },
  },
};

it("rejects retired root providers and conflicting contribution owners", () => {
  const old = { id: "previous", Provider: () => null };
  expect(() => validatePlugins([old])).toThrow(/updated plugin/);
  expect(() => validatePlugins([workspace, workspace])).toThrow(/duplicate plugin id/);
  const widget = { id: "widget", value: () => null };
  expect(() =>
    validatePlugins([{ id: "alpha", contribute: { sidebarFooter: [widget, widget] } }]),
  ).toThrow(/alpha\.widget/);
  expect(() =>
    validatePlugins([{ id: "alpha", contribute: { chatHeader: [widget, widget] } }]),
  ).toThrow(/chatHeader.*alpha\.widget/);
  const other = { id: "other", replace: { accountDialog: () => null } };
  expect(() => validatePlugins([workspace, other])).toThrow(/accountDialog.*workspace.*other/);
});

it("prevents a tab from taking another plugin's tab or MCP detail route", () => {
  for (const id of ["apps", "servers"]) {
    const other = { id: "other", contribute: { toolsTabs: [tab(id)] } };
    expect(() => validatePlugins([workspace, other])).toThrow(/hash segment.*workspace.*other/);
  }
});

it("routes nested menu actions to the owning plugin even when local IDs match", () => {
  const child = { id: "toggle:ws_1", label: "Team A" };
  for (const pluginId of ["workspace", "linear"]) {
    const [group] = qualifyMenuItems(pluginId, [
      { id: "group", label: "Workspaces", children: [child] },
    ]);
    expect(parseQualifiedMenuAction(group!.children![0]!.id)).toEqual({
      pluginId,
      localId: child.id,
    });
  }
  expect(parseQualifiedMenuAction("project-settings")).toBeNull();
});

it("retains active Tools routes across scope changes and clears stale or unrelated targets", () => {
  const linear = {
    id: "linear",
    contribute: {
      toolsTabs: [{ ...tab("issues"), matchesHash: (hash: string) => hash.startsWith("issues/") }],
    },
  };
  const plugins = [workspace, linear];
  validatePlugins(plugins);
  const resolve = (hash: string, pathname = "/settings/tools") =>
    resolveToolsScopeHash({ pathname, hash }, plugins);
  for (const hash of ["apps", "issues/team", "servers/team/details"])
    expect(resolve(hash)).toBe(hash);
  expect(resolve("mcp-servers")).toBe("");
  expect(resolve("apps", "/settings/general")).toBe("");
  expect(resolveToolsScopeHash({ pathname: "/settings/tools", hash: "apps" }, [])).toBe("");
});

it("scopes message and selection actions to each plugin and slot", () => {
  const action = { id: "save", label: "Save", run: () => {} };
  const contribute = { messageActions: [action], selectionMenu: [action] };
  validatePlugins([
    { id: "one", contribute },
    { id: "two", contribute },
  ]);
  for (const slot of ["messageActions", "selectionMenu"] as const) {
    for (const actions of [[action, action], [{ ...action, label: " " }]])
      expect(() => validatePlugins([{ id: "one", contribute: { [slot]: actions } }])).toThrow(slot);
  }
});

it("rejects unsupported placements and obsolete contributions", () => {
  const view = {
    id: "main",
    title: "View",
    Component: () => null,
    places: ["dialog"],
    needsChat: false,
  };
  const check = (contribute: unknown) =>
    validatePlugins([{ id: "one", contribute: contribute as never }]);
  check({ views: [view] });
  check({ views: [{ ...view, ThreadDetails: () => null }] });
  expect(() => check({ views: [{ ...view, ThreadDetails: true }] })).toThrow(/view/i);
  check({ views: [{ ...view, dialogSize: "wide" }] });
  const image = "data:image/png;base64,AA==";
  for (const icon of ["git-branch", () => null, { src: image }, { mask: image }])
    check({ views: [{ ...view, icon }] });
  const { places: _, ...anywhere } = view;
  for (const sidebarOpens of ["panel", "dialog"])
    check({
      views: [{ ...anywhere, dialogSize: "wide", defaults: { panel: true, sidebarOpens } }],
    });
  for (const invalid of [
    { places: [] },
    { places: null },
    { places: "panel" },
    { places: ["window"] },
    { places: ["panel", "panel"] },
    { defaults: { panel: true } },
    { defaults: { sidebarOpens: "panel" } },
    { needsChat: 1 },
    { icon: "GitBranch" },
    { icon: null },
    { icon: { src: "https://example.com/icon.png" } },
    { icon: { src: image, mask: image } },
    { dialogSize: "huge" },
    { places: ["panel"], dialogSize: "wide" },
  ])
    expect(() => check({ views: [{ ...view, ...invalid }] })).toThrow(/view/i);
  expect(() => check({ views: [view, view] })).toThrow(/twice/);
  expect(() => check({ surface: {} })).toThrow(/surface/);
});
