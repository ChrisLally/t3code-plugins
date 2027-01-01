import * as Schema from "effect/Schema";
import { create } from "zustand";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { readEnvironment, readPrimaryEnvironmentId } from "~/state/environments";
import { usePrimaryManagedPolicy } from "~/state/managedPolicy";
import { pluginDisplayName } from "./catalog";
import {
  checkPluginUpdate,
  clientEditSource,
  githubBatch,
  prepareSnapshot,
  type GithubBatch,
  type Prepared,
} from "./installation/installSource";
import { managerId } from "./manager/managerIdentity";
import {
  canIncludeUpdate,
  pluginManagement,
  pluginSnapshot,
  usePluginState,
  withTimeout,
} from "./registry";
import { scheduleUpdateChecks } from "./updateSchedule";

export function useAutomaticChecks(installation: string) {
  return useLocalStorage(
    "t3code:plugins:" + installation + ":automaticChecks",
    false,
    Schema.Boolean,
  );
}

export function usePluginUpdatesOff() {
  return usePrimaryManagedPolicy()?.limits?.updates?.mode === "off";
}
export function updatesOff() {
  const primary = readPrimaryEnvironmentId();
  return (
    primary &&
    readEnvironment(primary)?.serverConfig?.managedPolicy?.limits?.updates?.mode === "off"
  );
}

type Offer = { id: string; name: string; revision: string; next: Prepared };
type Failure = { id: string; revision: string; message: string };
type Report = {
  checkError?: string | undefined;
  offers: Offer[];
  failures: Failure[];
  managerNotice?: string | undefined;
};
type CheckResult = Prepared | { notice: string } | undefined;
type ManagerCheck = (signal: AbortSignal, batch: GithubBatch) => Promise<CheckResult>;
const useChecks = create<Report>(() => ({
  offers: [],
  failures: [],
}));
let active: ReturnType<typeof scheduleUpdateChecks> | undefined;
let superseded: Set<string> | undefined;

export async function checkForUpdates(
  signal: AbortSignal,
  checkManager: ManagerCheck,
  batch = githubBatch(),
): Promise<Report> {
  const offers: Offer[] = [];
  const failures: Failure[] = [];
  let managerNotice: string | undefined;
  const check = async (
    id: string,
    name: string,
    revision: string,
    read: (signal: AbortSignal) => Promise<CheckResult>,
  ) => {
    signal.throwIfAborted();
    try {
      const next = await withTimeout("Update source", (timeout) =>
        read(AbortSignal.any([timeout, signal])),
      );
      if (next && "notice" in next) managerNotice = next.notice;
      else if (next) offers.push({ id, name, revision, next });
    } catch (error) {
      signal.throwIfAborted();
      failures.push({
        id,
        revision,
        message: name + ": " + (error instanceof Error ? error.message : String(error)),
      });
    }
  };
  await check(managerId, "Plugin Manager", "", (request) => checkManager(request, batch));
  for (const row of pluginSnapshot().rows) {
    if (!row.clientInstalled || row.pending || row.development) continue;
    const snapshot = pluginManagement.installedCopy(row.id);
    const origin = snapshot?.origin;
    if (!snapshot || !origin || origin.kind === "folder" || snapshot.source === clientEditSource)
      continue;
    if (
      origin.kind === "environment" &&
      readEnvironment(origin.environmentId)?.connection.phase !== "connected"
    )
      continue;
    await check(row.id, pluginDisplayName(row), row.revision, async (request) => {
      const result = await checkPluginUpdate(row, snapshot, request, undefined, batch);
      return result.status === "available" ? result.prepared : undefined;
    });
  }
  return { offers, failures, managerNotice };
}

export function startPluginChecks(automatic: boolean, checkManager: ManagerCheck) {
  const unchanged = new Map<string, string>();
  const schedule = scheduleUpdateChecks(automatic, async (signal) => {
    if (updatesOff()) return true;
    const changed = new Set<string>();
    superseded = changed;

    try {
      const report = await checkForUpdates(signal, checkManager, githubBatch(unchanged));
      if (signal.aborted) return true;
      // A newer manual check or removal takes precedence over a slower background pass.
      const failures = report.failures.filter((item) => !changed.has(item.id));
      useChecks.setState((state) => ({
        checkError: undefined,
        offers: [
          ...report.offers.filter((item) => !changed.has(item.id)),
          ...state.offers.filter((item) => changed.has(item.id)),
        ],
        managerNotice: changed.has(managerId) ? state.managerNotice : report.managerNotice,
        failures,
      }));
      return !failures.length;
    } catch (error) {
      if (signal.aborted) return true;
      useChecks.setState({ checkError: String(error) });
      return false;
    } finally {
      if (superseded === changed) superseded = undefined;
    }
  });
  active = schedule;
  return () => {
    schedule.stop();
    if (active !== schedule) return;
    active = undefined;
  };
}
export function resetPluginChecks() {
  useChecks.setState(useChecks.getInitialState(), true);
}
export async function checkPluginUpdates() {
  await active?.check();
  return useChecks.getState();
}
function replaceCheck(id: string, offer?: Offer, managerNotice?: string) {
  superseded?.add(id);
  useChecks.setState((state) => ({
    offers: [...state.offers.filter((item) => item.id !== id), ...(offer ? [offer] : [])],
    failures: state.failures.filter((failure) => failure.id !== id),
    ...(id === managerId ? { managerNotice } : {}),
  }));
}

export function clearPluginUpdate(id: string) {
  replaceCheck(id);
}

export function recordManagerCheck(result: CheckResult) {
  if (result && "item" in result) {
    replaceCheck(managerId, {
      id: managerId,
      name: "Plugin Manager",
      revision: "",
      next: structuredClone(result),
    });
  } else {
    replaceCheck(managerId, undefined, result?.notice);
  }
}

// The catalog can request a check, but only the host chooses the source and stores its result.
export async function checkInstalledUpdate(
  id: string,
  revision: string,
  signal: AbortSignal,
  files?: File[],
) {
  const row = pluginSnapshot().rows.find(
    (item) => item.id === id && item.clientInstalled && item.revision === revision,
  );
  const snapshot = pluginManagement.installedCopy(id);
  if (!row || !snapshot || updatesOff())
    throw Error("Plugin update unavailable. Refresh plugins and try again.");
  if (row.development)
    throw Error("Development mode is on. Check its folder from the plugin's Settings instead.");
  const result = await checkPluginUpdate(row, snapshot, signal, files);
  signal.throwIfAborted();
  if (!pluginSnapshot().rows.includes(row) || updatesOff())
    throw Error("Plugin changed. Check for updates again.");
  if (result.status === "up-to-date") {
    clearPluginUpdate(id);
    return;
  }
  replaceCheck(id, { id, revision, name: pluginDisplayName(row), next: result.prepared });
  return structuredClone(result.prepared);
}

// Never hand the manager mutable references to snapshots used by combined installs.
export function checkedUpdate(id: string, revision: string) {
  const offer = useChecks
    .getState()
    .offers.find((item) => item.id === id && item.revision === revision);
  if (offer && !updatesOff()) return structuredClone(offer.next);
}

export function usePluginUpdates() {
  const { rows } = usePluginState();
  const { offers, failures, managerNotice, checkError } = useChecks();
  const off = usePluginUpdatesOff();
  const current = ({ id, revision }: Offer | Failure) =>
    !off &&
    (id === managerId ||
      rows.some(
        (row) =>
          row.id === id &&
          row.clientInstalled &&
          !row.pending &&
          !row.development &&
          row.revision === revision,
      ));
  const available = offers.filter(current);
  const included = available.filter((offer) => {
    const row = rows.find((row) => row.id === offer.id);
    return row && canIncludeUpdate(row, offer.next);
  });
  return {
    available,
    included,
    failures: [
      ...(checkError && !off ? [checkError] : []),
      ...failures.filter(current).map((f) => f.message),
    ],
    managerNotice: off ? undefined : managerNotice,
  };
}

export function useAvailableUpdates() {
  const { available, included, failures, managerNotice } = usePluginUpdates();
  return {
    updates: available.map((offer) => ({ id: offer.id, included: included.includes(offer) })),
    failures,
    managerNotice,
  };
}

export async function applyPluginUpdates(offers: readonly Offer[]) {
  const saved: string[] = [];
  const failures: string[] = [];
  for (const offer of offers) {
    try {
      const next = await prepareSnapshot(offer.next.snapshot);
      const row = pluginSnapshot().rows.find((entry) => entry.id === offer.id);
      if (
        updatesOff() ||
        !useChecks.getState().offers.includes(offer) ||
        !row ||
        row.pending ||
        row.revision !== offer.revision ||
        next.item.revision !== offer.next.item.revision ||
        !canIncludeUpdate(row, next)
      )
        throw Error("Approval or package changed. Check for updates again.");
      await pluginManagement.install(next, offer.revision);
      clearPluginUpdate(offer.id);
      saved.push(offer.name);
    } catch (error) {
      failures.push(offer.name + ": " + (error instanceof Error ? error.message : String(error)));
    }
  }
  return { saved, failures };
}
