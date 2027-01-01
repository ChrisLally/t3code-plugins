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
} from "./installSource";
import { managerId } from "./managerIdentity";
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
function updatesOff() {
  const primary = readPrimaryEnvironmentId();
  return (
    primary &&
    readEnvironment(primary)?.serverConfig?.managedPolicy?.limits?.updates?.mode === "off"
  );
}

type Offer = { id: string; name: string; revision: string; next: Prepared };
type Report = { offers: Offer[]; failures: string[] };
type ManagerCheck = (signal: AbortSignal, batch: GithubBatch) => Promise<Prepared | undefined>;
const useChecks = create<Report & { checking: boolean }>(() => ({
  offers: [],
  failures: [],
  checking: false,
}));
let active: ReturnType<typeof scheduleUpdateChecks> | undefined;

export async function checkForUpdates(
  signal: AbortSignal,
  checkManager: ManagerCheck,
): Promise<Report> {
  const offers: Offer[] = [];
  const failures: string[] = [];
  const batch = githubBatch();
  const check = async (
    id: string,
    name: string,
    revision: string,
    read: (signal: AbortSignal) => Promise<Prepared | undefined>,
  ) => {
    signal.throwIfAborted();
    try {
      const next = await withTimeout(name + " update", (timeout) =>
        read(AbortSignal.any([timeout, signal])),
      );
      if (next) offers.push({ id, name, revision, next });
    } catch (error) {
      signal.throwIfAborted();
      failures.push(name + ": " + (error instanceof Error ? error.message : String(error)));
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
  return { offers, failures };
}

export function startPluginChecks(automatic: boolean, checkManager: ManagerCheck) {
  const schedule = scheduleUpdateChecks(automatic, async (signal) => {
    if (updatesOff()) return true;
    useChecks.setState({ checking: true });
    try {
      const report = await checkForUpdates(signal, checkManager);
      if (!signal.aborted) useChecks.setState({ ...report, checking: false });
      return !report.failures.length;
    } catch (error) {
      if (!signal.aborted) useChecks.setState({ checking: false, failures: [String(error)] });
      return false;
    }
  });
  active = schedule;
  return () => {
    schedule.stop();
    if (active !== schedule) return;
    active = undefined;
    useChecks.setState(useChecks.getInitialState());
  };
}
export async function checkPluginUpdates() {
  await active?.check();
  return useChecks.getState().failures;
}
export function clearPluginUpdate(id: string) {
  useChecks.setState((state) => ({ offers: state.offers.filter((offer) => offer.id !== id) }));
}
export function usePluginUpdates() {
  const { rows } = usePluginState();
  const { offers, checking, failures } = useChecks();
  const off = usePluginUpdatesOff();
  const available = off
    ? []
    : offers.filter(
        (offer) =>
          offer.id === managerId ||
          rows.some(
            (row) =>
              row.id === offer.id &&
              row.clientInstalled &&
              !row.pending &&
              !row.development &&
              row.revision === offer.revision,
          ),
      );
  const included = available.filter((offer) => {
    const row = rows.find((row) => row.id === offer.id);
    return row && canIncludeUpdate(row, offer.next);
  });
  const hasOptIns =
    !off && rows.some((row) => row.includeInUpdates && !row.development && !row.pending);
  return { available, included, checking, failures, hasOptIns };
}
// Only the descriptors go to the catalog UI. Confirmation applies the exact checked bytes.
export function useAvailableUpdates() {
  const { available, included, failures } = usePluginUpdates();
  return {
    updates: available.map((offer) => ({ id: offer.id, included: included.includes(offer) })),
    failures,
  };
}
export async function applyPluginUpdates(offers: readonly Offer[]) {
  for (const offer of offers) {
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
      throw Error(offer.name + " changed. Check for updates again.");
    await pluginManagement.install(next, offer.revision);
    clearPluginUpdate(offer.id);
  }
}
