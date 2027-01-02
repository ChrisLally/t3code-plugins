import { assertOrdinary, managerId } from "./manager/managerIdentity";
import { compatibilityError } from "./releaseVersion";
import { clientStore, type ClientRecord } from "./clientStore";
import {
  clientEditSource,
  loadPresentationImages,
  prepareSnapshot,
  prepareLocalEdit,
  environmentDirectory,
  fromPluginCatalog,
  inspectSource,
  type Prepared,
  type Snapshot,
} from "./installation/installSource";
import { activateSnapshot, load, read } from "./loader";
import {
  imageFiles,
  snapshotToPackage,
  type InspectableFile,
  type InspectablePackage,
} from "./source-browser/inspectablePackage";
import * as React from "react";
import type { FrontendPlugin } from "./types";
import { validatePlugins } from "./validate";
import {
  jsEntry,
  htmlEntry,
  iconPaths,
  parseCatalog,
  presentationImages,
  type Installed,
  type Catalog,
} from "./catalog";

export const pluginCompatibilityError = (item: Pick<Installed, "minFrontendVersion">) =>
  compatibilityError(item.minFrontendVersion, import.meta.env.VITE_PLUGINS_RELEASE);

export type Row = Installed & {
  /** The approved folder and access, set only while a development copy is in use. */
  development?: string;
  includeInUpdates?: boolean;
  clientInstalled?: boolean;
  enabled: boolean;
  running?: string;
  failures?: readonly string[];
  error?: string;
  pending?: boolean;
};
export function pluginIconUrl(row: Row, theme: "light" | "dark") {
  const paths = iconPaths(row.icon);
  const index = theme === "dark" && paths.length === 2 ? 1 : 0;
  const path = paths[index];
  if (!path) return undefined;
  if (row.clientInstalled) {
    const snapshot = readClientSnapshot(row.id);
    return (index ? snapshot?.darkIcon : snapshot?.icon)?.dataUrl;
  }
  if (row.files.includes(path)) return `/plugins/${row.id}/${row.revision}/${path}`;
}

export function runningPlugin(row: Row, plugins: readonly FrontendPlugin[]) {
  if (!row.enabled || row.pending || row.error || row.running !== row.revision) return undefined;
  return plugins.find((plugin) => plugin.id === row.id);
}

type State = {
  catalog?: Catalog;
  rejected?: string[];
  rows: Row[];
  error?: string;
  busy: boolean;
};
type Modules = Map<string, { revision: string; plugin: FrontendPlugin }>;
type Runtime = {
  state: State;
  plugins: readonly FrontendPlugin[];
  loaded: Modules;
  /** Validated copies in use, including development copies. */
  clientSnapshots: Map<string, Snapshot>;
  /** Validated originals, whether or not a development copy covers them. */
  originalSnapshots: Map<string, Snapshot>;
  /** Stored records, valid or not, for conditional replacement and removal. */
  originalRecords: Map<string, ClientRecord>;
  developmentRecords: Map<string, ClientRecord>;
  listeners: Set<() => void>;
};

// Old subscribers and in-flight refreshes must see the same plugin instances after HMR.
const runtime: Runtime = import.meta.hot?.data.pluginRuntime ?? {
  state: { rows: [], busy: false },
  plugins: [],
  loaded: new Map(),
  clientSnapshots: new Map(),
  originalSnapshots: new Map(),
  originalRecords: new Map(),
  developmentRecords: new Map(),
  listeners: new Set(),
};
if (import.meta.hot) import.meta.hot.data.pluginRuntime = runtime;

export function subscribe(fn: () => void) {
  runtime.listeners.add(fn);
  return () => {
    runtime.listeners.delete(fn);
  };
}
function publish(next: State) {
  runtime.state = next;
  for (const fn of runtime.listeners) fn();
}
export function reportPluginFailure(id: string, part: string) {
  const state = runtime.state;
  const row = state.rows.find((item) => item.id === id);
  if (!row?.running || row.failures?.includes(part)) return;
  publish({
    ...state,
    rows: state.rows.map((item) =>
      item === row ? { ...row, failures: [...(row.failures ?? []), part] } : item,
    ),
  });
}

export const pluginSnapshot = () => runtime.state;
export const getRegisteredPlugins = () => runtime.plugins;
export function usePluginState() {
  return React.useSyncExternalStore(subscribe, pluginSnapshot, pluginSnapshot);
}
export function usePlugins(override?: readonly FrontendPlugin[]) {
  const live = React.useSyncExternalStore(subscribe, getRegisteredPlugins, getRegisteredPlugins);
  return override ?? live;
}
// Development copies have their own store and approval, so the originals stay untouched.
const developmentStorage = (installation: string) => "development:" + installation;
const key = (
  installation: string,
  item: Pick<Row, "id" | "development"> & { clientInstalled?: boolean },
) =>
  "frontend.plugins.v1." +
  installation +
  "." +
  item.id +
  (item.development ? ".development" : item.clientInstalled ? ".clientInstalled" : "");
function approval(item: Installed & { clientInstalled?: boolean }) {
  if (item.clientInstalled) return JSON.stringify([item.source, item.revision]);
  return item.format === "html"
    ? JSON.stringify([
        item.revision,
        item.title,
        item.connect,
        item.version,
        item.description,
        item.source,
      ])
    : item.revision;
}
function message(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}
// A stalled fetch, module import or storage request must not hold the router indefinitely.
export async function withTimeout<T>(label: string, run: (signal: AbortSignal) => Promise<T>) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = Error(label + " timed out. Refresh Plugins to retry.");
      controller.abort(error);
      reject(error);
    }, 10_000);
  });
  try {
    return await Promise.race([run(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function refreshPlugins() {
  if (runtime.state.busy) return;
  publish({ ...runtime.state, busy: true });
  try {
    const errors: string[] = [];
    const { catalog, records, developmentRecords } = await withTimeout(
      "Plugin discovery",
      async (signal) => {
        const catalog = parseCatalog(await (await read("/plugins/registry.json", signal)).json());
        signal.throwIfAborted();
        // Read both or neither, so an unreadable development copy never runs its original.
        const [records, developmentRecords] = await Promise.all([
          clientStore.list(catalog.installation),
          clientStore.list(developmentStorage(catalog.installation)),
        ]).catch((e): [ClientRecord[], ClientRecord[]] => {
          const reason = "Cannot read client installations: " + message(e);
          // A failed read must never look like an uninstall and clear approvals.
          if (runtime.state.rows.some((row) => row.clientInstalled)) throw Error(reason);
          errors.push(reason);
          return [[], []];
        });
        return { catalog, records, developmentRecords };
      },
    );
    if (runtime.state.catalog && runtime.state.catalog.installation !== catalog.installation)
      throw Error("Installation changed. Reload the frontend.");
    const readRecord = async (record: ClientRecord) => {
      assertOrdinary(record.id);
      const prepared = await prepareSnapshot(record.snapshot);
      if (prepared.item.revision !== record.revision || prepared.item.id !== record.id)
        throw Error("Stored files changed. Reinstall the plugin.");
      if (catalog.entries.some((entry) => entry.id === record.id))
        throw Error("ID reserved by the checkout. Remove the conflicting installation.");
      return prepared;
    };
    const withApproval = (row: Omit<Row, "enabled">): Row => ({
      ...row,
      enabled: localStorage.getItem(key(catalog.installation, row)) === approval(row),
    });
    const active = new Map<string, Prepared>();
    const originalSnapshots = new Map<string, Snapshot>();
    const originals = new Map<string, Row>();
    for (const record of records) {
      try {
        const prepared = await readRecord(record);
        active.set(record.id, prepared);
        originalSnapshots.set(record.id, prepared.snapshot);
        originals.set(
          record.id,
          withApproval({
            ...prepared.item,
            clientInstalled: true,
            includeInUpdates:
              record.includeInUpdates ?? fromPluginCatalog(prepared.snapshot.origin),
          }),
        );
      } catch (e) {
        errors.push(record.id + ": " + message(e));
      }
    }
    const clientRows = new Map(originals);
    for (const record of developmentRecords) {
      const original = originals.get(record.id);
      try {
        const prepared = await readRecord(record);
        const development = developmentScope(prepared);
        if (!development) throw Error("The development folder is missing.");
        active.set(record.id, prepared);
        clientRows.set(record.id, {
          ...withApproval({ ...prepared.item, clientInstalled: true, development }),
          ...(original
            ? {}
            : {
                error:
                  "The original installation is missing or unreadable. Turn off development mode, then reinstall the plugin.",
              }),
        });
      } catch (e) {
        active.delete(record.id);
        const error =
          "The development copy cannot be used. Turn off development mode to return to the original. " +
          message(e);
        if (original) {
          const { includeInUpdates: _, ...rest } = original;
          clientRows.set(record.id, {
            ...withApproval({
              ...rest,
              revision: record.revision,
              source: record.snapshot?.source,
              development: "unreadable",
            }),
            error,
          });
        } else errors.push(record.id + ": " + error);
      }
    }
    const rejected = [
      ...new Set([...records, ...developmentRecords].map((record) => record.id)),
    ].filter((id) => id !== managerId && !clientRows.has(id));
    const entries = catalog.entries.filter((entry) => entry.id !== managerId);
    if (entries.length !== catalog.entries.length)
      errors.push(
        "The checkout contains a reserved plugin-manager ID. Rename the conflicting plugin.",
      );
    const rows: Row[] = [
      ...entries.map((entry) => withApproval({ ...entry, clientInstalled: false })),
      ...clientRows.values(),
    ];
    // An original covered by a development copy keeps its approval.
    const known = [...rows, ...originals.values()];
    for (const old of runtime.state.rows)
      if (
        !known.some(
          (row) =>
            row.id === old.id &&
            row.clientInstalled === old.clientInstalled &&
            !row.development === !old.development &&
            row.revision === old.revision,
        )
      )
        if (localStorage.getItem(key(catalog.installation, old)) === approval(old))
          localStorage.removeItem(key(catalog.installation, old));
    const result = await reconcilePlugins(
      rows,
      runtime.plugins,
      runtime.loaded,
      async (row, signal) => {
        const client = active.get(row.id);
        if (client) return activateSnapshot(row, client.snapshot.code, signal);
        return load(row, signal);
      },
    );
    const previous = new Map(runtime.state.rows.map((row) => [row.id, row]));
    for (const row of rows) {
      const prior = previous.get(row.id);
      if (row.running && prior?.running === row.running && prior.failures)
        row.failures = prior.failures;
    }
    runtime.plugins = result.next;
    runtime.loaded = result.loaded;
    runtime.originalRecords = new Map(records.map((record) => [record.id, record]));
    runtime.developmentRecords = new Map(developmentRecords.map((record) => [record.id, record]));
    runtime.originalSnapshots = originalSnapshots;
    runtime.clientSnapshots = new Map(
      Array.from(active, ([id, prepared]) => [id, prepared.snapshot]),
    );
    publish({
      catalog,
      rows,
      rejected,
      busy: false,
      ...(errors.length ? { error: errors.join(" ") } : {}),
    });
  } catch (e) {
    publish({ ...runtime.state, error: message(e), busy: false });
  }
}
export function developmentScope({ item, snapshot }: Prepared) {
  const origin = snapshot.origin;
  if (origin?.kind !== "environment" || snapshot.source === clientEditSource) return;
  return JSON.stringify([
    item.id,
    origin.environmentId,
    origin.path,
    origin.entry,
    item.format,
    item.connect?.toSorted(),
    !!item.hostModules,
    item.uses?.toSorted(),
  ]);
}

export const declaredAccess = (item: Installed) => [
  item.format,
  !!item.hostModules,
  item.uses?.toSorted(),
  item.connect?.toSorted(),
];

// A bundled update may only carry trust forward for the same source and declared access.
export function updateScope({ item, snapshot }: Prepared) {
  const origin = snapshot.origin;
  if (!origin || origin.kind === "folder" || snapshot.source === clientEditSource) return;
  const source =
    origin.kind === "github"
      ? [origin.kind, origin.repositoryId, origin.ownerId, origin.url, origin.entry]
      : [origin.kind, origin.environmentId, origin.path, origin.entry];
  return JSON.stringify([item.id, source, declaredAccess(item)]);
}

export function canIncludeUpdate(row: Row, next: Prepared) {
  const snapshot = runtime.clientSnapshots.get(row.id);
  if (!row.includeInUpdates || row.development || !snapshot || pluginCompatibilityError(next.item))
    return false;
  const scope = updateScope({ item: row, snapshot });
  return !!scope && scope === updateScope(next);
}

export async function setIncludeInUpdates(row: Row, enabled: boolean) {
  assertOrdinary(row.id);
  const { catalog, busy, rows } = runtime.state;
  if (!catalog || busy || !rows.includes(row)) throw Error("Refresh plugins and try again.");
  if (row.development) throw Error("Turn off development mode before changing this setting.");
  const snapshot = requireClientCopy(row.id, row.revision);
  if (enabled && !updateScope({ item: row, snapshot }))
    throw Error("Choose an installed plugin with a saved update source.");
  await refuseUnseenDevelopment(catalog.installation, row.id);
  await clientStore.save(
    catalog.installation,
    {
      id: row.id,
      revision: row.revision,
      snapshot,
      includeInUpdates: enabled,
    },
    runtime.originalRecords.get(row.id),
  );
  await refreshPlugins();
}

function requireIdle() {
  const { catalog, busy, rows } = runtime.state;
  if (!catalog || busy) throw Error("Wait for the plugin list to refresh.");
  return { installation: catalog.installation, rows };
}

function requireCompatible(item: Installed) {
  assertOrdinary(item.id);
  const issue = pluginCompatibilityError(item);
  if (issue) throw Error(issue);
}

/** Save to the development copy when given a scope, otherwise to the original. */
async function saveCopy(
  installation: string,
  { item, snapshot }: Prepared,
  {
    development,
    includeInUpdates,
    keepSwitch,
  }: {
    development?: string | undefined;
    includeInUpdates?: boolean | undefined;
    /** The copy being replaced, when its switch should stay as it is. */
    keepSwitch?: Row | undefined;
  },
) {
  await clientStore.save(
    development ? developmentStorage(installation) : installation,
    {
      id: item.id,
      revision: item.revision,
      snapshot,
      ...(includeInUpdates === undefined ? {} : { includeInUpdates }),
    },
    (development ? runtime.developmentRecords : runtime.originalRecords).get(item.id),
  );
  // Updates and edits keep the switch as it is. Read it after the save so an opt-out made
  // during review or in another window wins.
  const staysOff =
    keepSwitch !== undefined &&
    localStorage.getItem(key(installation, keepSwitch)) !== approval(keepSwitch);
  const row = { ...item, clientInstalled: true, ...(development ? { development } : {}) };
  if (!staysOff) localStorage.setItem(key(installation, row), approval(row));
  await refreshPlugins();
  const installed = runtime.state.rows.find(
    (entry) =>
      entry.id === item.id &&
      entry.clientInstalled &&
      entry.development === development &&
      entry.revision === item.revision,
  );
  if (!installed)
    throw Error(runtime.state.error ?? "Could not load the saved plugin. Refresh and try again.");
  if (!staysOff && (!installed.enabled || installed.error))
    throw Error(
      installed.error ??
        runtime.state.error ??
        "Could not activate the plugin. Refresh and try again.",
    );
}

async function installOnClient(prepared: Prepared, expectedRevision?: string) {
  const { installation, rows } = requireIdle();
  const { item } = prepared;
  requireCompatible(item);
  if (rows.some((row) => row.id === item.id && !row.clientInstalled))
    throw Error("This plugin ID belongs to the checkout. Manage it from there.");
  const prior = rows.find((entry) => entry.id === item.id && entry.clientInstalled);
  if (expectedRevision !== undefined) requireClientCopy(item.id, expectedRevision);
  const keepSwitch = expectedRevision === undefined ? undefined : prior;
  if (!runtime.developmentRecords.has(item.id)) {
    await refuseUnseenDevelopment(installation, item.id);
    const chosen = runtime.originalRecords.get(item.id)?.includeInUpdates;
    return saveCopy(installation, prepared, {
      // Opting in covers one source and its declared access. Opting out always stays.
      includeInUpdates:
        chosen && !(prior && canIncludeUpdate(prior, prepared)) ? undefined : chosen,
      keepSwitch,
    });
  }
  // A reviewed change may alter declared access, but only the trusted folder can supply it.
  const development = developmentScope(prepared);
  const folder = developmentFolder(readClientSnapshot(item.id));
  if (
    !prior?.development ||
    !development ||
    !folder ||
    developmentFolder(prepared.snapshot) !== folder
  )
    throw Error(
      "Development mode is on for this plugin. Turn it off before installing or editing another copy.",
    );
  await saveCopy(installation, prepared, { development, keepSwitch });
}

function developmentFolder(snapshot: Snapshot | undefined) {
  const origin = snapshot?.origin;
  if (origin?.kind !== "environment") return;
  return JSON.stringify([origin.environmentId, environmentDirectory(origin)]);
}

/** Lay a reviewed folder over an installed plugin. Trusting it approves its development scope. */
async function startDevelopment(prepared: Prepared, row: Row) {
  const { installation, rows } = requireIdle();
  requireCompatible(prepared.item);
  if (!rows.includes(row)) throw Error("Plugin changed. Review the folder again.");
  if (!row.clientInstalled)
    throw Error("Development mode needs a plugin installed on this device.");
  if (row.development) throw Error("Turn off development mode before choosing another folder.");
  if (prepared.item.id !== row.id)
    throw Error(`This folder contains "${prepared.item.id}". Choose a folder for "${row.id}".`);
  const development = developmentScope(prepared);
  if (!development) throw Error("Choose a folder in an environment.");
  await saveCopy(installation, prepared, { development });
}

/** Save an automatic HTML update or an approved JavaScript update from the trusted folder. */
async function updateDevelopment(prepared: Prepared, row: Row) {
  requireIdle();
  try {
    await commitDevelopmentUpdate(prepared, row);
  } catch (error) {
    // Another window may have saved first. Show its copy so the next check can succeed.
    await refreshPlugins();
    throw error;
  }
}

async function commitDevelopmentUpdate(prepared: Prepared, row: Row) {
  const { installation, rows } = requireIdle();
  requireCompatible(prepared.item);
  const current = rows.find((entry) => entry.id === row.id);
  const development = developmentScope(prepared);
  if (
    !development ||
    !current?.enabled ||
    current.pending ||
    current.development !== development ||
    current.development !== row.development ||
    current.revision !== row.revision ||
    localStorage.getItem(key(installation, current)) !== approval(current)
  )
    throw Error("Development mode or plugin approval changed. Check for updates again.");
  await saveCopy(installation, prepared, { development, keepSwitch: current });
}

/** Another window may have started development since the last refresh. */
async function readDevelopment(installation: string, id: string) {
  const records = await clientStore.list(developmentStorage(installation));
  return records.find((record) => record.id === id);
}

/** Changing the original under a copy this window has not seen would surprise the user later. */
async function refuseUnseenDevelopment(installation: string, id: string) {
  if (!(await readDevelopment(installation, id))) return;
  await refreshPlugins();
  throw Error("Development mode was turned on in another window. Turn it off first.");
}

async function removeDevelopment(installation: string, id: string, record: ClientRecord) {
  await clientStore.remove(developmentStorage(installation), id, record);
  localStorage.removeItem(key(installation, { id, development: "removed" }));
}

/** Return to the original, which keeps its own approval. Works for unreadable copies. */
async function stopDevelopment({ id }: Pick<Row, "id">) {
  assertOrdinary(id);
  const { installation } = requireIdle();
  const record = runtime.developmentRecords.get(id);
  if (!record) throw Error("Development mode is already off.");
  try {
    await removeDevelopment(installation, id, record);
  } finally {
    // After a conflict with another window, show its copy so the next attempt can succeed.
    await refreshPlugins();
  }
}

async function removeFromClient(id: string) {
  assertOrdinary(id);
  const { installation } = requireIdle();
  const original = runtime.originalRecords.get(id);
  const development = runtime.developmentRecords.get(id);
  if (!development) await refuseUnseenDevelopment(installation, id);
  if (!original && !development)
    throw Error("Only plugins installed on this client can be removed here.");
  try {
    if (development) await removeDevelopment(installation, id, development);
    if (original) {
      await clientStore.remove(installation, id, original);
      localStorage.removeItem(key(installation, { id, clientInstalled: true }));
    }
  } finally {
    await refreshPlugins();
  }
}

export async function togglePlugin(row: Row) {
  assertOrdinary(row.id);
  if (!runtime.state.catalog || runtime.state.busy || !runtime.state.rows.includes(row)) return;
  const issue = pluginCompatibilityError(row);
  if (!row.enabled && issue) throw Error(issue);
  const { installation } = runtime.state.catalog;
  if (row.clientInstalled && !row.development) await refuseUnseenDevelopment(installation, row.id);
  const storageKey = key(installation, row);
  if (row.enabled) localStorage.removeItem(storageKey);
  else localStorage.setItem(storageKey, approval(row));
  await refreshPlugins();
}

function readClientSnapshot(id: string): Snapshot | undefined {
  return runtime.clientSnapshots.get(id);
}

function requireClientCopy(id: string, revision: string) {
  const row = runtime.state.rows.find((entry) => entry.id === id && entry.clientInstalled);
  const snapshot = readClientSnapshot(id);
  if (!row || !snapshot) throw Error("Select a plugin installed on this client.");
  if (row.revision !== revision)
    throw Error("The installed plugin changed. Reopen it and review the latest version.");
  return snapshot;
}

// Internal to the frontend. Only the local review UI should commit an install or removal.
export const pluginManagement = {
  read: readPluginPackage,
  installedCopy: readClientSnapshot,
  originalCopy: (id: string): Snapshot | undefined => runtime.originalSnapshots.get(id),
  async inspect(...args: Parameters<typeof inspectSource>) {
    const result = await inspectSource(...args);
    if (!Array.isArray(result)) assertOrdinary(result.item.id);
    return result;
  },
  async proposeEdit(id: string, revision: string, path: string, text: string) {
    assertOrdinary(id);
    if (runtime.developmentRecords.has(id))
      throw Error(
        "Edit the files in the development folder, or turn off development mode to edit the installed copy.",
      );
    return prepareLocalEdit(requireClientCopy(id, revision), path, text);
  },
  startDevelopment,
  updateDevelopment,
  stopDevelopment,
  install: installOnClient,
  remove: removeFromClient,
  toggle: togglePlugin,
  refresh: () => refreshPlugins(),
};

async function readPluginPackage(id: string): Promise<InspectablePackage | null> {
  const row = pluginSnapshot().rows.find((entry) => entry.id === id);
  if (!row) throw Error("Plugin no longer available. Refresh the plugin list.");
  if (row.clientInstalled) {
    const snapshot = runtime.clientSnapshots.get(row.id);
    if (!snapshot) return null;
    return snapshotToPackage(snapshot, row.format);
  }
  if (!row.files.length) return null;
  const root = "/plugins/" + row.id + "/" + row.revision + "/";
  const imagePaths = new Set(presentationImages(row));
  const assets = await loadPresentationImages(row, async (path) => {
    if (!row.files.includes(path)) return undefined;
    return new Uint8Array(await (await read(root + path)).arrayBuffer());
  });
  const ordered = row.files
    .filter((file) => !imagePaths.has(file))
    .sort((a, b) => {
      const entry = row.format === "html" ? "page.txt" : jsEntry;
      if (a === entry) return -1;
      if (b === entry) return 1;
      if (a === "plugin.json") return -1;
      if (b === "plugin.json") return 1;
      return a.localeCompare(b);
    });
  const loadText = async (name: string) => {
    const bytes = await (await read(root + name)).arrayBuffer();
    if (bytes.byteLength > 1024 * 1024) throw Error("This file exceeds the 1 MiB preview limit.");
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw Error("This file cannot be displayed as text.");
    }
  };
  const readme = ordered.includes("README.md") ? await loadText("README.md") : undefined;
  const files: InspectableFile[] = ordered.map((name) => {
    if (name === "README.md" && readme !== undefined) return { path: name, contents: readme };
    return {
      path: row.format === "html" && name === "page.txt" ? htmlEntry : name,
      load: () => loadText(name),
    };
  });
  files.push(...imageFiles(assets));
  return {
    files,
    ...assets,
    ...(readme !== undefined ? { readme } : {}),
  };
}

export async function reconcilePlugins(
  rows: Row[],
  current: readonly FrontendPlugin[],
  cache: Modules,
  activate: (row: Row, signal: AbortSignal) => Promise<FrontendPlugin>,
) {
  // HTML has no imported module to retain across approval changes.
  const loaded = new Map(cache);
  for (const [id, prior] of loaded) {
    if (
      prior.plugin.htmlSurface &&
      !rows.some(
        (row) =>
          row.id === id && row.enabled && row.format === "html" && row.revision === prior.revision,
      )
    )
      loaded.delete(id);
  }
  const next: FrontendPlugin[] = [];
  // An addition must never displace a running owner, even if its ID sorts earlier.
  const ordered = [...rows].sort(
    (a, b) =>
      Number(current.some((plugin) => plugin.id === b.id)) -
      Number(current.some((plugin) => plugin.id === a.id)),
  );
  // Load independently but resolve ownership in registration order, never completion order.
  const results = await Promise.allSettled(
    ordered.map(async (row) => {
      if (row.error) throw Error(row.error);
      const issue = pluginCompatibilityError(row);
      if (issue) throw Error(issue);
      const prior = loaded.get(row.id);
      if (prior) return prior.plugin;
      if (!row.enabled) return;
      return withTimeout("Starting " + row.id, (signal) => activate(row, signal));
    }),
  );
  for (const [index, row] of ordered.entries()) {
    const prior = loaded.get(row.id);
    try {
      const result = results[index]!;
      if (result.status === "rejected") throw result.reason;
      if (!row.enabled) continue;
      if (prior && prior.revision !== row.revision) {
        row.pending = true;
        if (current.includes(prior.plugin)) {
          next.push(prior.plugin);
          row.running = prior.revision;
        }
        continue;
      }
      const plugin = result.value;
      if (!plugin) throw Error("Plugin factory did not return a plugin.");
      validatePlugins([...next, plugin]);
      loaded.set(row.id, { revision: row.revision, plugin });
      next.push(plugin);
      row.running = row.revision;
    } catch (e) {
      row.error = message(e);
    }
  }
  validatePlugins(next);
  return { next, loaded, rows };
}
