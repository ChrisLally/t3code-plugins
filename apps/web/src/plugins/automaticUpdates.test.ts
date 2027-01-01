import { afterEach, expect, it, vi } from "vite-plus/test";
import { checkForUpdates } from "./automaticUpdates";
import { scheduleUpdateChecks } from "./updateSchedule";
import * as registry from "./registry";
import * as source from "./installSource";
import { defaultLibrary } from "./savedSources";

afterEach(() => {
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
  vi.spyOn(registry, "pluginSnapshot").mockReturnValue({ rows, busy: false });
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
  const result = await checkForUpdates(new AbortController().signal, async () => undefined);
  expect(result.offers.map((o) => o.name)).toEqual(["Remote"]);
  expect(result.failures).toEqual(["Broken: unavailable"]);
  expect(checks.mock.calls.map(([row]) => row.id)).toEqual(["remote", "broken"]);
  expect(install).not.toHaveBeenCalled();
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
