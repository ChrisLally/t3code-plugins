import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { clientStore, type ClientRecord } from "../clientStore";
import {
  discoverCatalog,
  pluginCatalogOrigin,
  pluginCatalogUrl,
  prepareSnapshot,
} from "../installation/installSource";
import { changeLibraries, defaultLibrary } from "../installation/savedSources";
import { managerId, managerPath, managerSource } from "./managerIdentity";
import { managerReleases, verifyDevelopmentManager, verifyManager } from "./managerRelease";
import { pluginManagement, togglePlugin } from "../registry";
import { jsEntry, pluginNamespace } from "../catalog";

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
const origin = { ...pluginCatalogOrigin, url: managerSource };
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
  // Someone else can take over the same address if the repository is ever renamed.
  for (const change of [{ repositoryId: 42 }, { ownerId: 7 }])
    await expect(
      verifyManager({ ...snapshot, origin: { ...origin, ...change } }, modules, frontend),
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
  const settings = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => settings.get(key) ?? null,
    setItem: (key: string, value: string) => settings.set(key, value),
  });
  const id = pluginCatalogOrigin.repositoryId;
  const main = "b".repeat(40);
  let listed: unknown[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    if (
      url.endsWith("/repos/ChrisLally/t3code-plugin-catalog") ||
      url.endsWith("/repositories/" + id)
    )
      return Response.json({
        id,
        full_name: "ChrisLally/t3code-plugin-catalog",
        owner: { login: "ChrisLally", id: pluginCatalogOrigin.ownerId },
        default_branch: "main",
      });
    if (/\/commits\/(main|HEAD)$/.test(url)) return new Response(main);
    if (url.includes("/compare/" + sha + "...main?")) return Response.json({ status: "ahead" });
    if (url.endsWith("/" + main + "/marketplace.json"))
      return Response.json({ plugins: [{ name: "other", source: "./plugins/other" }, ...listed] });
    if (url.endsWith("/" + main + "/plugins/plugin-manager/plugin.json"))
      return new Response(unreleased);
    if (url.endsWith("/" + main + "/plugins/plugin-manager/" + jsEntry)) return new Response(code);
    if (url.includes("/" + main + "/")) return new Response(null, { status: 404 });
    expect(url).toContain("/" + sha + "/plugins/plugin-manager/");
    if (url.endsWith("/plugin.json")) return new Response(snapshot.manifest);
    if (url.endsWith("/index.js")) return new Response(code);
    return new Response(null, { status: 404 });
  });
  const unreleased = JSON.stringify({ ...manifest, version: "0.0.0-20270101.3" });
  const { signal } = new AbortController();
  await expect(releases.check(a, signal)).rejects.toThrow("no longer listed");
  const release = { source: "git-subdir", url: pluginCatalogUrl + ".git", path: managerPath, sha };
  listed = [{ name: managerId, source: release }];
  changeLibraries("device", defaultLibrary, "latest");
  expect(await releases.check(a, signal)).toMatchObject({ item: { version: "0.0.0-20270101.3" } });
  changeLibraries("device", defaultLibrary, "releases");
  const b = await releases.check(a, signal);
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

const developmentOrigin = {
  kind: "environment" as const,
  environmentId: EnvironmentId.make("env"),
  label: "Laptop",
  path: "/work/plugin-manager",
};
const developmentSnapshot = (text: string) => ({
  source: "Laptop · /work/plugin-manager",
  origin: developmentOrigin,
  // Older than the bundled release.
  manifest: JSON.stringify({ ...manifest, version: "0.0.0-20260101.1" }),
  code: text,
});

it("accepts only compatible environment builds for development, and never as releases", async () => {
  const build = developmentSnapshot(code);
  expect((await verifyDevelopmentManager(build, modules, frontend)).item.id).toBe(managerId);
  await expect(verifyManager(build, modules, frontend)).rejects.toThrow("official");
  await expect(verifyDevelopmentManager(snapshot, modules, frontend)).rejects.toThrow(
    "environment",
  );
  await expect(verifyDevelopmentManager(build, modules, "0.0.0-20270101.25")).rejects.toThrow(
    "Requires frontend",
  );
  await expect(verifyDevelopmentManager(build, {}, frontend)).rejects.toThrow(
    /useState from react.*frontend release/,
  );
  const other = JSON.stringify({ ...JSON.parse(build.manifest), name: "counter" });
  await expect(
    verifyDevelopmentManager({ ...build, manifest: other }, modules, frontend),
  ).rejects.toThrow("Expected a versioned");
});

it("recovers from broken development builds without touching the release", async () => {
  const release = await prepareSnapshot(snapshot);
  const bundled = (await bundle()).snapshot;
  const releaseRecord = { id: managerId, revision: release.item.revision, snapshot };
  const stores = new Map<string, ClientRecord>([["manager:device", releaseRecord]]);
  const saved = () => stores.get("manager-development:device");
  const closed = new Map<string, string>();
  const page = new EventTarget();
  let lock: Promise<unknown> = Promise.resolve();
  const ui = () =>
    Object.fromEntries(
      [
        "Panel",
        "SidebarItems",
        "ViewIcon",
        "ViewDialog",
        "DiffView",
        "SidebarShortcuts",
        "PanelItems",
        "Appearance",
        "Notification",
      ].map((part) => [part, () => null]),
    );
  const executed: string[] = [];
  let run: (text: string) => Promise<unknown> = async () => ui;
  // Each fresh module registry is a separate window on the same storage.
  const open = async () => {
    vi.resetModules();
    const { clientStore } = await import("../clientStore");
    const loader = await import("../loader");
    const { managerSession } = await import("./managerSession");
    vi.spyOn(clientStore, "list").mockImplementation(async (storage) => {
      const record = stores.get(storage);
      return record ? [record] : [];
    });
    vi.spyOn(clientStore, "save").mockImplementation(async (storage, next, expected) => {
      const current = stores.get(storage);
      if (current?.revision !== expected?.revision || current?.failed !== expected?.failed)
        throw Error("Changed by another window");
      stores.set(storage, next);
      return next.id;
    });
    vi.spyOn(clientStore, "remove").mockImplementation(async (storage, _id, expected) => {
      if (stores.get(storage) !== expected) throw Error("Changed by another window");
      stores.delete(storage);
    });
    vi.spyOn(loader, "readFactory").mockImplementation(async (text) => {
      if (text === code) return ui;
      executed.push(text);
      return run(text);
    });
    vi.stubGlobal("window", page);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => closed.get(key) ?? null,
      setItem: (key: string, value: string) => void closed.set(key, value),
      removeItem: (key: string) => void closed.delete(key),
    });
    vi.stubGlobal("navigator", {
      locks: {
        request: (_name: string, _options: unknown, start: () => Promise<void>) => {
          const result = lock.then(start);
          lock = result.catch(() => {});
          return result;
        },
      },
    });
    return managerSession("device", { bundled, modules });
  };
  type Session = Awaited<ReturnType<typeof open>>;
  const build = (name: string) => prepareSnapshot(developmentSnapshot(code + "//" + name));
  const expectRelease = (session: Session, reason: string) => {
    const state = session.store.getState();
    expect(state.active?.item.version).toBe("0.0.0-20270101.2");
    expect(state.developmentFailure).toContain(reason);
    expect(state.failure).toBeUndefined();
    expect(stores.get("manager:device")).toBe(releaseRecord);
  };
  vi.stubEnv("VITE_PLUGINS_RELEASE", frontend);
  try {
    let session = await open();
    const broken = await build("broken");
    await session.developments.save(broken, undefined);
    run = async () => {
      throw Error("Import failed");
    };
    session = await open();
    await session.load();
    expectRelease(session, "Import failed");
    session = await open();
    await session.load();
    expectRelease(session, "Import failed");
    expect(executed).toHaveLength(1);

    // A new revision gets another try, including from two windows at once.
    run = async () => ui;
    const fixed = await build("fixed");
    await session.developments.save(fixed, saved());
    const first = await open();
    const second = await open();
    await Promise.all([first.load(), second.load()]);
    for (const window of [first, second]) {
      expect(window.store.getState().active?.item.revision).toBe(fixed.item.revision);
      expect(window.store.getState().developmentFailure).toBeUndefined();
    }
    expect(saved()?.failed).toBeUndefined();

    // Several mounts can report one render failure. Only the development build is at fault.
    const unmount = first.mount("surfacesReady", Symbol());
    await vi.waitFor(() => expect(first.store.getState().surfacesReady).toBe(true));
    const failedUi = first.store.getState().ui!;
    const failure = first.failed("Bad render", failedUi);
    unmount?.();
    await Promise.all([failure, first.failed("Bad render", failedUi), lock]);
    expectRelease(first, "Bad render");
    expect(saved()?.failed).toBe("Bad render");

    // Leaving the page mid-start is retried. A hung page never reports leaving.
    run = () => new Promise(() => {});
    await first.developments.save(await build("slow"), saved());
    const interrupt = async () => {
      const count = executed.length;
      const window = await open();
      void window.load();
      await vi.waitFor(() => expect(executed).toHaveLength(count + 1));
    };
    await interrupt();
    page.dispatchEvent(new Event("pagehide"));
    lock = Promise.resolve();
    await interrupt();
    lock = Promise.resolve();
    session = await open();
    await session.load();
    expectRelease(session, "stopped responding");

    // Settings draws more than the start did, so it is guarded again.
    run = async () => ui;
    await session.developments.save(await build("settings"), saved());
    session = await open();
    await session.load();
    expect(saved()?.failed).toBeUndefined();
    const sidebar = Symbol();
    const shortcut = Symbol();
    session.mount("surfacesReady", sidebar);
    session.mount("surfacesReady", shortcut);
    await vi.waitFor(() => expect(session.store.getState().surfacesReady).toBe(true));
    session.rendered("surfacesReady", sidebar);
    expect(saved()?.failed).toContain("stopped responding");
    session.rendered("surfacesReady", shortcut);
    await lock;
    expect(saved()?.failed).toBeUndefined();

    const cancelled = Symbol();
    const close = session.mount("panelReady", cancelled);
    await vi.waitFor(() => expect(session.store.getState().panelReady).toBe(true));
    close?.();
    await lock;
    expect(saved()?.failed).toBeUndefined();
    const panel = Symbol();
    session.mount("panelReady", panel);
    await vi.waitFor(() => expect(session.store.getState().panelReady).toBe(true));
    session.rendered("panelReady", cancelled);
    expect(saved()?.failed).toContain("stopped responding");
    session.rendered("panelReady", panel);
    await lock;
    expect(saved()?.failed).toBeUndefined();

    const previous = session.store.getState().development!;
    const replacement = await build("replacement");
    await session.developments.save(replacement, previous);
    await expect(session.developments.stop(previous)).rejects.toThrow(/another window/);
    expect(saved()?.revision).toBe(replacement.item.revision);
    session = await open();
    await session.developments.stop(session.store.getState().development!);
    session = await open();
    await session.load();
    expect(session.store.getState()).toMatchObject({ builtIn: false, record: releaseRecord });
    expect(session.store.getState().development).toBeUndefined();
    expect(session.store.getState().active?.item.revision).toBe(release.item.revision);
  } finally {
    vi.unstubAllEnvs();
  }
});
