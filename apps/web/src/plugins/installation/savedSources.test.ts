import { catalogSearchText } from "../catalog";
import { fixtureManifest } from "../../../scripts/pluginFixtures";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { discoverCatalog, inspectSource, type Source } from "./installSource";
import {
  loadLibrary,
  acceptTransfer,
  libraryId,
  samePluginOrigin,
  changeLibraries,
  followsLatest,
  openGithubLink,
  defaultLibrary,
  defaultCatalog,
  setDefaultCatalog,
  readLibraries,
  resetLibraries,
} from "./savedSources";

const origin = {
  kind: "environment",
  environmentId: EnvironmentId.make("ubuntu"),
  label: "Ubuntu",
  path: "/home/user/plugins",
} as const;
const library = { name: "Personal", origin };
afterEach(() => vi.unstubAllGlobals());

it("persists catalogs per installation and allows hiding and showing the community catalog", () => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  expect(readLibraries("a")).toEqual([defaultLibrary]);
  changeLibraries("a", library, "add");
  expect(JSON.parse(values.get("t3code:plugins:a:sources")!)).toEqual({
    sources: [library],
    defaultRemoved: false,
  });
  expect(readLibraries("a")).toEqual([defaultLibrary, library]);
  expect(() => changeLibraries("a", { ...library, name: "Other" }, "add")).toThrow("already saved");
  expect(() =>
    changeLibraries("a", { name: library.name, origin: { ...origin, path: "/different" } }, "add"),
  ).toThrow("different catalog name");
  expect(() => changeLibraries("a", defaultLibrary, "remove")).toThrow("only be hidden");
  setDefaultCatalog("a", libraryId(library));
  expect(defaultCatalog("b", readLibraries("a"))).toBe("");
  changeLibraries("a", defaultLibrary, "hide");
  expect(defaultCatalog("a", readLibraries("a"))).toBe(libraryId(library));
  changeLibraries("a", library, "hide");
  expect(() => setDefaultCatalog("a", libraryId(library))).toThrow("visible");
  expect(readLibraries("a")).toEqual([
    { ...defaultLibrary, hidden: true },
    { ...library, hidden: true },
  ]);
  changeLibraries("a", defaultLibrary, "show");
  expect(readLibraries("a")).toEqual([defaultLibrary, { ...library, hidden: true }]);
  changeLibraries("a", library, "show");
  expect(readLibraries("a")[1]?.hidden).toBe(false);
  expect(defaultCatalog("a", readLibraries("a"))).toBe("");
  setDefaultCatalog("a", libraryId(library));
  changeLibraries("a", library, "remove");
  expect(defaultCatalog("a", readLibraries("a"))).toBe("");
  expect(readLibraries("a")).toEqual([defaultLibrary]);
  expect(readLibraries("b")).toEqual([defaultLibrary]);
});

function folder(files: Record<string, string>, reads: string[] = []): Source {
  return {
    label: "Ubuntu",
    origin,
    read: async (path) => {
      reads.push(path);
      return files[path];
    },
  };
}
const manifest = JSON.stringify(
  fixtureManifest({
    id: "demo",
    format: "html",
    minFrontendVersion: "0.0.0-20270101.25",
    title: "Demo",
  }),
);
it("scans one level, skips invalid paths and only downloads code on selection", async () => {
  const reads: string[] = [];
  const source = folder(
    {
      "one/plugin.json": manifest,
      "one/com.christopherlally.t3code-plugins/index.html": "<p>demo</p>",
      "two/plugin.json": manifest,
      "broken/plugin.json": "{",
    },
    reads,
  );
  const { entries, errors } = await discoverCatalog(source, async () => [
    "one",
    "two",
    "broken",
    "my plugin",
    "empty",
    "../escape",
    "node_modules",
    ".git",
    "deep/nested",
  ]);
  expect(reads).toEqual([
    "marketplace.json",
    "plugin.json",
    "one/plugin.json",
    "two/plugin.json",
    "broken/plugin.json",
    "empty/plugin.json",
  ]);
  expect(errors).toHaveLength(4);
  expect(errors.join(" ")).toContain("my plugin");
  expect(entries.map((entry) => entry.source.origin)).toEqual([
    { ...origin, entry: "one" },
    { ...origin, entry: "two" },
  ]);
  expect(await inspectSource(entries[0]!.source)).toMatchObject({
    snapshot: { code: "<p>demo</p>", origin: { ...origin, entry: "one" } },
  });
});
it("respects an explicit catalog and never scans around a broken one", async () => {
  const unexpected = async () => {
    throw Error("unexpected scan");
  };
  const text = JSON.stringify({ plugins: [{ name: "demo", source: "./nested/demo" }] });
  const { entries } = await discoverCatalog(folder({ "marketplace.json": text }), unexpected);
  expect(entries[0]?.source.origin).toEqual({ ...origin, entry: "nested/demo" });
  await expect(discoverCatalog(folder({ "marketplace.json": "{}" }), unexpected)).rejects.toThrow(
    "catalog with",
  );
  await expect(discoverCatalog(folder({}))).rejects.toThrow("GitHub folder");
  await expect(
    discoverCatalog(folder({}), async () => Array.from({ length: 101 }, (_, i) => String(i))),
  ).rejects.toThrow("smaller folder");
});

it("distinguishes the same plugin offered from different folders or environments", () => {
  const a = { ...origin, entry: "demo" };
  expect(samePluginOrigin(a, { ...origin, path: "/home/user/plugins/demo" })).toBe(true);
  expect(
    samePluginOrigin({ ...a, path: "C:/Plugins" }, { ...origin, path: "c:\\plugins\\demo" }),
  ).toBe(true);
  expect(samePluginOrigin(a, { ...a, label: "Renamed" })).toBe(true);
  expect(samePluginOrigin(a, { ...a, entry: "other" })).toBe(false);
  expect(samePluginOrigin(a, { ...a, environmentId: EnvironmentId.make("other") })).toBe(false);
});

it("can reset corrupt catalogs without touching approval or another installation", () => {
  const values = new Map([
    ["t3code:plugins:a:sources", JSON.stringify({ sources: [null], defaultRemoved: false })],
    ["approval", "yes"],
    ["t3code:plugins:b:sources", "untouched"],
  ]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => values.delete(key),
  });
  expect(() => readLibraries("a")).toThrow();
  expect(resetLibraries("a")).toEqual([defaultLibrary]);
  expect(readLibraries("a")).toEqual([defaultLibrary]);
  expect(values.size).toBe(2);
});
it("reports a broken child without rejecting the folder", async () => {
  const result = await discoverCatalog(folder({ "unfinished/plugin.json": "{" }), async () => [
    "unfinished",
  ]);
  expect(result.entries).toEqual([]);
  expect(result.errors[0]).toContain("unfinished");
});
it("cancels inspection without invalidating the catalog", async () => {
  const root: Source = {
    label: "catalog",
    read: async (path, signal) => {
      signal?.throwIfAborted();
      if (path === "marketplace.json")
        return JSON.stringify({ plugins: [{ name: "demo", source: "one" }] });
      if (path === "one/plugin.json") return manifest;
      if (path === "one/com.christopherlally.t3code-plugins/index.html") return "<p>demo</p>";
    },
  };
  const { entries } = await discoverCatalog(root);
  const child = entries[0]!.source;
  await expect(inspectSource(child, AbortSignal.abort())).rejects.toMatchObject({
    name: "AbortError",
  });
  await expect(inspectSource(child)).resolves.toMatchObject({ item: { id: "demo" } });
});

it("blocks transferred catalogs before reading entries and only accepts custom transfers", async () => {
  const saved = {
    kind: "github" as const,
    url: "https://github.com/old/demo/tree/main/sub",
    repositoryId: 123,
    ownerId: 11,
    ownerLogin: "old",
  };
  const custom = { name: "Custom", origin: saved };
  const renamed = { ...saved, url: "https://github.com/new/demo/tree/main/sub" };
  expect(libraryId(custom)).toBe(libraryId({ ...custom, origin: renamed }));
  expect(samePluginOrigin(saved, { ...renamed, entry: "a" })).toBe(false);
  expect(samePluginOrigin(saved, { ...renamed, url: renamed.url + "/nested" })).toBe(false);
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => values.set(k, v),
  });
  changeLibraries("a", custom, "add");
  const fetch = vi.fn(async (url: string) =>
    Response.json({
      id: Number(url.split("/").at(-1)),
      owner: { id: 22, login: "new" },
      full_name: "new/demo",
    }),
  );
  vi.stubGlobal("fetch", fetch);
  const signal = new AbortController().signal;
  await expect(loadLibrary(defaultLibrary, signal)).rejects.toThrow("Update the frontend");
  const result = await loadLibrary(custom, signal);
  if (!("transfer" in result)) throw Error("Expected transfer");
  expect(readLibraries("a")[1]).toEqual(custom);
  expect(acceptTransfer("a", result.transfer)[1]?.origin).toMatchObject({
    ownerId: 22,
    url: saved.url,
  });
  expect(() => acceptTransfer("a", result.transfer)).toThrow("Catalog changed");
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("rejects a catalog entry that points to another plugin and reads only the selected one", async () => {
  const reads: string[] = [];
  const catalog = await discoverCatalog(
    folder(
      {
        "marketplace.json": JSON.stringify({
          plugins: [
            { name: "demo", source: "first" },
            { name: "other", source: "second" },
          ],
        }),
        "second/plugin.json": manifest,
      },
      reads,
    ),
  );
  expect(reads).toEqual(["marketplace.json"]);
  await expect(inspectSource(catalog.entries[1]!.source)).rejects.toThrow(
    'points to plugin "demo"',
  );
  expect(reads).toEqual(["marketplace.json", "second/plugin.json"]);
});

it("finds hidden keywords in indexed and scanned catalogs without reading plugin code", async () => {
  const keywords = ["Tokens", "context window"];
  const reads: string[] = [];
  const market = (terms: unknown) =>
    folder(
      {
        "marketplace.json": JSON.stringify({
          plugins: [{ name: "demo", source: "./demo", keywords: terms }],
        }),
      },
      reads,
    );
  const indexed = await discoverCatalog(market(keywords));
  expect(reads).toEqual(["marketplace.json"]);
  const scanned = await discoverCatalog(
    folder({ "demo/plugin.json": JSON.stringify({ ...JSON.parse(manifest), keywords }) }, reads),
    async () => ["demo"],
  );
  expect(reads).toEqual([
    "marketplace.json",
    "marketplace.json",
    "plugin.json",
    "demo/plugin.json",
  ]);
  for (const entry of [indexed.entries[0]!, scanned.entries[0]!]) {
    const text = catalogSearchText(entry.name, "Demo", entry.description, entry.keywords);
    expect(text).toContain("tokens");
    expect(text).toContain("context window");
  }
  await expect(discoverCatalog(market(["valid", 42]))).rejects.toThrow(/demo.*keywords/);
});

it("follows releases unless a catalog is set to its branch, including for pasted links", async () => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => values.set(k, v),
  });
  const { origin } = defaultLibrary;
  if (origin.kind !== "github") throw Error("Expected GitHub");
  const installed = { ...origin, entry: "plugins/counter" };
  expect(followsLatest(readLibraries("a"), installed)).toBe(false);
  changeLibraries("a", defaultLibrary, "latest");
  changeLibraries("a", defaultLibrary, "hide");
  expect(readLibraries("a")[0]).toMatchObject({ hidden: true, latest: true });
  expect(followsLatest(readLibraries("a"), installed)).toBe(true);
  expect(followsLatest(readLibraries("a"), { ...installed, repositoryId: 1 })).toBe(false);
  expect(followsLatest(readLibraries("b"), installed)).toBe(false);
  changeLibraries("a", defaultLibrary, "releases");
  expect(followsLatest(readLibraries("a"), installed)).toBe(false);

  const released = "a".repeat(40);
  const main = "b".repeat(40);
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.includes("/commits/")) return new Response(main);
    if (url.startsWith("https://api.github.com/"))
      return Response.json({
        id: origin.repositoryId,
        owner: { id: origin.ownerId, login: origin.ownerLogin },
        full_name: "ChrisLally/t3code-plugin-catalog",
        default_branch: "main",
      });
    return Response.json({
      plugins: [
        {
          name: "counter",
          source: { source: "git-subdir", url: origin.url, path: "plugins/counter", sha: released },
        },
      ],
    });
  });
  const { signal } = new AbortController();
  const open = (path: string) => openGithubLink("a", origin.url + "/tree/" + path, signal);
  expect(await open("main/plugins/counter")).toMatchObject({
    label: origin.url + "/tree/" + released + "/plugins/counter",
    origin: installed,
  });
  expect((await openGithubLink("a", origin.url, signal)).latest).toBeFalsy();
  changeLibraries("a", defaultLibrary, "latest");
  expect((await openGithubLink("a", origin.url, signal)).latest).toBe(true);
  expect((await open("main/plugins/counter")).label).toContain(main);
  changeLibraries("a", defaultLibrary, "releases");
  // Anything the catalog doesn't list opens exactly as pasted.
  for (const path of ["main/plugins/draft", "test/plugins/counter"]) {
    const source = await open(path);
    expect(source.label).toContain(main);
    expect(source.origin).toMatchObject({ url: origin.url + "/tree/" + path });
  }
});
