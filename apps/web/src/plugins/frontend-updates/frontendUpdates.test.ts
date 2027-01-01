import { compatibilityError } from "../releaseVersion";
import { expect, it, vi } from "vite-plus/test";
import {
  availableRelease,
  frontendNotes,
  installerEvent,
  installerWrite,
  installationKind,
  nativeTerminalAllowed,
} from "./frontendUpdates";

const current = "0.0.0-20261228.9";
const next = "0.0.0-20261228.10";
const assets = ["t3code-plugins.zip", "t3code-plugins.zip.sha256"].map((name) => ({ name }));

it("orders date and run number numerically and rejects incomplete or untrusted release paths", () => {
  const release = { tag_name: "frontend-v" + next, assets };
  expect(availableRelease(current, release)).toBe(next);
  for (const prefix of ["cli-v", "sdk-v"]) {
    expect(() => availableRelease(current, { ...release, tag_name: prefix + next })).toThrow();
  }
  expect(availableRelease(next, release)).toBeNull();
  expect(availableRelease("0.0.0-20261229.1", release)).toBeNull();
  expect(() => availableRelease(current, { ...release, assets: assets.slice(0, 1) })).toThrow();
  expect(() =>
    availableRelease(current, { ...release, tag_name: "frontend-v" + next + "/other" }),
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

it("retries a failed automatic check once, preserves a known update across transient failures, and clears it on disk mismatch", async () => {
  vi.useFakeTimers();
  vi.resetModules();
  vi.stubEnv("DEV", false);
  vi.stubEnv("VITE_PLUGINS_RELEASE", current);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { desktopBridge: {} }));
  let versionOnDisk = current;
  const github = vi
    .fn()
    .mockRejectedValueOnce(Error("offline"))
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(
      Response.json({ tag_name: "frontend-v" + next, assets, body: "- Latest change" }),
    )
    .mockRejectedValueOnce(Error("offline"));
  vi.stubGlobal("fetch", (url: string) =>
    url === "/VERSION.txt"
      ? new Response(versionOnDisk)
      : url.startsWith("/")
        ? new Response(null, { status: 404 })
        : url.includes("per_page=")
          ? Promise.resolve(new Response(null, { status: 503 }))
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
      notes: { releaseNotes: [{ version: next, items: ["Latest change"] }] },
      kind: "zip",
      error: null,
    });
    // Transient offline check an hour later keeps the known update visible.
    await vi.advanceTimersByTimeAsync(3600000);
    expect(github).toHaveBeenCalledTimes(4);
    expect(useFrontendUpdate.getState()).toMatchObject({
      checked: true,
      available: next,
      notes: { releaseNotes: [{ version: next, items: ["Latest change"] }] },
      kind: "zip",
      error: null,
    });
    // Once files on disk change, clear the update and tell the user to reload.
    versionOnDisk = next;
    await vi.advanceTimersByTimeAsync(120000);
    expect(useFrontendUpdate.getState()).toMatchObject({
      checked: false,
      available: null,
      kind: null,
    });
    expect(useFrontendUpdate.getState().error).toContain("Reload");
    stop();
    await vi.advanceTimersByTimeAsync(3600000);
    expect(github).toHaveBeenCalledTimes(4);
  } finally {
    stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  }
});

it("waits for a complete installer record for this release, ignoring shell output", () => {
  const record = (frontendUpdate: string, version = next, percent = 45) =>
    JSON.stringify({ frontendUpdate, version, percent });
  const start = "npx -y t3code-plugins@latest --yes --json\r\nnpm notice\r\n";
  expect(installerEvent(start + record("ready", current) + "\n", next)).toBeNull();
  const newer = "0.0.0-20261228.11";
  expect(installerEvent(record("selected", newer) + "\n", next)).toMatchObject({ version: newer });
  expect(
    installerEvent(record("downloading", newer) + "\n" + record("ready", newer) + "\n", next),
  ).toEqual({ version: newer, status: "ready" });
  expect(installerEvent(record("ready", "bad") + "\n", next)).toBeNull();
  const progress = start + "\x1b[0m" + record("downloading") + "\r\n";
  expect(installerEvent(progress + record("ready").slice(0, -1), next)).toEqual({
    status: "Downloading 45%",
    version: next,
  });
  expect(installerEvent(progress + record("ready") + "\r\n", next)).toEqual({
    status: "ready",
    version: next,
  });
  expect(installerEvent(progress + record("failed") + "\r\n", next)).toMatchObject({
    status: "failed",
    version: next,
  });
  expect(installerEvent(record("downloading", next, 200) + "\n", next)).toBeNull();
});

it("only writes to the original shell if the local home and offered version still match", () => {
  const shell = { pid: 42, status: "running", supportsConditionalWrites: true };
  const expected = { cwd: "/home/user", version: next };
  expect(installerWrite(shell, expected.cwd, next, expected)).toEqual({
    expectedPid: 42,
    data: "npx -y t3code-plugins@latest --yes --json\r",
  });
  expect(installerWrite(shell, expected.cwd, "0.0.0-20261228.11", expected)).not.toBeNull();
  expect(installerWrite(shell, null, next, expected)).toBeNull();
  expect(installerWrite(shell, "/other", next, expected)).toBeNull();
  expect(installerWrite(shell, expected.cwd, current, expected)).toBeNull();
  for (const change of [
    { supportsConditionalWrites: false },
    { pid: null },
    { status: "closed" },
  ]) {
    expect(installerWrite({ ...shell, ...change }, expected.cwd, next, expected)).toBeNull();
  }
});

it("keeps the designated latest release and limits change previews to six groups of eight", () => {
  const version = (n: number) => "0.0.0-20261228." + n;
  const body = [
    "## What's changed",
    ...Array.from({ length: 9 }, (_, i) => "- Change " + i),
    "## Full changelog",
    "- Install instructions",
  ].join("\n");
  const date = "2026-12-28T10:00:00Z";
  const notes = frontendNotes(version(1), version(11), { body, published_at: date }, [
    ...[1, 2, 3, 4, 5, 6, 7, 7, 10, 11, 12].map((n) => ({
      tag_name: "frontend-v" + version(n),
      body: "- Old",
    })),
    { tag_name: "frontend-v" + version(9), draft: true },
    { tag_name: "frontend-v" + version(8), prerelease: true },
    { tag_name: "frontend-vbad" },
  ]);
  expect(notes.releaseNotes.map((n) => n.version)).toEqual([11, 10, 7, 6, 5, 4].map(version));
  expect(notes.omittedReleaseCount).toBe(2);
  expect(notes.releaseNotes[0]).toMatchObject({ releasedAt: date, totalItems: 9 });
  expect(notes.releaseNotes[0]?.items).toHaveLength(8);
});

it("keeps a release link without treating the old installation paragraph as changes", () => {
  expect(
    frontendNotes(current, next, { body: "Install the frontend", published_at: "bad" }, [])
      .releaseNotes,
  ).toEqual([{ version: next, items: [], totalItems: 0 }]);
});

it("checks plugin minimums in date and numeric build order", () => {
  const min = "0.0.0-20270101.10";
  expect(compatibilityError(min, "0.0.0-20270101.9")).toContain(min);
  expect(compatibilityError(min, min)).toBeUndefined();
  expect(compatibilityError(min, "0.0.0-20270102.1")).toBeUndefined();
  expect(compatibilityError(min, undefined)).toContain("VITE_PLUGINS_RELEASE");
});
