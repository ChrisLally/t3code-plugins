import { readEnvironment, readPrimaryEnvironmentId } from "~/state/environments";
import type { DesktopBridge, DesktopUpdateState } from "@t3tools/contracts/ipc";
import {
  getDesktopUpdateActionError,
  installDesktopUpdate,
  resolveDesktopUpdateButtonAction,
} from "../components/desktopUpdate.logic";
import { installation, runningVersion } from "./frontendUpdates";

const key = "t3code-plugins:restart";
const maxAge = 5 * 60_000;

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
  saved: { savedAt: number; localVersion: string | null; frontendVersion?: string } | null,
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
