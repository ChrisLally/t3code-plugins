import * as loader from "./loader";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { htmlEntry, jsEntry } from "./catalog";
import { fixtureManifest } from "../../scripts/pluginFixtures";
import { clientStore, type ClientRecord } from "./clientStore";
import { pluginCatalogOrigin, prepareSnapshot } from "./installation/installSource";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";
import {
  setIncludeInUpdates,
  canIncludeUpdate,
  reportPluginFailure,
  getRegisteredPlugins,
  pluginManagement,
  subscribe,
  runningPlugin,
  reconcilePlugins,
  pluginSnapshot,
  pluginIconUrl,
  refreshPlugins,
  togglePlugin,
} from "./registry";
import type { Installed } from "./catalog";
vi.stubEnv("VITE_PLUGINS_RELEASE", "0.0.0-20270101.25");
const sample = {
  id: "sample",
  version: "1",
  minFrontendVersion: "0.0.0-20270101.25",
  revision: "a".repeat(64),
  files: [jsEntry],
  enabled: true,
};
const activate = async ({ id }: Installed) => ({ id, replace: { settingsAccount: () => null } });
const unexpected = async () => {
  throw Error("Unexpected evaluation");
};
describe("plugin lifecycle", () => {
  it("keeps compatible plugins running without evaluating newer ones", async () => {
    const activateOne = vi.fn(activate);
    const result = await reconcilePlugins(
      [{ ...sample, id: "future", minFrontendVersion: "0.0.0-20270101.26" }, { ...sample }],
      [],
      new Map(),
      activateOne,
    );
    expect(activateOne).toHaveBeenCalledTimes(1);
    expect(result.next.map((plugin) => plugin.id)).toEqual(["sample"]);
    expect(result.rows[0]?.error).toContain("20270101.26");
  });
  it("shows declared logos without activating disabled plugins or loading unlisted files", () => {
    const row = { ...sample, enabled: false, icon: "images/logo.png" };
    expect(pluginIconUrl(row, "light")).toBeUndefined();
    expect(pluginIconUrl({ ...row, files: [...row.files, row.icon] }, "dark")).toBe(
      `/plugins/sample/${sample.revision}/images/logo.png`,
    );
    const pair = { ...row, icon: { light: "a.png", dark: "b.png" }, files: ["a.png", "b.png"] };
    expect(pluginIconUrl(pair, "light")).toBe(`/plugins/sample/${row.revision}/a.png`);
    expect(pluginIconUrl(pair, "dark")).toBe(`/plugins/sample/${row.revision}/b.png`);
    expect(pluginIconUrl(sample, "dark")).toBeUndefined();
  });
  it("only offers settings for the enabled, running revision", () => {
    const plugin = { id: sample.id, SettingsPanel: () => null };
    const row = { ...sample, running: sample.revision };
    expect(runningPlugin(row, [plugin])).toBe(plugin);
    for (const change of [
      { enabled: false },
      { pending: true },
      { running: "other" },
      { error: "failed" },
      { id: "other" },
    ]) {
      expect(runningPlugin({ ...row, ...change }, [plugin])).toBeUndefined();
    }
  });
  it("leaves unapproved code unloaded", async () => {
    const r = await reconcilePlugins([{ ...sample, enabled: false }], [], new Map(), unexpected);
    expect(r.next).toHaveLength(0);
    expect(r.rows[0]?.error).toBeUndefined();
  });
  it("does not replace running JavaScript on refresh", async () => {
    const r = await reconcilePlugins([{ ...sample }], [], new Map(), activate);
    const update = await reconcilePlugins(
      [{ ...sample, revision: "b".repeat(64), enabled: true }],
      r.next,
      r.loaded,
      unexpected,
    );
    expect(update.rows[0]).toMatchObject({
      enabled: true,
      pending: true,
      running: sample.revision,
    });
    expect(update.next).toEqual(r.next);
    const disabled = await reconcilePlugins(
      [{ ...sample, revision: "b".repeat(64), enabled: false }],
      update.next,
      update.loaded,
      unexpected,
    );
    expect(disabled.next).toHaveLength(0);
    expect(disabled.rows[0]?.pending).toBeFalsy();
    const removal = await reconcilePlugins([], r.next, r.loaded, unexpected);
    expect(removal.next).toHaveLength(0);
  });
  it("mounts a runtime immediately and reuses the approved module after disable", async () => {
    const plugin = { id: sample.id, Runtime: () => null };
    const first = await reconcilePlugins([{ ...sample }], [], new Map(), async () => plugin);
    expect(first.next).toEqual([plugin]);
    expect(first.rows[0]?.pending).toBeFalsy();
    const disabled = await reconcilePlugins(
      [{ ...sample, enabled: false }],
      first.next,
      first.loaded,
      unexpected,
    );
    expect(disabled.next).toEqual([]);
    const again = await reconcilePlugins([{ ...sample }], [], disabled.loaded, unexpected);
    expect(again.next[0]).toBe(plugin);
    expect((await reconcilePlugins([], again.next, again.loaded, unexpected)).next).toEqual([]);
  });
  it("preserves a working owner across a conflict", async () => {
    const r = await reconcilePlugins([{ ...sample }], [], new Map(), activate);
    const changed = await reconcilePlugins(
      [{ ...sample, id: "other" }, { ...sample }],
      r.next,
      r.loaded,
      activate,
    );
    expect(changed.rows[0]?.error).toContain("multiple owners");
    expect(changed.next).toEqual(r.next);
  });
});

it("runs the reviewed client revision, preserves approvals and respects removal", async () => {
  const installation = "a".repeat(32);
  const prepared = await prepareSnapshot({
    source: "Local folder",
    manifest: JSON.stringify(
      fixtureManifest({ id: "reviewed", minFrontendVersion: "0.0.0-20270101.25" }),
    ),
    code: "export default function activate() {}",
  });
  const records = new Map<string, ClientRecord>();
  vi.spyOn(clientStore, "list").mockImplementation(async (storage) =>
    storage.startsWith("development:") ? [] : [...records.values()],
  );
  vi.spyOn(clientStore, "save").mockImplementation(async (_, record, expected) => {
    expect(expected).toEqual(records.get(record.id));
    records.set(record.id, record);
    return record.id;
  });
  vi.spyOn(clientStore, "remove").mockImplementation(async (_, id) => {
    records.delete(id);
  });
  const values = new Map<string, string>();
  const activateClient = vi
    .spyOn(loader, "activateSnapshot")
    .mockResolvedValue({ id: prepared.item.id, Runtime: () => null });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  vi.stubGlobal("fetch", async () =>
    Response.json({
      installation,
      entries: [sample],
    }),
  );
  try {
    await refreshPlugins();
    expect(pluginSnapshot().rows.map((row) => row.id)).toEqual(["sample"]);
    expect(getRegisteredPlugins()).toHaveLength(0);
    await pluginManagement.install(prepared);
    expect(pluginSnapshot().rows[1]).toMatchObject({
      clientInstalled: true,
      running: prepared.item.revision,
    });
    expect(records.get(prepared.item.id)?.snapshot).toEqual(prepared.snapshot);
    reportPluginFailure("reviewed", "Runtime");
    reportPluginFailure("reviewed", "Runtime");
    reportPluginFailure("reviewed", "Project menu");
    const approval = Array.from(values.entries());
    await refreshPlugins();
    expect(pluginSnapshot().rows.map((row) => row.id)).toEqual(["sample", "reviewed"]);
    const row = pluginSnapshot().rows[1]!;
    expect(row).toMatchObject({
      enabled: true,
      running: prepared.item.revision,
      failures: ["Runtime", "Project menu"],
    });
    expect(row.error).toBeUndefined();
    expect(pluginSnapshot().rows[0]?.enabled).toBe(false);
    // A UI refresh must retain the runtime and all existing subscriptions.
    const pluginInstance = getRegisteredPlugins()[0];
    expect(pluginInstance?.Runtime).toBeDefined();
    vi.spyOn(clientStore, "list").mockRejectedValueOnce(Error("storage unavailable"));
    await refreshPlugins();
    expect(pluginSnapshot().error).toContain("storage unavailable");
    expect(getRegisteredPlugins()[0]).toBe(pluginInstance);
    expect(Array.from(values.entries())).toEqual(approval);
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    await refreshPlugins();
    expect(getRegisteredPlugins()[0]).toBe(pluginInstance);
    expect(pluginSnapshot().rows[1]?.pending).toBeFalsy();
    expect(listener).toHaveBeenCalled();
    unsubscribe();
    listener.mockClear();
    await togglePlugin(pluginSnapshot().rows[1]!);
    expect(listener).not.toHaveBeenCalled();
    await refreshPlugins();
    expect(pluginSnapshot().rows[1]?.failures).toBeUndefined();
    expect(pluginSnapshot().rows[1]?.enabled).toBe(false);
    expect(pluginSnapshot().rows[1]?.pending).toBeFalsy();
    expect(getRegisteredPlugins()).toHaveLength(0);
    await togglePlugin(pluginSnapshot().rows[1]!);
    expect(pluginSnapshot().rows[1]?.enabled).toBe(true);
    expect(Array.from(values.entries())).toEqual(approval);
    await pluginManagement.remove(prepared.item.id);
    await refreshPlugins();
    expect(records.size).toBe(0);
    expect(values.size).toBe(0);
    expect(pluginSnapshot().rows.map((row) => row.id)).toEqual(["sample"]);
    expect(activateClient).toHaveBeenCalledWith(
      expect.objectContaining({ id: prepared.item.id }),
      prepared.snapshot.code,
      expect.any(AbortSignal),
    );
    expect(getRegisteredPlugins()).toHaveLength(0);
    records.set(prepared.item.id, {
      id: prepared.item.id,
      revision: "legacy",
      snapshot: {
        ...prepared.snapshot,
        manifest: JSON.stringify(fixtureManifest({ id: prepared.item.id })),
      },
    });
    await refreshPlugins();
    expect(pluginSnapshot().rejected).toEqual([prepared.item.id]);
    expect(pluginManagement.installedCopy(prepared.item.id)).toBeUndefined();
    await pluginManagement.install(prepared);
    expect(pluginSnapshot().rejected).toEqual([]);
    expect(pluginSnapshot().rows[1]).toMatchObject({
      enabled: true,
      running: prepared.item.revision,
      clientInstalled: true,
    });
    expect(getRegisteredPlugins()[0]).toBe(pluginInstance);
    const edited = await prepareSnapshot({ ...prepared.snapshot, readme: "Updated" });
    await togglePlugin(pluginSnapshot().rows[1]!);
    activateClient.mockClear();
    await pluginManagement.install(edited, prepared.item.revision);
    expect(pluginSnapshot().rows[1]).toMatchObject({
      enabled: false,
      revision: edited.item.revision,
    });
    expect(getRegisteredPlugins()).toHaveLength(0);
    expect(activateClient).not.toHaveBeenCalled();
    // Installing over a disabled copy is an explicit request to enable it.
    await pluginManagement.install(edited);
    expect(pluginSnapshot().rows[1]?.enabled).toBe(true);
    const origin = {
      kind: "github" as const,
      repositoryId: 10,
      ownerId: 5,
      ownerLogin: "team",
      url: "https://github.com/team/catalog",
      entry: "plugins/reviewed",
    };
    const remote = await prepareSnapshot({ ...edited.snapshot, source: origin.url, origin });
    await pluginManagement.install(remote);
    const next = await prepareSnapshot({ ...remote.snapshot, readme: "New revision" });
    const current = () => pluginSnapshot().rows[1]!;
    expect(canIncludeUpdate(current(), next)).toBe(false);
    await setIncludeInUpdates(current(), true);
    expect(canIncludeUpdate(current(), next)).toBe(true);
    for (const change of [
      { ownerId: 6 },
      { repositoryId: 11 },
      { entry: "other" },
      { url: origin.url + "/tree/test" },
    ]) {
      expect(
        canIncludeUpdate(current(), {
          ...next,
          snapshot: { ...next.snapshot, origin: { ...origin, ...change } },
        }),
      ).toBe(false);
    }
    for (const change of [
      { uses: ["network" as const] },
      { hostModules: true },
      { format: "html" as const },
      { connect: ["https://example.com"] },
    ]) {
      expect(canIncludeUpdate(current(), { ...next, item: { ...next.item, ...change } })).toBe(
        false,
      );
    }
    await setIncludeInUpdates(current(), false);
    expect(canIncludeUpdate(current(), next)).toBe(false);
    await setIncludeInUpdates(current(), true);
    await togglePlugin(current());
    await pluginManagement.install(next, current().revision);
    expect(current()).toMatchObject({
      enabled: false,
      includeInUpdates: true,
      revision: next.item.revision,
    });
    const transferred = await prepareSnapshot({
      ...next.snapshot,
      origin: { ...origin, ownerId: 6, ownerLogin: "another-team" },
      readme: "Transferred",
    });
    await pluginManagement.install(transferred, current().revision);
    expect(current().includeInUpdates).toBe(false);
    expect(current().enabled).toBe(false);
    const ours = await prepareSnapshot({ ...next.snapshot, origin: pluginCatalogOrigin });
    await pluginManagement.install(ours);
    expect(current().includeInUpdates).toBe(true);
    await setIncludeInUpdates(current(), false);
    const later = await prepareSnapshot({ ...ours.snapshot, readme: "Later" });
    await pluginManagement.install(later, current().revision);
    expect(current().includeInUpdates).toBe(false);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

it("bounds stalled activations together and retains healthy plugins", async () => {
  vi.useFakeTimers();
  try {
    const rows = ["slow", "stuck", "healthy"].map((id) => ({ ...sample, id }));
    const signals: AbortSignal[] = [];
    const pending = reconcilePlugins(rows, [], new Map(), async ({ id }, signal) => {
      if (id === "healthy") return { id };
      signals.push(signal);
      return new Promise<never>(() => {});
    });
    await vi.advanceTimersByTimeAsync(10_000);
    const { next, rows: result } = await pending;
    expect(next.map((plugin) => plugin.id)).toEqual(["healthy"]);
    expect(signals.map((signal) => signal.aborted)).toEqual([true, true]);
    expect(result.slice(0, 2).map((row) => row.error)).toEqual([
      expect.stringContaining("slow timed out"),
      expect.stringContaining("stuck timed out"),
    ]);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

it("resolves competing replacements in registration order even when the second loads first", async () => {
  const first = Promise.withResolvers<void>();
  const rows = ["first", "second"].map((id) => ({ ...sample, id }));
  const result = await reconcilePlugins(rows, [], new Map(), async (row) => {
    if (row.id === "first") await first.promise;
    else first.resolve();
    return activate(row);
  });
  expect(result.next.map((plugin) => plugin.id)).toEqual(["first"]);
  expect(result.rows[1]?.error).toMatch(/conflict/i);
});

it("releases startup when discovery stalls and reports the failure", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn(() => new Promise<never>(() => {}));
  vi.stubGlobal("fetch", fetch);
  try {
    const startup = refreshPlugins();
    await vi.advanceTimersByTimeAsync(10_000);
    await startup;
    expect(pluginSnapshot()).toMatchObject({
      busy: false,
      error: expect.stringContaining("discovery timed out"),
    });
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

// Runs the real conditional writes. Each request settles before its transaction does.
function stubIndexedDb() {
  const databases = new Map<string, Map<string, ClientRecord>>();
  const records = (name: string) => {
    const found = databases.get(name) ?? new Map<string, ClientRecord>();
    databases.set(name, found);
    return found;
  };
  const transaction = (name: string) => {
    const store = records(name);
    const tx: Record<string, unknown> = { error: null };
    let aborted = false;
    let pending = 0;
    const settle = () => {
      if (!pending) (tx[aborted ? "onabort" : "oncomplete"] as () => void)();
    };
    const request = <T>(run: () => T) => {
      const result: { result?: T; onsuccess?: () => void } = {};
      pending++;
      queueMicrotask(() => {
        try {
          result.result = run();
          result.onsuccess?.();
        } catch (error) {
          tx.error = error;
          aborted = true;
        }
        pending--;
        settle();
      });
      return result;
    };
    const put = (record: ClientRecord) => store.set(record.id, structuredClone(record));
    return Object.assign(tx, {
      abort: () => {
        aborted = true;
      },
      objectStore: () => ({
        get: (id: string) => request(() => structuredClone(store.get(id))),
        getAll: () => request(() => structuredClone([...store.values()])),
        put: (record: ClientRecord) => request(() => put(record)),
        add: (record: ClientRecord) =>
          request(() => {
            if (store.has(record.id)) throw new DOMException("", "ConstraintError");
            put(record);
          }),
        delete: (id: string) => request(() => store.delete(id)),
      }),
    });
  };
  vi.stubGlobal("indexedDB", {
    open: (name: string) => {
      const open: { result: unknown; onsuccess?: () => void } = {
        result: { transaction: () => transaction(name), close: () => {} },
      };
      queueMicrotask(() => open.onsuccess?.());
      return open;
    },
  });
  return (storage: string) => records("t3code:plugins:" + storage);
}

async function developmentFixture(code: string, format?: "html") {
  // The registry is shared by this file, so keep its installation.
  const installation = "a".repeat(32);
  const stored = stubIndexedDb();
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  vi.stubGlobal("fetch", async () => Response.json({ installation, entries: [] }));
  onTestFinished(async () => {
    stored(installation).clear();
    stored("development:" + installation).clear();
    await refreshPlugins();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  const manifest = (connect?: string[]) =>
    JSON.stringify(
      fixtureManifest({
        id: "demo",
        minFrontendVersion: "0.0.0-20270101.25",
        ...(format ? { format, title: "Demo" } : {}),
        ...(connect ? { connect } : {}),
      }),
    );
  const origin = {
    kind: "environment" as const,
    environmentId: EnvironmentId.make("vm"),
    label: "VM",
    path: "/repo",
    entry: "plugins/demo",
  };
  const build = (code: string, change: { path?: string; connect?: string[] } = {}) =>
    prepareSnapshot({
      source: "VM",
      origin: { ...origin, path: change.path ?? origin.path },
      manifest: manifest(change.connect),
      code,
    });
  const original = await prepareSnapshot({ source: "Catalog", manifest: manifest(), code });
  await refreshPlugins();
  await pluginManagement.install(original);
  return {
    build,
    original,
    values,
    row: () => pluginSnapshot().rows[0]!,
    originals: stored(installation),
    copies: stored("development:" + installation),
    running: () => getRegisteredPlugins()[0]?.htmlSurface?.html,
  };
}

it("keeps the original and its approval through development start, updates and stop", async () => {
  const { build, original, values, row, originals, copies, running } = await developmentFixture(
    "original",
    "html",
  );
  // Records saved by the earlier development mode still carry its flag.
  Object.assign(originals.get("demo")!, { development: "old" });
  await refreshPlugins();
  const before = structuredClone(originals.get("demo"));
  const approval = [...values];
  await expect(pluginManagement.startDevelopment(original, row())).rejects.toThrow(/environment/);

  await pluginManagement.startDevelopment(await build("one"), row());
  expect(running()).toBe("one");
  expect(pluginManagement.installedCopy("demo")?.code).toBe("one");
  expect(pluginManagement.originalCopy("demo")?.code).toBe("original");
  await pluginManagement.updateDevelopment(await build("two"), row());
  expect(running()).toBe("two");
  await expect(
    pluginManagement.updateDevelopment(await build("moved", { path: "/other" }), row()),
  ).rejects.toThrow(/approval changed/);
  const wider = await build("wider", { connect: ["https://api.github.com"] });
  await expect(pluginManagement.updateDevelopment(wider, row())).rejects.toThrow(
    /approval changed/,
  );
  await pluginManagement.install(wider, row().revision);
  expect(running()).toBe("wider");

  await expect(
    pluginManagement.proposeEdit("demo", row().revision, htmlEntry, "mine"),
  ).rejects.toThrow(/development folder/);
  for (const other of [original, await build("moved", { path: "/other" })])
    await expect(pluginManagement.install(other)).rejects.toThrow(/Development mode is on/);
  await expect(setIncludeInUpdates(row(), true)).rejects.toThrow(/development mode/);
  expect(originals.get("demo")).toEqual(before);

  await pluginManagement.stopDevelopment(row());
  expect(running()).toBe("original");
  expect(row().development).toBeUndefined();
  expect([...values]).toEqual(approval);
  expect(copies.size).toBe(0);

  // A disabled original returns disabled, and its flagged record can still be replaced.
  await togglePlugin(row());
  await pluginManagement.startDevelopment(await build("three"), row());
  expect(running()).toBe("three");
  await pluginManagement.stopDevelopment(row());
  expect(row().enabled).toBe(false);
  expect(running()).toBeUndefined();
  const next = await prepareSnapshot({ ...original.snapshot, code: "next" });
  await pluginManagement.install(next, row().revision);
  expect(originals.get("demo")).not.toHaveProperty("development");

  await pluginManagement.startDevelopment(await build("four"), row());
  await pluginManagement.remove("demo");
  expect([originals.size, copies.size, values.size]).toEqual([0, 0, 0]);
});

it("lets another window's development change win and keeps Stop available for broken copies", async () => {
  const { build, row, originals, copies, running } = await developmentFixture("original", "html");
  await pluginManagement.startDevelopment(await build("one"), row());
  const saveOther = async (code: string) => {
    const other = await build(code);
    copies.set("demo", {
      id: "demo",
      revision: other.item.revision,
      snapshot: structuredClone(other.snapshot),
    });
    return other.item.revision;
  };
  const revision = await saveOther("other window");
  await expect(pluginManagement.updateDevelopment(await build("two"), row())).rejects.toThrow(
    /Plugin changed/,
  );
  expect(copies.get("demo")?.snapshot.code).toBe("other window");
  // The failed save picks up the other window's copy, so later checks can succeed.
  expect(row().revision).toBe(revision);
  await saveOther("newer");
  await expect(pluginManagement.stopDevelopment(row())).rejects.toThrow(/Plugin changed/);
  expect(copies.size).toBe(1);
  await pluginManagement.stopDevelopment(row());
  expect(running()).toBe("original");

  // This window has not seen the copy, and must not change the original underneath it.
  await saveOther("unseen");
  const saved = originals.get("demo");
  await expect(pluginManagement.install(await build("update"), row().revision)).rejects.toThrow(
    /another window/,
  );
  expect(originals.get("demo")).toBe(saved);
  await pluginManagement.stopDevelopment(row());
  for (const change of [
    () => pluginManagement.toggle(row()),
    () => setIncludeInUpdates(row(), false),
  ]) {
    await saveOther("unseen");
    await expect(change()).rejects.toThrow(/another window/);
    await pluginManagement.stopDevelopment(row());
    expect(running()).toBe("original");
  }

  const stale = row();
  await saveOther("unseen");
  await expect(pluginManagement.startDevelopment(await build("two"), stale)).rejects.toThrow(
    /Plugin changed/,
  );

  copies.get("demo")!.snapshot.code = "tampered";
  await refreshPlugins();
  expect(row().error).toContain("Turn off development mode");
  expect(running()).toBeUndefined();
  await pluginManagement.stopDevelopment(row());
  expect(running()).toBe("original");

  await pluginManagement.startDevelopment(await build("one"), row());
  originals.clear();
  await refreshPlugins();
  expect(row().error).toContain("original installation is missing");
  expect(running()).toBeUndefined();
  await pluginManagement.stopDevelopment(row());
  expect(pluginSnapshot().rows).toEqual([]);

  await pluginManagement.install(await build("again"));
  await saveOther("unseen");
  await expect(pluginManagement.remove("demo")).rejects.toThrow(/another window/);
  expect([originals.size, copies.size]).toEqual([1, 1]);
  await saveOther("replacement");
  await expect(pluginManagement.remove("demo")).rejects.toThrow(/Plugin changed/);
  expect([originals.size, copies.size]).toEqual([1, 1]);
  await pluginManagement.remove("demo");
  expect([originals.size, copies.size]).toEqual([0, 0]);
});

it("waits for a reload before replacing running JavaScript in either direction", async () => {
  vi.spyOn(loader, "activateSnapshot").mockImplementation(async ({ id }) => ({ id }));
  const code = (name: string) => `export default function activate() { return "${name}" }`;
  const { build, original, row } = await developmentFixture(code("original"));
  const one = await build(code("one"));
  await pluginManagement.startDevelopment(one, row());
  expect(row()).toMatchObject({
    enabled: true,
    pending: true,
    revision: one.item.revision,
    running: original.item.revision,
  });
  await pluginManagement.stopDevelopment(row());
  expect(row()).toMatchObject({ enabled: true, running: original.item.revision });
  expect(row().pending).toBeFalsy();
});
