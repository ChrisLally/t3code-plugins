import { afterEach, expect, it, vi } from "vite-plus/test";
import { toastManager } from "../components/ui/toast";
import {
  saveUpdateEverythingResult,
  startDesktopUpdateLaunchNotice,
} from "../components/sidebar/updateEverythingRun";
import { runWithPluginUpdates, withPluginResult } from "./pluginUpdateResult";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("keeps T3's summary and failures alongside plugin results until reload", () => {
  const native = {
    type: "error" as const,
    title: "Updated Desktop",
    description: "Provider unavailable",
  };
  const result = {
    localVersion: "1.2.3",
    updatedServers: 0,
    updatedProviders: 0,
    restarting: [],
    failures: [native.description],
  };
  expect(withPluginResult(native, result, "1.2.3")).toBe(native);
  expect(
    withPluginResult(
      native,
      { ...result, pluginSummary: "Saved Counter", pluginReload: "Reload now" },
      "1.2.3",
    ),
  ).toEqual({
    ...native,
    description: "Saved Counter\nProvider unavailable\nReload now",
  });
});

it("reports partial plugin installs after restart without asking for another reload", async () => {
  const store = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    },
  });
  using toast = vi.spyOn(toastManager, "add");
  saveUpdateEverythingResult({
    localVersion: null,
    updatedServers: 0,
    updatedProviders: 0,
    restarting: [],
    pluginSummary: "Saved plugin updates: Counter.",
    pluginReload: "Reload now",
    failures: ["Notes: offline"],
  });
  const stop = startDesktopUpdateLaunchNotice();
  try {
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "error",
          title: "Saved plugin updates: Counter.",
          data: expect.objectContaining({ copyText: "Notes: offline" }),
        }),
      ),
    );
    expect(store.has("t3code:update-everything-result:v1")).toBe(false);
  } finally {
    stop();
  }
});

const saved = { summary: "Saved Counter", reload: "Reload now", failures: [] as string[] };
const partial = { ...saved, failures: ["Notes: offline"] };
const frontend = { version: "2.0.0", install: async () => true };

function updateRun(
  plugins: typeof saved | null,
  options: Partial<Parameters<typeof runWithPluginUpdates>[0]> = {},
) {
  const effects = {
    applyPlugins: plugins && vi.fn(async () => ({ ...plugins, prompt: "Continue?" })),
    confirm: vi.fn(async () => true),
    showResult: vi.fn(),
    runNative: vi.fn(async () => {}),
  };
  const input = { allowed: true, hasNativeUpdates: true, frontend: null, ...effects, ...options };
  return { ...effects, run: () => runWithPluginUpdates(input) };
}

it.each([
  { name: "native updates", plugins: saved, options: {}, additional: saved },
  {
    name: "a frontend update after plugins",
    plugins: saved,
    options: { hasNativeUpdates: false, frontend },
    additional: { ...saved, frontend },
  },
  {
    name: "only a frontend update",
    plugins: null,
    options: { hasNativeUpdates: false, frontend },
    additional: { frontend },
  },
  { name: "no plugin updates", plugins: null, options: { allowed: false }, additional: undefined },
])("continues without asking: $name", async ({ plugins, options, additional }) => {
  const update = updateRun(plugins, options);
  await update.run();
  expect(update.runNative).toHaveBeenCalledExactlyOnceWith(additional);
  expect(update.confirm).not.toHaveBeenCalled();
  expect(update.showResult).not.toHaveBeenCalled();
});

it.each([true, false])("asks before continuing past a failed plugin: %s", async (accepted) => {
  const confirm = vi.fn(async () => accepted);
  const update = updateRun(partial, { confirm });
  await update.run();
  expect(confirm).toHaveBeenCalledExactlyOnceWith("Continue?");
  if (accepted) {
    expect(update.runNative).toHaveBeenCalledExactlyOnceWith(partial);
    expect(update.showResult).not.toHaveBeenCalled();
  } else {
    expect(update.runNative).not.toHaveBeenCalled();
    expect(update.showResult).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        pluginSummary: partial.summary,
        pluginReload: partial.reload,
        failures: partial.failures,
      }),
    );
  }
});

it("reports plugin-only updates without asking, even when one fails", async () => {
  const update = updateRun(partial, { hasNativeUpdates: false });
  await update.run();
  expect(update.showResult).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ pluginSummary: partial.summary, failures: partial.failures }),
  );
  expect(update.confirm).not.toHaveBeenCalled();
  expect(update.runNative).not.toHaveBeenCalled();
});

it("does nothing when included plugin updates are not allowed", async () => {
  const update = updateRun(saved, { allowed: false });
  await update.run();
  expect(update.applyPlugins).not.toHaveBeenCalled();
  expect(update.confirm).not.toHaveBeenCalled();
  expect(update.showResult).not.toHaveBeenCalled();
  expect(update.runNative).not.toHaveBeenCalled();
});
