import { catalogSearchText } from "./catalog";
import { fixtureManifest } from "../../scripts/pluginFixtures";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { discoverCatalog, inspectSource, type Source } from "./installSource";
import {
  loadLibrary,
  browsePacks,
  acceptTransfer,
  libraryId,
  samePluginOrigin,
  changeLibraries,
  defaultLibrary,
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
  changeLibraries("a", defaultLibrary, "hide");
  changeLibraries("a", library, "hide");
  expect(readLibraries("a")).toEqual([
    { ...defaultLibrary, hidden: true },
    { ...library, hidden: true },
  ]);
  changeLibraries("a", defaultLibrary, "show");
  expect(readLibraries("a")).toEqual([defaultLibrary, { ...library, hidden: true }]);
  changeLibraries("a", library, "show");
  expect(readLibraries("a")[1]?.hidden).toBe(false);
  changeLibraries("a", library, "remove");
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
  fixtureManifest({ id: "demo", format: "html", apiVersion: 1, title: "Demo" }),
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

it("keeps packs scoped to each catalog and checks only the selected member", async () => {
  const reads: string[] = [];
  const files = {
    "marketplace.json": JSON.stringify({
      plugins: [
        { name: "demo", source: "first" },
        { name: "other", source: "second" },
      ],
      packs: [
        { id: "pack", title: "Pair", description: "Two plugins", plugins: ["other", "demo"] },
      ],
    }),
    "second/plugin.json": manifest,
  };
  const saved = await discoverCatalog(folder(files, reads));
  const direct = await inspectSource(folder(files, reads));
  if (!Array.isArray(direct)) throw Error("Expected a catalog");
  const groups = browsePacks([...saved.entries, ...direct]);
  expect(groups).toHaveLength(2);
  expect(groups[0]!.members[0]).toBe(saved.entries[1]);
  expect(groups[1]!.members[1]).toBe(direct[0]);
  expect(reads).toEqual(["marketplace.json", "plugin.json", "marketplace.json"]);
  await expect(inspectSource(groups[0]!.members[0]!.source)).rejects.toThrow(
    'points to plugin "demo"',
  );
  expect(reads.at(-1)).toBe("second/plugin.json");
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
