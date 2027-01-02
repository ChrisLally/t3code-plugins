import * as Schema from "effect/Schema";
import { create } from "zustand";
import { getLocalStorageItem, useLocalStorage } from "~/hooks/useLocalStorage";
import { readEnvironment, readPrimaryEnvironmentId } from "~/state/environments";
import { usePrimaryManagedPolicy } from "~/state/managedPolicy";
import { pluginDisplayName } from "./catalog";
import {
  checkPluginUpdate,
  clientEditSource,
  githubBatch,
  pluginCatalogOrigin,
  prepareSnapshot,
  type GithubBatch,
  type InstallOrigin,
  type Prepared,
} from "./installation/installSource";
import { followsLatest, readLibraries } from "./installation/savedSources";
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

const includeManagerKey = (installation: string) =>
  "t3code:plugins:" + installation + ":includeManager";
/** Plugin Manager is part of Update everything unless the person turns this off. */
export function useIncludeManager(installation: string) {
  return useLocalStorage(includeManagerKey(installation), true, Schema.Boolean);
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

type Offer = {
  id: string;
  name: string;
  revision: string;
  next: Prepared;
  /** What the catalog followed when this was found. Changing that makes the offer wrong. */
  latest: boolean;
};
type Failure = { id: string; revision: string; message: string };
type Report = {
  checkError?: string | undefined;
  offers: Offer[];
  failures: Failure[];
  managerNotice?: string | undefined;
};
type CheckResult = Prepared | { notice: string } | undefined;
export type ManagerUpdates = {
  check: (signal: AbortSignal, batch: GithubBatch) => Promise<CheckResult>;
  /** Whether Update everything may install it without a separate review. */
  canInclude: (next: Prepared) => boolean;
  apply: (next: Prepared) => Promise<void>;
};
const useChecks = create<Report>(() => ({
  offers: [],
  failures: [],
}));
let active: (ReturnType<typeof scheduleUpdateChecks> & { manager: ManagerUpdates }) | undefined;
let generation = 0;
function readLatest(installation: string, origin: InstallOrigin | undefined) {
  return followsLatest(readLibraries(installation), origin);
}
let superseded: Set<string> | undefined;

export async function checkForUpdates(
  signal: AbortSignal,
  installation: string,
  checkManager: ManagerUpdates["check"],
  batch = githubBatch(),
): Promise<Report> {
  const offers: Offer[] = [];
  const failures: Failure[] = [];
  let managerNotice: string | undefined;
  const check = async (
    id: string,
    name: string,
    revision: string,
    origin: InstallOrigin,
    read: (signal: AbortSignal, latest: boolean) => Promise<CheckResult>,
  ) => {
    signal.throwIfAborted();
    try {
      const latest = readLatest(installation, origin);
      const next = await withTimeout("Update source", (timeout) =>
        read(AbortSignal.any([timeout, signal]), latest),
      );
      if (next && "notice" in next) managerNotice = next.notice;
      else if (next) offers.push({ id, name, revision, next, latest });
    } catch (error) {
      signal.throwIfAborted();
      failures.push({
        id,
        revision,
        message: name + ": " + (error instanceof Error ? error.message : String(error)),
      });
    }
  };
  await check(managerId, "Plugin Manager", "", pluginCatalogOrigin, (request) =>
    checkManager(request, batch),
  );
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
    await check(row.id, pluginDisplayName(row), row.revision, origin, async (request, latest) => {
      const result = await checkPluginUpdate(row, snapshot, request, undefined, batch, latest);
      return result.status === "available" ? result.prepared : undefined;
    });
  }
  return { offers, failures, managerNotice };
}

export function startPluginChecks(
  installation: string,
  automatic: boolean,
  manager: ManagerUpdates,
) {
  const unchanged = new Map<string, string>();
  const schedule = scheduleUpdateChecks(automatic, async (signal) => {
    if (updatesOff()) return true;
    const changed = new Set<string>();
    superseded = changed;
    const started = generation;

    try {
      const report = await checkForUpdates(
        signal,
        installation,
        manager.check,
        githubBatch(unchanged),
      );
      if (signal.aborted || started !== generation) return true;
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
      if (signal.aborted || started !== generation) return true;
      useChecks.setState({ checkError: String(error) });
      return false;
    } finally {
      if (superseded === changed) superseded = undefined;
    }
  });
  const current = { ...schedule, manager };
  active = current;
  return () => {
    schedule.stop();
    if (active !== current) return;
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
/** Changing what a catalog follows makes earlier offers wrong, even from a check still running. */
export async function recheckPluginUpdates() {
  generation++;
  resetPluginChecks();
  await active?.recheck();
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
  const { catalog } = pluginSnapshot();
  if (catalog && result && "item" in result) {
    replaceCheck(managerId, {
      id: managerId,
      name: "Plugin Manager",
      revision: "",
      next: structuredClone(result),
      latest: readLatest(catalog.installation, pluginCatalogOrigin),
    });
  } else {
    replaceCheck(managerId, undefined, result && "notice" in result ? result.notice : undefined);
  }
}

// The catalog can request a check, but only the host chooses the source and stores its result.
export async function checkInstalledUpdate(
  id: string,
  revision: string,
  signal: AbortSignal,
  files?: File[],
) {
  const { rows, catalog } = pluginSnapshot();
  const row = rows.find(
    (item) => item.id === id && item.clientInstalled && item.revision === revision,
  );
  const snapshot = pluginManagement.installedCopy(id);
  if (!row || !catalog || !snapshot || updatesOff())
    throw Error("Plugin update unavailable. Refresh plugins and try again.");
  if (row.development)
    throw Error("Development mode is on. Check its folder from the plugin's Settings instead.");
  const latest = readLatest(catalog.installation, snapshot.origin);
  const result = await checkPluginUpdate(row, snapshot, signal, files, undefined, latest);
  signal.throwIfAborted();
  if (
    !pluginSnapshot().rows.includes(row) ||
    updatesOff() ||
    latest !== readLatest(catalog.installation, snapshot.origin)
  )
    throw Error("Plugin changed. Check for updates again.");
  if (result.status === "up-to-date") {
    clearPluginUpdate(id);
    return;
  }
  replaceCheck(id, {
    id,
    revision,
    name: pluginDisplayName(row),
    next: result.prepared,
    latest,
  });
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
  const { rows, catalog } = usePluginState();
  const [includeManager] = useIncludeManager(catalog?.installation ?? "");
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
    if (offer.id === managerId) return includeManager && !!active?.manager.canInclude(offer.next);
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
  let managerSaved = false;
  for (const offer of offers) {
    try {
      const { catalog } = pluginSnapshot();
      const origin = offer.id === managerId ? pluginCatalogOrigin : offer.next.snapshot.origin;
      // Another window may have changed what the catalog follows.
      if (!catalog || offer.latest !== readLatest(catalog.installation, origin))
        throw Error("The catalog’s Updates setting changed. Check for updates again.");
      if (offer.id === managerId) {
        if (
          updatesOff() ||
          !active ||
          !useChecks.getState().offers.includes(offer) ||
          getLocalStorageItem(includeManagerKey(catalog.installation), Schema.Boolean) === false
        )
          throw Error("Approval or package changed. Check for updates again.");
        await active.manager.apply(offer.next);
        clearPluginUpdate(managerId);
        managerSaved = true;
        saved.push(offer.name);
        continue;
      }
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
  return { saved, failures, managerSaved };
}
