import { compareSemverVersions, parseSemver } from "@t3tools/shared/semver";
import { readEnvironment, readPrimaryEnvironmentId } from "~/state/environments";
import type { DesktopBridge, DesktopUpdateState } from "@t3tools/contracts/ipc";
import {
  getDesktopUpdateActionError,
  installDesktopUpdate,
  resolveDesktopUpdateButtonAction,
} from "../../components/desktopUpdate.logic";
import { installation, runningVersion } from "./frontendUpdates";

const key = "t3code-plugins:restart";
const maxAge = 5 * 60_000;

type SavedRestart = { savedAt: number; localVersion: string | null; frontendVersion?: string };

export type RestartTarget = Pick<DesktopUpdateState, "currentVersion" | "channel"> & {
  desktop: string;
  frontend: string;
  savedAt: number;
};

export function armRestart(target: RestartTarget) {
  window.sessionStorage.setItem(key, JSON.stringify(target));
}

export function cancelRestart() {
  window.sessionStorage.removeItem(key);
}

// Approval belongs to this window's next reload only. T3's saved result is
// shared across launches and must never authorize an install by itself.
export function takeRestart(
  storage: Pick<Storage, "getItem" | "removeItem">,
  now: number,
  saved: SavedRestart | null,
  reload: boolean,
): RestartTarget | null {
  const raw = storage.getItem(key);
  if (!raw) return null;
  storage.removeItem(key);
  const value = JSON.parse(raw);
  if (
    !value ||
    !reload ||
    !saved ||
    value.savedAt !== saved.savedAt ||
    value.desktop !== saved.localVersion ||
    value.frontend !== saved.frontendVersion ||
    !Number.isSafeInteger(value.savedAt) ||
    now < value.savedAt ||
    now - value.savedAt > maxAge ||
    ![value.frontend, value.desktop, value.channel, value.currentVersion].every(
      (v) => typeof v === "string" && v.length > 0,
    )
  )
    return null;
  return value;
}

// A fresh download can advance on this track. A ready installer was approved by exact version.
export function acceptsDesktopDownload(
  offered: DesktopUpdateState,
  minimum: string,
  downloaded: string,
  ready: DesktopUpdateState,
) {
  return (
    ready.enabled &&
    ready.channel === offered.channel &&
    ready.currentVersion === offered.currentVersion &&
    resolveDesktopUpdateButtonAction(ready) === "install" &&
    ready.downloadedVersion === downloaded &&
    (downloaded === minimum ||
      (resolveDesktopUpdateButtonAction(offered) === "download" &&
        offered.availableVersion === minimum &&
        !!parseSemver(downloaded) &&
        !!parseSemver(minimum) &&
        compareSemverVersions(downloaded, minimum) > 0))
  );
}

export function matchesRestart(target: RestartTarget, state: DesktopUpdateState, now: number) {
  return (
    now >= target.savedAt &&
    now - target.savedAt <= maxAge &&
    state.enabled &&
    state.currentVersion === target.currentVersion &&
    state.channel === target.channel &&
    state.downloadedVersion === target.desktop &&
    resolveDesktopUpdateButtonAction(state) === "install"
  );
}

export async function resumeRestart(
  bridge: Pick<DesktopBridge, "getUpdateState" | "onUpdateState" | "installUpdate">,
  target: RestartTarget,
) {
  if (
    runningVersion !== target.frontend ||
    (await installation(target.frontend, AbortSignal.timeout(5000))) !== "managed"
  )
    throw Error("The approved frontend did not load.");
  const state = await bridge.getUpdateState();
  const primary = readPrimaryEnvironmentId();
  if (
    primary &&
    readEnvironment(primary)?.serverConfig?.managedPolicy?.limits?.updates?.mode === "off"
  )
    throw Error("Updates are disabled by your organization.");
  if (!matchesRestart(target, state, Date.now()))
    throw Error("The approved Desktop update is no longer ready.");
  const result = await installDesktopUpdate(bridge, target.desktop);
  if (!result.accepted || !result.completed)
    throw Error(
      getDesktopUpdateActionError(result, target.desktop) || "Desktop could not restart.",
    );
}

let resuming = false;

// Defer T3's normal launch notice only while the approved Desktop restart is in flight.
export function resumeFrontendRestart(
  saved: SavedRestart | null,
  report: (failure?: string) => void,
) {
  if (resuming) return;
  let target;
  try {
    target =
      window.sessionStorage &&
      takeRestart(
        window.sessionStorage,
        Date.now(),
        saved,
        (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)
          ?.type === "reload",
      );
  } catch {
    return report(
      saved?.frontendVersion
        ? "Could not verify restart approval. Finish updating from the sidebar."
        : undefined,
    );
  }
  const bridge = window.desktopBridge;
  if (!target || !bridge) return report();
  // Leave T3's result intact for the native relaunch. Never replay approval.
  resuming = true;
  void resumeRestart(bridge, target).catch((error) => {
    resuming = false;
    report(
      (error instanceof Error ? error.message : "Desktop restart failed.") +
        " Check for updates again.",
    );
  });
}

export function restartFailures(saved: SavedRestart, appVersion: string, failure?: string) {
  const failures = failure ? [failure] : [];
  if (saved.frontendVersion && saved.frontendVersion !== runningVersion)
    failures.push("The approved plugins frontend is not running. Check Settings → About.");
  if (!failure && saved.frontendVersion && saved.localVersion && saved.localVersion !== appVersion)
    failures.push("Desktop has not restarted on the approved release. Check Settings → About.");
  return failures;
}
