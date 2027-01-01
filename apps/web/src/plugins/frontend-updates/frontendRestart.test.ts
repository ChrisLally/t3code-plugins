import type { DesktopUpdateState } from "@t3tools/contracts/ipc";
import { afterEach, expect, it, vi } from "vite-plus/test";
import {
  acceptsDesktopDownload,
  armRestart,
  cancelRestart,
  takeRestart,
  matchesRestart,
  type RestartTarget,
} from "./frontendRestart";

const target: RestartTarget = {
  currentVersion: "1.0.0",
  channel: "latest",
  desktop: "1.0.1",
  frontend: "0.0.0-20261229.11",
  savedAt: 1000,
};
const saved = {
  localVersion: target.desktop,
  frontendVersion: target.frontend,
  savedAt: target.savedAt,
};
const state: DesktopUpdateState = {
  enabled: true,
  status: "downloaded",
  currentVersion: target.currentVersion,
  channel: target.channel,
  downloadedVersion: target.desktop,
  hostArch: "x64",
  appArch: "x64",
  runningUnderArm64Translation: false,
  availableVersion: target.desktop,
  releaseNotes: [],
  omittedReleaseCount: 0,
  downloadPercent: null,
  checkedAt: null,
  message: null,
  errorContext: null,
  canRetry: false,
};
function session() {
  const store = new Map<string, string>();
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  };
  vi.stubGlobal("window", { sessionStorage: storage });
  armRestart(target);
  return storage;
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

it("consumes approval on the first reload even if the handoff is invalid", () => {
  const storage = session();
  expect(takeRestart(storage, 2000, saved, true)).toEqual(target);
  expect(takeRestart(storage, 2001, saved, true)).toBeNull();
  for (const record of [
    null,
    { ...saved, savedAt: 900 },
    { ...saved, frontendVersion: "different" },
    { ...saved, localVersion: "different" },
  ]) {
    armRestart(target);
    expect(takeRestart(storage, 2000, record, true)).toBeNull();
    expect(takeRestart(storage, 2000, saved, true)).toBeNull();
  }
  armRestart(target);
  expect(takeRestart(storage, 2000, saved, false)).toBeNull();
  armRestart(target);
  expect(takeRestart(storage, 302000, saved, true)).toBeNull();
  armRestart(target);
  cancelRestart();
  expect(takeRestart(storage, 2000, saved, true)).toBeNull();
});

it("accepts a newer Desktop download on the confirmed track and pins it for the restart", () => {
  const offered = { ...state, status: "available" as const, downloadedVersion: null };
  const newer = { ...state, downloadedVersion: "1.0.2" };
  expect(acceptsDesktopDownload(offered, target.desktop, "1.0.2", newer)).toBe(true);
  expect(acceptsDesktopDownload(state, target.desktop, "1.0.2", newer)).toBe(false);
  expect(
    acceptsDesktopDownload(offered, target.desktop, "1.0.2", { ...newer, channel: "nightly" }),
  ).toBe(false);
  expect(
    acceptsDesktopDownload(offered, target.desktop, "1.0.0", {
      ...state,
      downloadedVersion: "1.0.0",
    }),
  ).toBe(false);
  expect(acceptsDesktopDownload(offered, target.desktop, "1.0.2", state)).toBe(false);
  expect(matchesRestart({ ...target, desktop: "1.0.2" }, newer, 2000)).toBe(true);
});

it("rejects changes to the running app, track, prepared download or permission", () => {
  expect(matchesRestart(target, state, 2000)).toBe(true);
  expect(matchesRestart(target, state, 302000)).toBe(false);
  for (const change of [
    { currentVersion: "2" },
    { channel: "nightly" },
    { enabled: false },
    { downloadedVersion: "1.0.2" },
    { status: "downloading" },
  ] satisfies Partial<DesktopUpdateState>[])
    expect(matchesRestart(target, { ...state, ...change }, 2000)).toBe(false);
});

it("verifies the managed files before dispatching the pinned Desktop install and surfaces a refusal", async () => {
  vi.resetModules();
  vi.stubEnv("VITE_PLUGINS_RELEASE", target.frontend);
  const { resumeRestart } = await import("./frontendRestart");
  const installUpdate = vi.fn(async () => ({ state, accepted: false, completed: false }));
  const bridge = {
    getUpdateState: async () => state,
    installUpdate,
    onUpdateState: () => () => {},
  };
  vi.useFakeTimers({ now: 2000 });
  const approval = target;
  let managed = false;
  vi.stubGlobal("fetch", async (url: string) =>
    url === "/VERSION.txt"
      ? new Response(target.frontend)
      : managed
        ? Response.json({ installer: "t3code-plugins", version: target.frontend })
        : new Response(null, { status: 404 }),
  );
  await expect(resumeRestart(bridge, approval)).rejects.toThrow("approved frontend");
  expect(installUpdate).not.toHaveBeenCalled();
  managed = true;
  await expect(resumeRestart(bridge, approval)).rejects.toThrow("could not restart");
  expect(installUpdate).toHaveBeenCalledExactlyOnceWith(target.desktop);
});
