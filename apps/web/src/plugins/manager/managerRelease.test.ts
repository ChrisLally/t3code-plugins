import { afterEach, expect, it, vi } from "vite-plus/test";
import { clientStore, type ClientRecord } from "../clientStore";
import { discoverCatalog, prepareSnapshot } from "../installation/installSource";
import { managerId, managerSource } from "./managerIdentity";
import { managerReleases, verifyManager } from "./managerRelease";
import { pluginManagement, togglePlugin } from "../registry";
import { pluginNamespace } from "../catalog";

const frontend = "0.0.0-20270101.26";
const manifest = {
  $schema: "https://agent-plugins.org/schemas/1.1.0/plugin.schema.json",
  name: managerId,
  extensions: { [pluginNamespace]: { minFrontendVersion: frontend, hostModules: true, uses: [] } },
};
const modules = { react: { useState: () => {} } };
const code =
  '// @t3-plugin-imports {"react":["useState"]}\nexport default function activate(){return function Panel(){return null}}';
const sha = "a".repeat(40);
const source = managerSource.replace("/main/", "/" + sha + "/");
const origin = {
  kind: "github" as const,
  url: managerSource,
  repositoryId: 42,
  ownerId: 7,
  ownerLogin: "ChrisLally",
};
const snapshot = {
  source,
  origin,
  manifest: JSON.stringify({ ...manifest, version: "0.0.0-20270101.2" }),
  code,
};
const bundle = () =>
  prepareSnapshot({
    source: "Built-in",
    manifest: JSON.stringify({ ...manifest, version: "0.0.0-20270101.1" }),
    code,
  });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it("keeps the manager out of Browse for both marketplaces and folder scans", async () => {
  const folder = {
    label: "Catalog",
    read: async (path: string) =>
      path === "plugin-manager/plugin.json" ? JSON.stringify(manifest) : undefined,
  };
  expect(await discoverCatalog(folder, async () => ["plugin-manager"])).toEqual({
    entries: [],
    errors: [],
  });
  const listing = JSON.stringify({
    plugins: [
      { name: managerId, source: "./plugins/plugin-manager" },
      { name: "counter", source: "./plugins/counter" },
    ],
  });
  const result = await discoverCatalog({ label: "Catalog", read: async () => listing });
  expect(result.entries.map((entry) => entry.name)).toEqual(["counter"]);
});
it("reserves the manager for the official reviewed release path", async () => {
  const prepared = await bundle();
  const row = { ...prepared.item, enabled: true };
  await expect(pluginManagement.toggle(row)).rejects.toThrow("reserved");
  await expect(togglePlugin({ ...row, enabled: false })).rejects.toThrow("reserved");
  await expect(pluginManagement.remove(managerId)).rejects.toThrow("reserved");
  await expect(pluginManagement.setDevelopment(row, true)).rejects.toThrow("reserved");
  await expect(
    pluginManagement.proposeEdit(managerId, row.revision, "index.js", ""),
  ).rejects.toThrow("reserved");
  await expect(
    verifyManager({ ...snapshot, source: "Local folder" }, modules, frontend),
  ).rejects.toThrow("official");
  await expect(
    verifyManager(
      { ...snapshot, origin: { ...origin, url: managerSource + "-other" } },
      modules,
      frontend,
    ),
  ).rejects.toThrow("official");
  await expect(verifyManager(snapshot, {}, frontend)).rejects.toThrow("useState");
  await expect(verifyManager(snapshot, modules, "0.0.0-20270101.25")).rejects.toThrow(
    "Requires frontend",
  );
});
it("reviews a pinned release, survives offline restart, quarantines failures and restores only the manager", async () => {
  const a = await bundle();
  const releases = managerReleases("device", a, modules, frontend);
  let saved: ClientRecord | undefined;
  vi.spyOn(clientStore, "list").mockImplementation(async () => (saved ? [saved] : []));
  vi.spyOn(clientStore, "save").mockImplementation(async (storage, next, expected) => {
    expect(storage).toBe("manager:device");
    if (expected !== saved) throw Error("Changed by another window");
    saved = next;
    return next.id;
  });
  vi.spyOn(clientStore, "remove").mockImplementation(async (storage, id, expected) => {
    expect([storage, id, expected]).toEqual(["manager:device", managerId, saved]);
    saved = undefined;
  });
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "https://api.github.com/repos/ChrisLally/t3code-plugin-catalog")
      return Response.json({
        id: 42,
        full_name: "ChrisLally/t3code-plugin-catalog",
        owner: { login: "ChrisLally", id: 7 },
      });
    if (url === "https://api.github.com/repositories/42/commits/main") return new Response(sha);
    expect(url).toContain("/" + sha + "/plugins/plugin-manager/");
    if (url.endsWith("/plugin.json")) return new Response(snapshot.manifest);
    if (url.endsWith("/index.js")) return new Response(code);
    return new Response(null, { status: 404 });
  });
  const b = await releases.check(a, new AbortController().signal);
  if (!b || "notice" in b) throw Error("Missing update");
  const older = managerReleases("older", a, modules, "0.0.0-20270101.25");
  await expect(older.check(a, new AbortController().signal)).resolves.toMatchObject({
    notice: expect.stringContaining(frontend),
  });
  await expect(older.approve(b, undefined)).rejects.toThrow("Requires frontend");
  expect(saved).toBeUndefined();
  vi.stubGlobal("fetch", () => {
    throw Error("Offline");
  });
  await expect(
    releases.approve({ ...b, snapshot: { ...b.snapshot, code: code + " " } }, undefined),
  ).rejects.toThrow("changed");
  const record = await releases.approve(b, undefined);
  await expect(releases.approve(b, undefined)).rejects.toThrow("another window");
  expect((await releases.select(record)).item.version).toBe("0.0.0-20270101.2");
  await releases.quarantine(record, "Broken UI");
  const broken = await releases.read();
  if (!broken) throw Error("Missing saved release");
  await expect(releases.select(broken)).rejects.toThrow("Broken UI");
  expect(await managerReleases("device", b, modules, frontend).select(broken)).toBe(b);
  await releases.restore(broken);
  expect(await releases.read()).toBeUndefined();
  await releases.approve(b, undefined);
});

it("keeps a broken update out of both mounts and starts the bundled copy after restore", async () => {
  const a = await bundle();
  const b = await prepareSnapshot(snapshot);
  const record = { id: managerId, revision: b.item.revision, snapshot };
  const list = vi.spyOn(clientStore, "list").mockResolvedValue([record]);
  const save = vi.spyOn(clientStore, "save").mockResolvedValue(managerId);
  const remove = vi.spyOn(clientStore, "remove").mockResolvedValue(undefined);
  vi.stubEnv("VITE_PLUGINS_RELEASE", frontend);
  const build = { bundled: a.snapshot, modules };
  try {
    const { managerSession } = await import("./managerSession");
    const loader = await import("../loader");
    const read = vi
      .spyOn(loader, "readFactory")
      .mockRejectedValueOnce(Error("Import failed"))
      .mockResolvedValue(() => ({
        Panel: () => null,
        SidebarItems: () => null,
        ViewIcon: () => null,
        ViewDialog: () => null,
        DiffView: () => null,
        SidebarShortcuts: () => null,
        PanelItems: () => null,
        Appearance: () => null,
        Notification: () => null,
      }));
    const session = await managerSession("first", build);
    expect(read).not.toHaveBeenCalled();
    await session.load();
    await (await managerSession("first", build)).load();
    expect(read).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(
      "manager:first",
      { ...record, failed: "Import failed" },
      record,
    );
    const failed = session.store.getState().record!;
    list.mockResolvedValue([failed]);
    const restarted = await managerSession("second", build);
    await restarted.load();
    expect(read).toHaveBeenCalledTimes(1);
    await restarted.restore(failed);
    expect(remove).toHaveBeenCalledWith("manager:second", managerId, failed);
    list.mockResolvedValue([]);
    const restored = await managerSession("restored", build);
    await restored.load();
    expect(restored.store.getState().builtIn).toBe(true);
    expect(read).toHaveBeenCalledTimes(2);
    await restored.approve(b, undefined);
    expect(restored.store.getState()).toMatchObject({ builtIn: true, staged: true });
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllEnvs();
  }
});
