import { afterEach, expect, it, vi } from "vite-plus/test";
import { toastManager } from "../components/ui/toast";
import {
  saveUpdateEverythingResult,
  startDesktopUpdateLaunchNotice,
} from "../components/sidebar/updateEverythingRun";
import { withPluginResult } from "./pluginUpdateResult";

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
