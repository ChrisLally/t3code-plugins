import { clientStore, type ClientRecord } from "./clientStore";
import { prepareSnapshot } from "./installSource";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  getRegisteredPlugins,
  pluginManagement,
  subscribe,
  runningPlugin,
  reconcilePlugins,
  pluginSnapshot,
  pluginIconUrl,
  refreshPlugins,
  setDevSourceDiscoveryForTest,
  togglePlugin,
  startPlugins,
} from "./registry";
import type { Installed } from "./catalog";
const sample = {
  id: "sample",
  version: "1",
  apiVersion: 1,
  revision: "a".repeat(64),
  files: ["index.js"],
  enabled: true,
};
const activate = async ({ id }: Installed) => ({ id, replace: { settingsAccount: () => null } });
const unexpected = async () => {
  throw Error("Unexpected evaluation");
};
describe("plugin lifecycle", () => {
  it("shows declared logos without activating disabled plugins or loading unlisted files", () => {
    const row = { ...sample, enabled: false, icon: "images/logo.png" };
    expect(pluginIconUrl(row, "light")).toBeUndefined();
    expect(pluginIconUrl({ ...row, files: [...row.files, row.icon] }, "dark")).toBe(
      `/plugins/sample/${sample.revision}/images/logo.png`,
    );
    expect(
      pluginIconUrl(
        { ...row, development: { manifest: sample, activate: unexpected, devIcons: ["dev-logo"] } },
        "light",
      ),
    ).toBe("dev-logo");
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
    const r = await reconcilePlugins(
      [{ ...sample, enabled: false }],
      [],
      new Map(),
      true,
      unexpected,
    );
    expect(r.next).toHaveLength(0);
    expect(r.rows[0]?.error).toBeUndefined();
  });
  it("does not replace running JavaScript on refresh", async () => {
    const r = await reconcilePlugins([{ ...sample }], [], new Map(), false, activate);
    const update = await reconcilePlugins(
      [{ ...sample, revision: "b".repeat(64), enabled: false }],
      r.next,
      r.loaded,
      false,
      unexpected,
    );
    expect(update.rows[0]).toMatchObject({
      enabled: false,
      pending: true,
      running: sample.revision,
    });
    expect(update.next).toEqual(r.next);
    const removal = await reconcilePlugins([], r.next, r.loaded, false, unexpected);
    expect(removal.next).toHaveLength(0);
  });
  it("holds provider changes until reload and lets users cancel", async () => {
    const r = await reconcilePlugins([{ ...sample }], [], new Map(), false, async ({ id }) => ({
      id,
      Provider: () => null,
    }));
    expect(r.next).toHaveLength(0);
    expect(r.rows[0]?.pending).toBe(true);
    const cancel = await reconcilePlugins(
      [{ ...sample, enabled: false }],
      r.next,
      r.loaded,
      false,
      unexpected,
    );
    expect(cancel.rows[0]?.pending).toBeFalsy();
  });
  it("preserves a working owner across a conflict", async () => {
    const r = await reconcilePlugins([{ ...sample }], [], new Map(), true, activate);
    const changed = await reconcilePlugins(
      [{ ...sample, id: "other" }, { ...sample }],
      r.next,
      r.loaded,
      false,
      activate,
    );
    expect(changed.rows[0]?.error).toContain("multiple owners");
    expect(changed.next).toEqual(r.next);
  });
});

it("uses one live source entry, preserves installed approvals and respects removal", async () => {
  const installation = "a".repeat(32);
  const built = { ...sample, id: "bundled", optional: true };
  const prepared = await prepareSnapshot({
    source: "Included with this frontend",
    origin: { kind: "bundled", id: built.id },
    manifest: JSON.stringify({ id: built.id, apiVersion: 1 }),
    code: "export default function activate() {}",
  });
  const records = new Map<string, ClientRecord>();
  vi.spyOn(clientStore, "list").mockImplementation(async () => [...records.values()]);
  vi.spyOn(clientStore, "save").mockImplementation(async (_, record) => {
    records.set(record.id, record);
    return record.id;
  });
  vi.spyOn(clientStore, "remove").mockImplementation(async (_, id) => {
    records.delete(id);
  });
  const values = new Map<string, string>();
  setDevSourceDiscoveryForTest(async () => [
    {
      manifest: { id: "bundled", version: "1", apiVersion: 1 },
      activate: async () => ({ id: "bundled", Provider: ({ children }) => children }),
    },
  ]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  vi.stubGlobal("fetch", async () =>
    Response.json({
      installation,
      entries: [built, sample],
    }),
  );
  try {
    await startPlugins();
    expect(pluginSnapshot().rows.map((row) => row.id)).toEqual(["sample"]);
    expect(getRegisteredPlugins()).toHaveLength(0);
    await pluginManagement.install(prepared);
    expect(pluginSnapshot().rows[1]).toMatchObject({ clientInstalled: true, pending: true });
    expect(records.get(built.id)?.snapshot).toEqual(prepared.snapshot);
    const approval = Array.from(values.entries());
    await startPlugins();
    expect(pluginSnapshot().rows.map((row) => row.id)).toEqual(["sample", "bundled"]);
    const row = pluginSnapshot().rows[1]!;
    expect(row).toMatchObject({ enabled: true, running: "source" });
    expect(pluginSnapshot().rows[0]?.enabled).toBe(false);
    // A UI refresh must retain the root provider and all existing subscriptions.
    const provider = getRegisteredPlugins()[0];
    expect(provider?.Provider).toBeDefined();
    vi.spyOn(clientStore, "list").mockRejectedValueOnce(Error("storage unavailable"));
    await refreshPlugins();
    expect(pluginSnapshot().error).toContain("storage unavailable");
    expect(getRegisteredPlugins()[0]).toBe(provider);
    expect(Array.from(values.entries())).toEqual(approval);
    const listener = vi.fn();
    const unsubscribe = subscribe(listener);
    await refreshPlugins();
    expect(getRegisteredPlugins()[0]).toBe(provider);
    expect(pluginSnapshot().rows[1]?.pending).toBeFalsy();
    expect(listener).toHaveBeenCalled();
    unsubscribe();
    listener.mockClear();
    await togglePlugin(pluginSnapshot().rows[1]!);
    expect(listener).not.toHaveBeenCalled();
    await refreshPlugins();
    expect(pluginSnapshot().rows[1]).toMatchObject({ enabled: false, pending: true });
    await togglePlugin(pluginSnapshot().rows[1]!);
    expect(pluginSnapshot().rows[1]?.enabled).toBe(true);
    expect(Array.from(values.entries())).toEqual(approval);
    await pluginManagement.remove(built.id);
    await refreshPlugins();
    expect(records.size).toBe(0);
    expect(values.size).toBe(0);
    expect(pluginSnapshot().rows.map((row) => row.id)).toEqual(["sample"]);
    expect(pluginSnapshot().available?.[0]?.id).toBe(built.id);
    expect(getRegisteredPlugins()[0]).toBe(provider);
    await pluginManagement.install(prepared);
    expect(pluginSnapshot().rows[1]).toMatchObject({
      enabled: true,
      running: "source",
      clientInstalled: true,
    });
    expect(getRegisteredPlugins()[0]).toBe(provider);
  } finally {
    vi.restoreAllMocks();
    setDevSourceDiscoveryForTest();
    vi.unstubAllGlobals();
  }
});

it("bounds stalled activations together and retains healthy plugins", async () => {
  vi.useFakeTimers();
  try {
    const rows = ["slow", "stuck", "healthy"].map((id) => ({ ...sample, id }));
    const signals: AbortSignal[] = [];
    const pending = reconcilePlugins(rows, [], new Map(), true, async ({ id }, signal) => {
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
  const result = await reconcilePlugins(rows, [], new Map(), true, async (row) => {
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
    const startup = startPlugins();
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
