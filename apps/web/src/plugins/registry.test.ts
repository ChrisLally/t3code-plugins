import * as loader from "./loader";
import { jsEntry } from "./catalog";
import { fixtureManifest } from "../../scripts/pluginFixtures";
import { clientStore, type ClientRecord } from "./clientStore";
import { prepareSnapshot } from "./installation/installSource";
import { describe, expect, it, vi } from "vite-plus/test";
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
  vi.spyOn(clientStore, "list").mockImplementation(async () => [...records.values()]);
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
    expect(current().includeInUpdates).toBeUndefined();
    expect(current().enabled).toBe(false);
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
