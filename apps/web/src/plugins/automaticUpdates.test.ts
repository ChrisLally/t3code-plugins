import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import {
  applyPluginUpdates,
  checkForUpdates,
  checkPluginUpdates,
  checkedUpdate,
  checkInstalledUpdate,
  recheckPluginUpdates,
  recordManagerCheck,
  clearPluginUpdate,
  resetPluginChecks,
  startPluginChecks,
} from "./automaticUpdates";
import { scheduleUpdateChecks } from "./updateSchedule";
import * as registry from "./registry";
import * as source from "./installation/installSource";
import { pluginUpdatePresentation } from "./upstream/sidebarPluginUpdates";
import { changeLibraries, defaultLibrary } from "./installation/savedSources";

const catalog = { root: "", installation: "device", entries: [] };
let stored: Map<string, string>;
beforeEach(() => {
  stored = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
});
afterEach(() => {
  resetPluginChecks();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("reports saved-source changes without installing or prompting for local files", async () => {
  const rows = ["remote", "broken", "folder", "watched", "edited", "checkout"].map((id) => ({
    id,
    enabled: true,
    revision: "before",
    files: [],
    minFrontendVersion: "0.0.0-20270101.27",
    clientInstalled: id !== "checkout",
    ...(id === "watched" ? { development: "watch" } : {}),
  }));
  vi.spyOn(registry, "pluginSnapshot").mockReturnValue({ rows, catalog, busy: false });
  vi.spyOn(registry.pluginManagement, "installedCopy").mockImplementation((id) => ({
    source: id === "edited" ? source.clientEditSource : "GitHub",
    code: "",
    manifest: "",
    origin: id === "folder" ? { kind: "folder", name: id } : defaultLibrary.origin,
  }));
  const install = vi.spyOn(registry.pluginManagement, "install");
  const checks = vi.spyOn(source, "checkPluginUpdate").mockImplementation(async (row, snapshot) => {
    if (row.id === "broken") throw Error("unavailable");
    return {
      status: "available",
      prepared: {
        snapshot,
        item: { ...row, files: [], minFrontendVersion: "0.0.0-20270101.27", revision: "after" },
      },
    };
  });
  const result = await checkForUpdates(
    new AbortController().signal,
    "device",
    async () => undefined,
  );
  expect(result.offers.map((o) => o.name)).toEqual(["Remote"]);
  expect(result.failures).toEqual([
    { id: "broken", revision: "before", message: "Broken: unavailable" },
  ]);
  expect(checks.mock.calls.map(([row]) => row.id)).toEqual(["remote", "broken"]);
  expect(install).not.toHaveBeenCalled();
  await expect(
    checkInstalledUpdate("watched", "before", new AbortController().signal),
  ).rejects.toThrow(/Development mode is on/);
});

it("shares the frontend cadence and keeps manual checks available when scheduling is off", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("window", new EventTarget());
  const run = vi
    .fn(async (_signal: AbortSignal) => true)
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(false);
  const schedule = scheduleUpdateChecks(true, run);
  await vi.advanceTimersByTimeAsync(14999);
  expect(run).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(run).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(120000);
  expect(run).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(3600000);
  expect(run).toHaveBeenCalledTimes(3);
  schedule.stop();
  expect(run.mock.calls[2]?.[0].aborted).toBe(true);
  const manual = scheduleUpdateChecks(false, run);
  await vi.advanceTimersByTimeAsync(3600000);
  expect(run).toHaveBeenCalledTimes(3);
  await manual.check();
  expect(run).toHaveBeenCalledTimes(4);
  manual.stop();
});

it("preserves checked snapshots across timer changes and rechecks approval for each partial install", async () => {
  vi.stubGlobal("window", new EventTarget());
  const rows = ["one", "revoked", "broken", "last", "unreachable"].map((id) => ({
    id,
    revision: "installed",
    enabled: true,
    clientInstalled: true,
    files: [],
    minFrontendVersion: "0.0.0-20270101.27",
    includeInUpdates: true as const,
  }));
  vi.spyOn(registry, "pluginSnapshot").mockReturnValue({ rows, catalog, busy: false });
  vi.spyOn(registry.pluginManagement, "installedCopy").mockImplementation((id) => ({
    code: id,
    source: "GitHub",
    manifest: "",
    origin: defaultLibrary.origin,
  }));
  const prepared = (snapshot: source.Snapshot) => ({
    snapshot,
    item: { ...rows[0]!, id: snapshot.code, revision: "new" },
  });
  vi.spyOn(source, "checkPluginUpdate").mockImplementation(async (row, snapshot) => {
    if (row.id === "unreachable") throw Error("offline");
    return { status: "available", prepared: prepared(snapshot) };
  });
  vi.spyOn(source, "prepareSnapshot").mockImplementation(async (snapshot) => prepared(snapshot));
  vi.spyOn(registry, "canIncludeUpdate").mockImplementation((row) => row.id !== "revoked");
  const install = vi
    .spyOn(registry.pluginManagement, "install")
    .mockImplementation(async (next) => {
      if (next.item.id === "broken") throw Error("write failed");
    });
  const manager = {
    check: async () => ({ notice: "Update the frontend first." }),
    canInclude: () => true,
    apply: async () => {},
  };
  const stop = startPluginChecks("device", false, manager);
  const report = await checkPluginUpdates();
  expect(report.managerNotice).toBe("Update the frontend first.");
  expect(report.failures.map((f) => f.id)).toEqual(["unreachable"]);
  expect(install).not.toHaveBeenCalled();
  stop();
  clearPluginUpdate("unreachable");
  expect((await checkPluginUpdates()).failures).toEqual([]);
  const stopAgain = startPluginChecks("device", true, manager);
  try {
    const review = checkedUpdate("one", "installed");
    expect(review).toEqual(report.offers[0]?.next);
    expect(review).not.toBe(report.offers[0]?.next);
    const result = await applyPluginUpdates(report.offers);
    expect(result.saved).toEqual(["One", "Last"]);
    expect(result.failures).toEqual([expect.stringContaining("Revoked:"), "Broken: write failed"]);
    expect(install.mock.calls.map(([next, revision]) => [next.item.id, revision])).toEqual([
      ["one", "installed"],
      ["broken", "installed"],
      ["last", "installed"],
    ]);
    expect(checkedUpdate("one", "installed")).toBeUndefined();
    expect(checkedUpdate("broken", "installed")).toBeDefined();
    expect((await applyPluginUpdates(report.offers.slice(0, 1))).saved).toEqual([]);
  } finally {
    stopAgain();
  }
});

it("keeps native Desktop and manual check actions until a combined update is available", () => {
  expect(pluginUpdatePresentation([], false, "Update Desktop", false).combined).toBe(false);
  expect(pluginUpdatePresentation(["Manager"], false, null, false)).toMatchObject({
    combined: false,
    separateReview: true,
  });
  expect(pluginUpdatePresentation(["Manager"], false, "Update Desktop", false).combined).toBe(
    false,
  );
  expect(
    pluginUpdatePresentation(["Manager"], false, "Update Desktop and providers", true),
  ).toMatchObject({
    combined: true,
    summary: "Update Desktop and providers\nPlugin updates: Manager",
  });
  expect(pluginUpdatePresentation(["Counter"], true, null, false).combined).toBe(true);
});

it("keeps manual review results when dismissed and when an older check finishes", async () => {
  vi.stubGlobal("window", new EventTarget());
  const row = {
    id: "counter",
    revision: "installed",
    files: [],
    minFrontendVersion: "0.0.0-20270101.27",
    enabled: true,
    clientInstalled: true,
  };
  const snapshot = {
    source: "GitHub",
    code: "installed",
    manifest: "",
    origin: defaultLibrary.origin,
  };
  const next = { item: { ...row, revision: "manual" }, snapshot: { ...snapshot, code: "manual" } };
  const manager = { ...next, item: { ...next.item, id: "plugin-manager" } };
  vi.spyOn(registry, "pluginSnapshot").mockReturnValue({ rows: [row], catalog, busy: false });
  vi.spyOn(registry.pluginManagement, "installedCopy").mockReturnValue(snapshot);
  const pending = Promise.withResolvers<source.PluginUpdateCheck>();
  const started = Promise.withResolvers<void>();
  vi.spyOn(source, "checkPluginUpdate")
    .mockImplementationOnce(() => {
      started.resolve();
      return pending.promise;
    })
    .mockResolvedValueOnce({ status: "available", prepared: next })
    .mockResolvedValueOnce({ status: "up-to-date" });
  const stop = startPluginChecks("device", false, {
    check: async () => ({ notice: "Older notice" }),
    canInclude: () => true,
    apply: async () => {},
  });
  try {
    const pass = checkPluginUpdates();
    await started.promise;
    const check = () => checkInstalledUpdate(row.id, row.revision, new AbortController().signal);
    const review = await check();
    expect(review).toEqual(next);
    expect(review).not.toBe(next);
    recordManagerCheck(manager);
    pending.resolve({ status: "up-to-date" });
    const result = await pass;
    expect(result.managerNotice).toBeUndefined();
    expect(result.offers).toHaveLength(2);
    expect(checkedUpdate(row.id, row.revision)).toEqual(next);
    expect(checkedUpdate("plugin-manager", "")).toEqual(manager);
    await check();
    recordManagerCheck(undefined);
    expect(checkedUpdate(row.id, row.revision)).toBeUndefined();
    expect(checkedUpdate("plugin-manager", "")).toBeUndefined();
  } finally {
    stop();
  }
});

it("updates Plugin Manager with everything else unless the person opted out", async () => {
  vi.stubGlobal("window", Object.assign(new EventTarget(), { localStorage }));
  vi.spyOn(registry, "pluginSnapshot").mockReturnValue({ rows: [], catalog, busy: false });
  const next = {
    item: {
      id: "plugin-manager",
      revision: "new",
      files: [],
      minFrontendVersion: "0.0.0-20270101.27",
    },
    snapshot: { source: "GitHub", code: "", manifest: "" },
  };
  const apply = vi.fn(async () => {});
  const stop = startPluginChecks("device", false, {
    check: async () => next,
    canInclude: () => true,
    apply,
  });
  try {
    const { offers } = await checkPluginUpdates();
    stored.set("t3code:plugins:device:includeManager", "false");
    expect((await applyPluginUpdates(offers)).failures).toEqual([
      "Plugin Manager: Approval or package changed. Check for updates again.",
    ]);
    expect(apply).not.toHaveBeenCalled();
    stored.clear();
    // Another window changed what the catalog follows.
    changeLibraries("device", defaultLibrary, "latest");
    expect((await applyPluginUpdates(offers)).failures).toEqual([
      expect.stringContaining("Updates setting changed"),
    ]);
    expect(apply).not.toHaveBeenCalled();
    changeLibraries("device", defaultLibrary, "releases");
    apply.mockRejectedValueOnce(Error("Turn off development mode"));
    expect(await applyPluginUpdates(offers)).toEqual({
      saved: [],
      failures: ["Plugin Manager: Turn off development mode"],
      managerSaved: false,
    });
    expect(await applyPluginUpdates(offers)).toEqual({
      saved: ["Plugin Manager"],
      failures: [],
      managerSaved: true,
    });
    expect(apply).toHaveBeenLastCalledWith(next);
    expect(checkedUpdate("plugin-manager", "")).toBeUndefined();
  } finally {
    stop();
  }
});

it("drops earlier offers and checks again when a catalog changes what it follows", async () => {
  vi.stubGlobal("window", new EventTarget());
  const row = {
    id: "counter",
    revision: "installed",
    files: [],
    minFrontendVersion: "0.0.0-20270101.27",
    enabled: true,
    clientInstalled: true,
  };
  const snapshot = { source: "GitHub", code: "", manifest: "", origin: defaultLibrary.origin };
  vi.spyOn(registry, "pluginSnapshot").mockReturnValue({ rows: [row], catalog, busy: false });
  vi.spyOn(registry.pluginManagement, "installedCopy").mockReturnValue(snapshot);
  const started = Promise.withResolvers<void>();
  const slow = Promise.withResolvers<void>();
  vi.spyOn(source, "checkPluginUpdate").mockImplementation(async (...args) => {
    started.resolve();
    await slow.promise;
    return args[5]
      ? { status: "available", prepared: { snapshot, item: { ...row, revision: "main" } } }
      : { status: "up-to-date" };
  });
  changeLibraries("device", defaultLibrary, "latest");
  const stop = startPluginChecks("device", false, {
    check: async () => undefined,
    canInclude: () => true,
    apply: async () => {},
  });
  try {
    const first = checkPluginUpdates();
    await started.promise;
    changeLibraries("device", defaultLibrary, "releases");
    const again = recheckPluginUpdates();
    slow.resolve();
    // The older check finished, but its offers followed the previous setting.
    expect((await first).offers).toEqual([]);
    await again;
    expect(checkedUpdate(row.id, row.revision)).toBeUndefined();
  } finally {
    stop();
  }
});
