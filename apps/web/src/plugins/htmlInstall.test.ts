import { fixtureManifest } from "../../scripts/pluginFixtures";
import { expect, it, vi } from "vite-plus/test";
import {
  pluginSnapshot,
  refreshPlugins,
  getRegisteredPlugins,
  setDevSourceDiscoveryForTest,
  togglePlugin,
} from "./registry";
import { load } from "./loader";
import { parseCatalog } from "./catalog";

async function hash(text: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
it("requires approval of verified HTML bytes and origins, then unregisters edited and removed pages", async () => {
  const installation = "e".repeat(32);
  const manifest = {
    id: "sample-html",
    format: "html" as const,
    title: "Sample",
    version: "1",
    apiVersion: 1,
    connect: [] as string[],
  };
  const files = ["plugin.json", "page.txt"];
  const page = "<h1>Hello</h1>";
  const revision = async () =>
    hash(
      JSON.stringify([
        [files[0], await hash(JSON.stringify(fixtureManifest(manifest)))],
        [files[1], await hash(page)],
      ]),
    );
  const item = { ...manifest, files, revision: await revision() };
  const catalog = { installation, entries: [item], root: "" };
  const values = new Map<string, string>();
  const read = vi.fn(async (path: string) => {
    if (path.endsWith("registry.json")) return Response.json(catalog);
    if (path.endsWith("plugin.json")) return Response.json(fixtureManifest(manifest));
    if (path.endsWith("page.txt")) return new Response(page);
    throw Error("Unexpected file " + path);
  });
  vi.stubGlobal("fetch", read);
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => values.set(k, v),
    removeItem: (k: string) => values.delete(k),
  });
  setDevSourceDiscoveryForTest(async () => []);
  try {
    await refreshPlugins();
    expect(read).toHaveBeenCalledTimes(1);
    const toggle = () => togglePlugin(pluginSnapshot().rows[0]!);
    await toggle();
    expect(getRegisteredPlugins()[0]?.htmlSurface?.html).toBe(page);
    await toggle();
    expect(getRegisteredPlugins()).toEqual([]);
    await toggle();
    manifest.connect = ["https://api.github.com"];
    item.connect = manifest.connect;
    item.revision = await revision();
    await refreshPlugins();
    expect(getRegisteredPlugins()).toEqual([]);
    expect(pluginSnapshot().rows[0]?.enabled).toBe(false);
    await toggle();
    expect(getRegisteredPlugins()[0]?.htmlSurface?.connect).toEqual(manifest.connect);
    await expect(load({ ...item, connect: [] })).rejects.toThrow(/metadata/);
    await expect(load({ ...item, revision: "0".repeat(64) })).rejects.toThrow(/changed/);
    expect(() => parseCatalog({ ...catalog, entries: [{ ...item, hostModules: true }] })).toThrow();
    expect(() =>
      parseCatalog({ ...catalog, entries: [{ ...item, connect: ["https://example.org"] }] }),
    ).toThrow();
    catalog.entries = [];
    await refreshPlugins();
    expect(getRegisteredPlugins()).toEqual([]);
    expect(values.size).toBe(0);
  } finally {
    setDevSourceDiscoveryForTest();
    vi.unstubAllGlobals();
  }
});
