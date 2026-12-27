import { clientStore } from "./clientStore";
import {
  base64ToBytes,
  loadPresentationImages,
  prepareSnapshot,
  prepareLocalEdit,
  inspectSource,
  type Prepared,
  type Snapshot,
} from "./installSource";
import { activateSnapshot, load, read } from "./loader";
import {
  imageFiles,
  snapshotToPackage,
  type InspectableFile,
  type InspectablePackage,
} from "./inspectablePackage";
import * as React from "react";
import type { FrontendPlugin } from "./types";
import { validatePlugins } from "./validate";
import {
  iconPaths,
  parseIcon,
  parseCatalog,
  presentationImages,
  type Installed,
  type Catalog,
} from "./catalog";

type PackageEntry = Installed & { development?: DevSourcePlugin | undefined };
type Row = PackageEntry & {
  clientInstalled?: boolean;
  enabled: boolean;
  running?: string;
  error?: string;
  pending?: boolean;
};
export function pluginIconUrl(row: Row, theme: "light" | "dark") {
  const paths = iconPaths(row.icon);
  const index = theme === "dark" && paths.length === 2 ? 1 : 0;
  const path = paths[index];
  if (!path) return undefined;
  if (row.development) return row.development.devIcons?.[index];
  if (row.clientInstalled) {
    const snapshot = readClientSnapshot(row.id);
    return (index ? snapshot?.darkIcon : snapshot?.icon)?.dataUrl;
  }
  if (row.files.includes(path)) return `/plugins/${row.id}/${row.revision}/${path}`;
}

function executionRevision(row: Row) {
  return row.development ? "source" : row.revision;
}

export function runningPlugin(row: Row, plugins: readonly FrontendPlugin[]) {
  if (!row.enabled || row.pending || row.error || row.running !== executionRevision(row))
    return undefined;
  return plugins.find((plugin) => plugin.id === row.id);
}

type State = {
  catalog?: Catalog;
  available?: PackageEntry[];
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
  listeners: Set<() => void>;
};

// Old subscribers and in-flight refreshes must see the same provider instances after HMR.
const runtime: Runtime = import.meta.hot?.data.pluginRuntime ?? {
  state: { rows: [], busy: false },
  plugins: [],
  loaded: new Map(),
  clientSnapshots: new Map(),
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
export type DevSourcePlugin = {
  manifest: Omit<Installed, "revision" | "files">;
  activate: (signal: AbortSignal) => Promise<FrontendPlugin>;
  devIcons?: string[];
  devOverview?: () => Promise<InspectablePackage>;
};

async function discoverDevSources(): Promise<DevSourcePlugin[]> {
  const directory = import.meta.env.T3_PLUGIN_DIR;
  if (!import.meta.env.DEV || !directory || import.meta.env.VITE_PLUGIN_SOURCE === "0") return [];
  const manifests = import.meta.glob<{ default: Omit<Installed, "revision" | "files"> }>(
    "@dev-plugins/*/plugin.json",
  );
  const entries = import.meta.glob<{ default: () => FrontendPlugin }>(
    "@dev-plugins/*/src/entry.ts",
  );
  const sourceFiles = import.meta.glob<string>(
    ["@dev-plugins/*/plugin.json", "@dev-plugins/*/src/**/*.{ts,tsx,js,jsx,css,json,md}"],
    { query: "?raw", import: "default" },
  );
  const readmes = import.meta.glob<string>("@dev-plugins/*/README.md", {
    query: "?raw",
    import: "default",
  });
  const images = import.meta.glob<string>(
    ["@dev-plugins/*/**/*.{png,jpg,jpeg,webp}", "!@dev-plugins/*/{dist,node_modules}/**"],
    { query: "?inline", import: "default" },
  );
  const sources: DevSourcePlugin[] = [];
  for (const [entryPath, loadEntry] of Object.entries(entries).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const loadManifest = manifests[entryPath.replace(/\/src\/entry\.ts$/, "/plugin.json")];
    if (!loadManifest) continue;
    const { default: manifest } = await loadManifest();
    const root = entryPath.slice(0, -"src/entry.ts".length);
    const devIcons = await Promise.all(
      iconPaths(parseIcon(manifest.icon)).map(async (path) => {
        const load = images[root + path];
        if (!load) throw Error("Missing plugin icon: " + root + path);
        return load();
      }),
    );
    sources.push({
      manifest,
      devIcons,
      devOverview: async () => {
        const readme = await readmes[root + "README.md"]?.();
        const assets = await loadPresentationImages(manifest, async (path) => {
          const data = await images[root + path]?.();
          if (!data) return undefined;
          return base64ToBytes(data.slice(data.indexOf(",") + 1));
        });
        const files: InspectableFile[] = Object.entries(sourceFiles)
          .filter(([path]) => path.startsWith(root))
          .map(([path, load]) => ({ path: path.slice(root.length), load }));
        if (readme !== undefined) files.push({ path: "README.md", contents: readme });
        files.push(...imageFiles(assets));
        return {
          checkoutDir: directory + "/" + root.split("/").at(-2),
          files,
          ...assets,
          ...(readme !== undefined ? { readme } : {}),
        };
      },
      activate: async (signal) => {
        const entry = await loadEntry();
        signal.throwIfAborted();
        return entry.default();
      },
    });
  }
  return sources;
}

let devSourceDiscovery = discoverDevSources;
export function setDevSourceDiscoveryForTest(loader?: () => Promise<DevSourcePlugin[]>) {
  devSourceDiscovery = loader ?? discoverDevSources;
}

// A stalled fetch, module import or storage request must not hold the router indefinitely.
async function withTimeout<T>(label: string, run: (signal: AbortSignal) => Promise<T>) {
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

export async function refreshPlugins(startup = false) {
  if (runtime.state.busy) return;
  publish({ ...runtime.state, busy: true });
  try {
    const errors: string[] = [];
    const { catalog, records, sources } = await withTimeout("Plugin discovery", async (signal) => {
      const catalog = parseCatalog(await (await read("/plugins/registry.json", signal)).json());
      signal.throwIfAborted();
      const [records, development] = await Promise.all([
        clientStore.list(catalog.installation).catch((e) => {
          const reason = "Cannot read client installations: " + message(e);
          // A failed read must never look like an uninstall and clear approvals.
          if (runtime.state.rows.some((row) => row.clientInstalled)) throw Error(reason);
          errors.push(reason);
          return [];
        }),
        import.meta.env.DEV ? devSourceDiscovery() : [],
      ]);
      return {
        catalog,
        records,
        sources: new Map(development.map((source) => [source.manifest.id, source])),
      };
    });
    const available = catalog.entries
      .filter((entry) => entry.optional)
      .map((entry) => ({
        ...entry,
        development: sources.get(entry.id),
      }));
    catalog.entries = catalog.entries.filter((entry) => !entry.optional);
    if (runtime.state.catalog && runtime.state.catalog.installation !== catalog.installation)
      throw Error("Installation changed. Reload the frontend.");
    const local = new Map<string, Prepared>();
    const rejected: string[] = [];
    for (const record of records) {
      try {
        const prepared = await prepareSnapshot(record.snapshot);
        if (prepared.item.revision !== record.revision || prepared.item.id !== record.id)
          throw Error("Stored files changed. Reinstall the plugin.");
        if (
          catalog.entries.some((entry) => entry.id === record.id) ||
          catalog.removed?.includes(record.id)
        )
          throw Error("ID reserved by the checkout. Remove the conflicting installation.");
        local.set(record.id, prepared);
      } catch (e) {
        rejected.push(record.id);
        errors.push(record.id + ": " + message(e));
      }
    }
    const items = [...catalog.entries, ...Array.from(local.values(), (p) => p.item)];
    const rows: Row[] = items.map((item) => {
      const client = local.get(item.id);
      const origin = client?.snapshot.origin;
      // A same-ID GitHub or folder install must always execute its own reviewed bytes.
      const development =
        origin?.kind === "bundled" && origin.id === item.id && !item.format
          ? available.find((entry) => entry.id === item.id)?.development
          : undefined;
      const row = { ...item, clientInstalled: !!client, development };
      const choice = localStorage.getItem(key(catalog.installation, row));
      return { ...row, enabled: choice === approval(row) };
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
      startup,
      async (row, signal) => {
        if (row.development) return row.development.activate(signal);
        const client = local.get(row.id);
        if (client) return activateSnapshot(row, client.snapshot.code, signal);
        return load(row, signal);
      },
    );
    runtime.plugins = result.next;
    runtime.loaded = result.loaded;
    runtime.clientSnapshots = new Map(
      Array.from(local, ([id, prepared]) => [id, prepared.snapshot]),
    );
    publish({
      catalog,
      available,
      rows,
      rejected,
      busy: false,
      ...(errors.length ? { error: errors.join(" ") } : {}),
    });
  } catch (e) {
    publish({ ...runtime.state, error: message(e), busy: false });
  }
}
async function installOnClient(prepared: Prepared, expectedRevision?: string) {
  const { catalog, rows, busy } = runtime.state;
  if (!catalog || busy) throw Error("Wait for the plugin list to refresh.");
  const { item, snapshot } = prepared;
  if (
    rows.some((row) => row.id === item.id && !row.clientInstalled) ||
    catalog.removed?.includes(item.id)
  )
    throw Error("This plugin ID belongs to the checkout. Manage it from there.");
  if (expectedRevision !== undefined) requireClientCopy(item.id, expectedRevision);
  await clientStore.save(catalog.installation, { id: item.id, revision: item.revision, snapshot });
  const row = { ...item, clientInstalled: true };
  localStorage.setItem(key(catalog.installation, row), approval(row));
  await refreshPlugins();
  const installed = runtime.state.rows.find(
    (entry) => entry.id === item.id && entry.clientInstalled && entry.revision === item.revision,
  );
  if (!installed?.enabled || installed.error)
    throw Error(
      installed?.error ??
        runtime.state.error ??
        "Could not activate the plugin. Refresh and try again.",
    );
}

async function removeFromClient(id: string) {
  const { catalog, busy } = runtime.state;
  if (!catalog || busy) throw Error("Wait for the plugin list to refresh.");
  if (!runtime.clientSnapshots.has(id) && !runtime.state.rejected?.includes(id))
    throw Error("Only plugins installed on this client can be removed here.");
  await clientStore.remove(catalog.installation, id);
  localStorage.removeItem(key(catalog.installation, { id, clientInstalled: true }));
  await refreshPlugins();
}

export async function togglePlugin(row: Row) {
  if (!runtime.state.catalog || runtime.state.busy || !runtime.state.rows.includes(row)) return;
  const storageKey = key(runtime.state.catalog.installation, row);
  if (row.enabled) localStorage.removeItem(storageKey);
  else localStorage.setItem(storageKey, approval(row));
  await refreshPlugins();
}
export function startPlugins() {
  return refreshPlugins(true);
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
  inspect: inspectSource,
  async proposeEdit(id: string, revision: string, path: string, text: string) {
    return prepareLocalEdit(requireClientCopy(id, revision), path, text);
  },
  install: installOnClient,
  remove: removeFromClient,
  toggle: togglePlugin,
  refresh: () => refreshPlugins(),
};

async function readPluginPackage(id: string): Promise<InspectablePackage | null> {
  const row = pluginSnapshot().rows.find((entry) => entry.id === id);
  if (!row) throw Error("Plugin no longer available. Refresh the plugin list.");
  if (row.development) return row.development.devOverview?.() ?? null;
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
      const entry = row.format === "html" ? "page.txt" : "index.js";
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
      path: row.format === "html" && name === "page.txt" ? "index.html" : name,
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
  startup: boolean,
  activate: (row: Row, signal: AbortSignal) => Promise<FrontendPlugin>,
) {
  // HTML has no imported module or provider to retain across approval changes.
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
  const approved: FrontendPlugin[] = [];
  // An addition must never displace a running owner, even if its ID sorts earlier.
  const ordered = [...rows].sort(
    (a, b) =>
      Number(current.some((plugin) => plugin.id === b.id)) -
      Number(current.some((plugin) => plugin.id === a.id)),
  );
  // Load independently but resolve ownership in registration order, never completion order.
  const results = await Promise.allSettled(
    ordered.map(async (row) => {
      const prior = loaded.get(row.id);
      if (prior) return prior.plugin;
      if (row.apiVersion !== 1) throw new Error("Unsupported plugin API version " + row.apiVersion);
      if (!row.enabled) return;
      return withTimeout("Starting " + row.id, (signal) => activate(row, signal));
    }),
  );
  for (const [index, row] of ordered.entries()) {
    const prior = loaded.get(row.id);
    try {
      if (
        prior &&
        (prior.revision !== executionRevision(row) ||
          (!row.enabled && prior.plugin.Provider && current.includes(prior.plugin)))
      ) {
        row.pending = true;
        if (current.includes(prior.plugin)) {
          next.push(prior.plugin);
          approved.push(prior.plugin);
          row.running = prior.revision;
        }
        continue;
      }
      const result = results[index]!;
      if (result.status === "rejected") throw result.reason;
      const plugin = result.value;
      if (!row.enabled) continue;
      if (!plugin) throw Error("Plugin factory did not return a plugin.");
      validatePlugins([...approved, plugin]);
      approved.push(plugin);
      loaded.set(row.id, { revision: executionRevision(row), plugin });
      if (!startup && plugin.Provider && !current.includes(plugin)) {
        row.pending = true;
        continue;
      }
      next.push(plugin);
      row.running = executionRevision(row);
    } catch (e) {
      row.error = message(e);
    }
  }
  for (const existing of current) {
    if (existing.Provider && !rows.some((row) => row.id === existing.id)) {
      // Keep the mounted tree stable until reload without listing a deleted installation.
      next.push(existing);
    }
  }
  validatePlugins(next);
  return { next, loaded, rows };
}
