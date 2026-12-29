import { expect, it, vi } from "vite-plus/test";
import { availableRelease, installationKind, nativeTerminalAllowed } from "./frontendUpdates";

const current = "0.0.0-20261228.9";
const next = "0.0.0-20261228.10";
const assets = ["t3code-plugins.zip", "t3code-plugins.zip.sha256"].map((name) => ({ name }));

it("orders date and run number numerically and rejects incomplete or untrusted release paths", () => {
  const release = { tag_name: "v" + next, assets };
  expect(availableRelease(current, release)).toBe(next);
  expect(availableRelease(next, release)).toBeNull();
  expect(availableRelease("0.0.0-20261229.1", release)).toBeNull();
  expect(() => availableRelease(current, { ...release, assets: assets.slice(0, 1) })).toThrow();
  expect(() =>
    availableRelease(current, { ...release, tag_name: "v" + next + "/other" }),
  ).toThrow();
});

it("requires the marker and running build to agree before offering a managed update", () => {
  const marker = { installer: "t3code-plugins", version: current };
  expect(installationKind(current, current + "\n", marker)).toBe("managed");
  expect(installationKind(current, current, undefined)).toBe("zip");
  expect(() => installationKind(current, next, marker)).toThrow(/Reload/);
  expect(() => installationKind(current, current, { ...marker, version: next })).toThrow();
  expect(() => installationKind(current, current, { ...marker, installer: "other" })).toThrow();
});

it("requires a permitted native desktop host, independent of the active project", () => {
  const input = {
    primary: "mac",
    host: "mac",
    clientOS: "darwin",
    serverOS: "darwin",
    wsl: false,
    permitted: true,
  };
  expect(nativeTerminalAllowed(input)).toBe(true);
  for (const change of [
    { primary: null },
    { host: null },
    { host: "vm" },
    { serverOS: "linux" },
    { permitted: false },
    { wsl: true },
    { clientOS: "win32", serverOS: "linux" },
  ]) {
    expect(nativeTerminalAllowed({ ...input, ...change })).toBe(false);
  }
});

it("retries a failed automatic check once, then checks hourly and never treats failure as current", async () => {
  vi.useFakeTimers();
  vi.resetModules();
  vi.stubEnv("DEV", false);
  vi.stubEnv("VITE_PLUGINS_RELEASE", current);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { desktopBridge: {} }));
  const github = vi
    .fn()
    .mockRejectedValueOnce(Error("offline"))
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(Response.json({ tag_name: "v" + next, assets }));
  vi.stubGlobal("fetch", (url: string) =>
    url === "/VERSION.txt"
      ? new Response(current)
      : url.startsWith("/")
        ? new Response(null, { status: 404 })
        : github(),
  );
  const { startFrontendChecks, useFrontendUpdate } = await import("./frontendUpdates");
  const stop = startFrontendChecks();
  try {
    await vi.advanceTimersByTimeAsync(15000);
    expect(useFrontendUpdate.getState()).toMatchObject({ checked: false, error: "offline" });
    await vi.advanceTimersByTimeAsync(120000);
    expect(useFrontendUpdate.getState().error).toContain("limited");
    await vi.advanceTimersByTimeAsync(3599999);
    expect(github).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(useFrontendUpdate.getState()).toMatchObject({
      checked: true,
      available: next,
      kind: "zip",
      error: null,
    });
    stop();
    await vi.advanceTimersByTimeAsync(3600000);
    expect(github).toHaveBeenCalledTimes(3);
  } finally {
    stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  }
});
