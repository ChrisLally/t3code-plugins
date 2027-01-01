import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";
import { fixtureManifest } from "../../../scripts/pluginFixtures";
import { managerId } from "../manager/managerIdentity";
import { searchDevelopmentSources, type DevelopmentFiles } from "./developmentSources";

const target = { environmentId: EnvironmentId.make("remote"), label: "Ubuntu" };
const manifest = (id: string, version?: string) =>
  JSON.stringify(
    fixtureManifest({ id, version, minFrontendVersion: "0.0.0-20270101.25", title: id }),
  );
const marketplace = (...names: string[]) =>
  JSON.stringify({ plugins: names.map((name) => ({ name, source: "./plugins/" + name })) });

const home = "/home/user/.t3/plugins";
const at = (path: string) => ({ kind: "environment", ...target, path }) as const;

function host(contents: Record<string, string | Error>, folders: Record<string, string[]> = {}) {
  const state = { offline: false, reads: [] as string[], saved: [] as string[], onRead: () => {} };
  const requireAccess = () => {
    if (state.offline) throw Error("Reconnect to the environment.");
  };
  const files: DevelopmentFiles = {
    requireAccess,
    open: (origin) => ({
      label: origin.path,
      origin,
      read: async (file) => {
        const path = origin.path + "/" + file;
        state.reads.push(path);
        state.onRead();
        requireAccess();
        const value = contents[path];
        if (value instanceof Error) throw value;
        return value;
      },
    }),
    listCatalog: async ({ path }) => {
      const names = folders[path];
      if (!names) throw Error("Unexpected listing of " + path);
      return names;
    },
    listHome: async () => folders[home] && { root: at(home), folders: folders[home] },
    libraries: () => state.saved.map((path) => ({ name: path, origin: at(path) })),
  };
  const find = (id: string, roots: string[], signal = new AbortController().signal) =>
    searchDevelopmentSources(
      {
        id,
        target,
        projects: roots.map((workspaceRoot) => ({
          environmentId: target.environmentId,
          workspaceRoot,
        })),
      },
      files,
      signal,
    );
  return { state, find };
}

it("finds every copy in order and keeps the first location for a repeated folder", async () => {
  const { state, find } = host(
    {
      "/work/demo/plugin.json": manifest("demo", "2.0.0"),
      "/work/catalog/marketplace.json": marketplace("other", "demo"),
      "/work/catalog/plugins/demo/plugin.json": manifest("demo", "1.0.0"),
      "/saved/renamed/plugin.json": manifest("demo"),
      "/saved/other/plugin.json": manifest("other"),
      [home + "/community/marketplace.json"]: marketplace("demo"),
      [home + "/community/plugins/demo/plugin.json"]: manifest("demo"),
    },
    { "/saved": ["renamed", "other", ".git", "node_modules"], [home]: ["community"] },
  );
  state.saved = ["/work/catalog", "/saved"];
  expect(await find("demo", ["/work/demo", "/work/demo/", "/work/app", "/work/catalog"])).toEqual({
    matches: [
      { origin: at("/work/demo"), from: "project", version: "2.0.0" },
      { origin: at("/work/catalog/plugins/demo"), from: "project", version: "1.0.0" },
      { origin: at("/saved/renamed"), from: "catalog" },
      { origin: at(home + "/community/plugins/demo"), from: "plugins-folder" },
    ],
    errors: [],
  });
  expect(state.reads.filter((path) => path.startsWith("/work/app"))).toEqual([
    "/work/app/plugin.json",
    "/work/app/marketplace.json",
  ]);
  expect(state.reads.join()).not.toContain("plugins/other");
});

it("trusts only the plugin's own manifest and reports failures without hiding matches", async () => {
  const { find } = host({
    "/unrelated/marketplace.json": "{",
    "/unrelated/plugin.json": '{"type":"panel"}',
    "/denied/plugin.json": Error("Permission denied"),
    "/wrong/marketplace.json": marketplace("demo"),
    "/wrong/plugins/demo/plugin.json": manifest("impostor"),
    "/broken/plugin.json": '{"name":"demo",',
    "/good/plugin.json": manifest("demo"),
  });
  const { matches, errors } = await find("demo", [
    "/unrelated",
    "/denied",
    "/wrong",
    "/broken",
    "/good",
  ]);
  expect(matches.map(({ origin }) => origin.path)).toEqual(["/good"]);
  expect(errors).toHaveLength(3);
  expect(errors).toContain("/denied: Permission denied");
  expect(errors.join("\n")).toContain("/wrong/plugins/demo: marketplace.json lists");
  expect(errors.join("\n")).toContain("/broken: ");
});

it("finds Plugin Manager in catalogs that do not list it", async () => {
  const folder = "/plugins/" + managerId;
  const { find } = host(
    {
      "/catalog/marketplace.json": marketplace("demo"),
      ["/catalog" + folder + "/plugin.json"]: manifest(managerId, "1.2.3"),
      "/without/marketplace.json": marketplace("demo"),
      [home + "/community/marketplace.json"]: marketplace("demo"),
      [home + "/community" + folder + "/plugin.json"]: manifest(managerId),
    },
    { [home]: ["community"] },
  );
  const { matches, errors } = await find(managerId, ["/catalog", "/without", "/app"]);
  expect(matches.map(({ origin, version }) => [origin.path, version])).toEqual([
    ["/catalog" + folder, "1.2.3"],
    [home + "/community" + folder, undefined],
  ]);
  expect(errors).toEqual([]);
});

it("rejects once when the connection is lost and stops reading when cancelled", async () => {
  const roots = Array.from({ length: 20 }, (_, index) => "/project-" + index);
  const { state, find } = host({});
  state.onRead = () => {
    state.offline = true;
  };
  await expect(find("demo", roots)).rejects.toThrow("Reconnect");
  expect(state.reads.length).toBeLessThanOrEqual(4);

  state.reads.length = 0;
  await expect(find("demo", roots)).rejects.toThrow("Reconnect");
  expect(state.reads).toEqual([]);

  state.offline = false;
  const controller = new AbortController();
  state.onRead = () => controller.abort();
  await expect(find("demo", roots, controller.signal)).rejects.toThrow("abort");
  // Only the first batch of four projects, with two files each.
  expect(state.reads.length).toBeLessThanOrEqual(8);
});
