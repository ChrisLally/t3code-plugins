import { assertOrdinary, managerId } from "./manager/managerIdentity";
import { compatibilityError } from "./releaseVersion";
import { clientStore, type ClientRecord } from "./clientStore";
import {
  clientEditSource,
  loadPresentationImages,
  prepareSnapshot,
  prepareLocalEdit,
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
  development?: string;
  includeInUpdates?: true;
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
  clientSnapshots: Map<string, Snapshot>;
  rejectedRecords: Map<string, ClientRecord>;
  listeners: Set<() => void>;
};

// Old subscribers and in-flight refreshes must see the same plugin instances after HMR.
const runtime: Runtime = import.meta.hot?.data.pluginRuntime ?? {
  state: { rows: [], busy: false },
  plugins: [],
  loaded: new Map(),
  clientSnapshots: new Map(),
  rejectedRecords: new Map(),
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
const key = (installation: string, item: Pick<Installed, "id"> & { clientInstalled?: boolean }) =>
  "frontend.plugins.v1." +
  installation +
  "." +
  item.id +
  (item.clientInstalled ? ".clientInstalled" : "");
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
    const { catalog, records } = await withTimeout("Plugin discovery", async (signal) => {
      const catalog = parseCatalog(await (await read("/plugins/registry.json", signal)).json());
      signal.throwIfAborted();
      const records = await clientStore.list(catalog.installation).catch((e) => {
        const reason = "Cannot read client installations: " + message(e);
        // A failed read must never look like an uninstall and clear approvals.
        if (runtime.state.rows.some((row) => row.clientInstalled)) throw Error(reason);
        errors.push(reason);
        return [];
      });
      return { catalog, records };
    });
    if (runtime.state.catalog && runtime.state.catalog.installation !== catalog.installation)
      throw Error("Installation changed. Reload the frontend.");
    const local = new Map<string, Prepared>();
    const development = new Map<string, string>();
    const included = new Set<string>();
    const rejected = new Map<string, ClientRecord>();
    for (const record of records) {
      try {
        assertOrdinary(record.id);
        const prepared = await prepareSnapshot(record.snapshot);
        if (prepared.item.revision !== record.revision || prepared.item.id !== record.id)
          throw Error("Stored files changed. Reinstall the plugin.");
        if (catalog.entries.some((entry) => entry.id === record.id))
          throw Error("ID reserved by the checkout. Remove the conflicting installation.");
        if (record.development && record.development === developmentScope(prepared))
          development.set(record.id, record.development);
        if (record.includeInUpdates === true) included.add(record.id);
        local.set(record.id, prepared);
      } catch (e) {
        if (record.id !== managerId) rejected.set(record.id, record);
        errors.push(record.id + ": " + message(e));
      }
    }
    const entries = catalog.entries.filter((entry) => entry.id !== managerId);
    if (entries.length !== catalog.entries.length)
      errors.push(
        "The checkout contains a reserved plugin-manager ID. Rename the conflicting plugin.",
      );
    const items = [...entries, ...Array.from(local.values(), (p) => p.item)];
    const rows: Row[] = items.map((item) => {
      const client = local.get(item.id);
      const row = { ...item, clientInstalled: !!client };
      const choice = localStorage.getItem(key(catalog.installation, row));
      const scope = development.get(item.id);
      return {
        ...row,
        enabled: choice === approval(row),
        ...(scope ? { development: scope } : {}),
        ...(client && included.has(item.id) ? { includeInUpdates: true } : {}),
      };
    });
    for (const old of runtime.state.rows)
      if (
        !rows.some(
          (row) =>
            row.id === old.id &&
            row.clientInstalled === old.clientInstalled &&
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
        const client = local.get(row.id);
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
    // Keep invalid copies private for conditional replacement or removal, never activation.
    runtime.rejectedRecords = rejected;
    runtime.clientSnapshots = new Map(
      Array.from(local, ([id, prepared]) => [id, prepared.snapshot]),
    );
    publish({
      catalog,
      rows,
      rejected: [...rejected.keys()],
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
    item.connect,
    !!item.hostModules,
  ]);
}

function savedRecord(row: Row): ClientRecord {
  const snapshot = requireClientCopy(row.id, row.revision);
  return {
    id: row.id,
    revision: row.revision,
    snapshot,
    ...(row.development ? { development: row.development } : {}),
    ...(row.includeInUpdates ? { includeInUpdates: true } : {}),
  };
}

// A bundled update may only carry trust forward for the same source and declared access.
export function updateScope({ item, snapshot }: Prepared) {
  const origin = snapshot.origin;
  if (!origin || origin.kind === "folder" || snapshot.source === clientEditSource) return;
  const source =
    origin.kind === "github"
      ? [origin.kind, origin.repositoryId, origin.ownerId, origin.url, origin.entry]
      : [origin.kind, origin.environmentId, origin.path, origin.entry];
  return JSON.stringify([
    item.id,
    source,
    item.format,
    !!item.hostModules,
    item.uses?.toSorted(),
    item.connect?.toSorted(),
  ]);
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
  const before = savedRecord(row);
  if (enabled && (row.development || !updateScope({ item: row, snapshot: before.snapshot })))
    throw Error("Choose an installed plugin with a saved update source.");
  const { includeInUpdates: _, ...rest } = before;
  await clientStore.save(
    catalog.installation,
    enabled ? { ...rest, includeInUpdates: true } : rest,
    before,
  );
  await refreshPlugins();
}

async function setDevelopment(row: Row, enabled: boolean) {
  assertOrdinary(row.id);
  const { catalog, busy, rows } = runtime.state;
  if (!catalog || busy || !rows.includes(row)) throw Error("Refresh plugins and try again.");
  const before = savedRecord(row);
  const scope = developmentScope({ item: row, snapshot: before.snapshot });
  if (!scope) throw Error("Install from an environment before enabling development mode.");
  const { id, revision, snapshot } = before;
  await clientStore.save(
    catalog.installation,
    { id, revision, snapshot, ...(enabled ? { development: scope } : {}) },
    before,
  );
  await refreshPlugins();
}

async function installOnClient(
  prepared: Prepared,
  expectedRevision?: string,
  developmentRow?: Row,
) {
  const { catalog, rows, busy } = runtime.state;
  if (!catalog || busy) throw Error("Wait for the plugin list to refresh.");
  const { item, snapshot } = prepared;
  assertOrdinary(item.id);
  const issue = pluginCompatibilityError(item);
  if (issue) throw Error(issue);
  if (rows.some((row) => row.id === item.id && !row.clientInstalled))
    throw Error("This plugin ID belongs to the checkout. Manage it from there.");
  const prior = rows.find((entry) => entry.id === item.id && entry.clientInstalled);
  if (expectedRevision !== undefined) requireClientCopy(item.id, expectedRevision);
  const development =
    prior?.development && prior.development === developmentScope(prepared)
      ? prior.development
      : undefined;
  if (
    developmentRow &&
    (!development ||
      !prior?.enabled ||
      prior.pending ||
      prior.error ||
      prior.development !== developmentRow.development ||
      localStorage.getItem(key(catalog.installation, prior)) !== approval(prior))
  )
    throw Error("Development mode or plugin approval changed. Check for updates again.");
  await clientStore.save(
    catalog.installation,
    {
      id: item.id,
      revision: item.revision,
      snapshot,
      ...(development ? { development } : {}),
      ...(prior && canIncludeUpdate(prior, prepared) ? { includeInUpdates: true } : {}),
    },
    prior ? savedRecord(prior) : runtime.rejectedRecords.get(item.id),
  );
  // Updates and edits keep the switch as it is. Read it after the save so an opt-out made
  // during review or in another window wins.
  const staysOff =
    expectedRevision !== undefined &&
    prior !== undefined &&
    localStorage.getItem(key(catalog.installation, prior)) !== approval(prior);
  const row = { ...item, clientInstalled: true };
  if (!staysOff) localStorage.setItem(key(catalog.installation, row), approval(row));
  await refreshPlugins();
  const installed = runtime.state.rows.find(
    (entry) => entry.id === item.id && entry.clientInstalled && entry.revision === item.revision,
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

async function removeFromClient(id: string) {
  assertOrdinary(id);
  const { catalog, busy } = runtime.state;
  if (!catalog || busy) throw Error("Wait for the plugin list to refresh.");
  const current = runtime.state.rows.find((row) => row.id === id && row.clientInstalled);
  const expected = current ? savedRecord(current) : runtime.rejectedRecords.get(id);
  if (!expected) throw Error("Only plugins installed on this client can be removed here.");
  await clientStore.remove(catalog.installation, id, expected);
  localStorage.removeItem(key(catalog.installation, { id, clientInstalled: true }));
  await refreshPlugins();
}

export async function togglePlugin(row: Row) {
  assertOrdinary(row.id);
  if (!runtime.state.catalog || runtime.state.busy || !runtime.state.rows.includes(row)) return;
  const issue = pluginCompatibilityError(row);
  if (!row.enabled && issue) throw Error(issue);
  const storageKey = key(runtime.state.catalog.installation, row);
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
  async inspect(...args: Parameters<typeof inspectSource>) {
    const result = await inspectSource(...args);
    if (!Array.isArray(result)) assertOrdinary(result.item.id);
    return result;
  },
  async proposeEdit(id: string, revision: string, path: string, text: string) {
    assertOrdinary(id);
    return prepareLocalEdit(requireClientCopy(id, revision), path, text);
  },
  setDevelopment,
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
