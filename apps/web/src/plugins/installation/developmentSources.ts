import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import { normalizeProjectPathForComparison, resolveWorkspaceFilePath } from "@t3tools/shared/path";
import { managerId, managerSource } from "../manager/managerIdentity";
import { pluginMetadata } from "../package";
import {
  environmentSource,
  listCatalogFolders,
  listPluginHome,
  pluginHome,
  requirePluginFiles,
} from "./environmentSource";
import {
  environmentDirectory,
  marketplaceEntries,
  pluginCatalogUrl,
  type EnvironmentOrigin,
  type Source,
} from "./installSource";
import { readLibraries, type Library } from "./savedSources";

export type DevelopmentMatch = {
  /** Points directly at the plugin folder, without an entry. */
  origin: EnvironmentOrigin;
  from: "project" | "catalog" | "plugins-folder";
  version?: string;
};

const concurrency = 4;
const maxFolders = 100;
const managerFolder = managerSource.slice((pluginCatalogUrl + "/tree/main/").length);

type Request = {
  id: string;
  installation: string;
  target: Pick<EnvironmentOrigin, "environmentId" | "label">;
  projects: readonly Pick<EnvironmentProject, "environmentId" | "workspaceRoot">[];
};
export type DevelopmentFiles = {
  /** Throws when the environment cannot be read at all. */
  requireAccess: () => void;
  open: (origin: EnvironmentOrigin) => Source;
  listCatalog: (origin: EnvironmentOrigin) => Promise<string[]>;
  listHome: () => Promise<{ root: EnvironmentOrigin; folders: string[] } | undefined>;
  libraries: () => Library[];
};

/** Find every folder on one environment that contains the plugin with this ID. */
export function findDevelopmentSources(request: Request, signal: AbortSignal) {
  const { target, installation } = request;
  return searchDevelopmentSources(
    request,
    {
      requireAccess: () => requirePluginFiles(target.environmentId),
      open: (origin) => environmentSource(origin, signal),
      listCatalog: (origin) => listCatalogFolders(origin, signal),
      listHome: () => listPluginHome(target, signal),
      libraries: () => readLibraries(installation),
    },
    signal,
  );
}

export async function searchDevelopmentSources(
  { id, target: { environmentId, label }, projects }: Omit<Request, "installation">,
  files: DevelopmentFiles,
  signal: AbortSignal,
): Promise<{ matches: DevelopmentMatch[]; errors: string[] }> {
  signal.throwIfAborted();
  files.requireAccess();
  const matches = new Map<string, DevelopmentMatch>();
  const errors = new Set<string>();
  // Files that never name this plugin belong to something else, so their format does not matter.
  const mentionsPlugin = new RegExp(`["/]${id}"`);

  const at = (path: string): EnvironmentOrigin => ({
    kind: "environment",
    environmentId,
    label,
    path,
  });

  async function attempt<T>(path: string, run: () => Promise<T>) {
    try {
      return await run();
    } catch (error) {
      signal.throwIfAborted();
      // A lost connection fails the search once instead of once per folder.
      files.requireAccess();
      errors.add(path + ": " + (error instanceof Error ? error.message : String(error)));
      return undefined;
    }
  }

  async function readPlugin(
    path: string,
    from: DevelopmentMatch["from"],
  ): Promise<DevelopmentMatch | undefined> {
    const text = await files.open(at(path)).read("plugin.json");
    if (text === undefined || !mentionsPlugin.test(text)) return;
    const meta = pluginMetadata(text);
    if (meta.id !== id) return;
    return {
      origin: at(path),
      from,
      ...(meta.version ? { version: meta.version } : {}),
    };
  }

  async function readCatalog(path: string, text: string, from: DevelopmentMatch["from"]) {
    // Catalogs leave Plugin Manager out of marketplace.json because it cannot be installed from one.
    if (id === managerId) {
      const folder = resolveWorkspaceFilePath(managerFolder, path);
      const match = await attempt(folder, () => readPlugin(folder, from));
      return match ? [match] : [];
    }
    if (!mentionsPlugin.test(text)) return [];
    const found: DevelopmentMatch[] = [];
    for (const { name, source } of marketplaceEntries(files.open(at(path)), text)) {
      if (source.origin?.kind !== "environment") continue;
      if (name !== id && source.origin.entry?.split("/").at(-1) !== id) continue;
      const folder = environmentDirectory(source.origin);
      const match = await attempt(folder, async () => {
        const plugin = await readPlugin(folder, from);
        if (!plugin && name === id)
          throw Error(`marketplace.json lists "${id}" here, but its plugin.json does not match.`);
        return plugin;
      });
      if (match) found.push(match);
    }
    return found;
  }

  /** Returns nothing when the folder has no marketplace.json and is not the plugin. */
  async function readRoot(path: string, from: DevelopmentMatch["from"]) {
    const plugin = await readPlugin(path, from);
    if (plugin) return [plugin];
    const text = await files.open(at(path)).read("marketplace.json");
    return text === undefined ? undefined : readCatalog(path, text, from);
  }

  async function search(
    paths: string[],
    inspect: (path: string) => Promise<DevelopmentMatch[] | undefined>,
  ) {
    for (let i = 0; i < paths.length; i += concurrency) {
      signal.throwIfAborted();
      const batch = await Promise.all(
        paths.slice(i, i + concurrency).map((path) => attempt(path, () => inspect(path))),
      );
      for (const match of batch.flatMap((found) => found ?? [])) {
        const key = normalizeProjectPathForComparison(match.origin.path);
        if (!matches.has(key)) matches.set(key, match);
      }
    }
  }

  function subfolders(path: string, names: string[]) {
    const folders = names.filter((name) => name !== "node_modules" && !name.startsWith("."));
    if (folders.length > maxFolders)
      throw Error(`Contains more than ${maxFolders} folders. Choose the plugin folder directly.`);
    return folders.map((name) => resolveWorkspaceFilePath(name, path));
  }

  const roots = new Map<string, string>();
  for (const project of projects) {
    const key = normalizeProjectPathForComparison(project.workspaceRoot);
    if (project.environmentId === environmentId && !roots.has(key))
      roots.set(key, project.workspaceRoot);
  }
  await search([...roots.values()], (path) => readRoot(path, "project"));

  const libraries = await attempt("Saved catalogs", async () => files.libraries());
  for (const { origin } of libraries ?? []) {
    if (origin.kind !== "environment" || origin.environmentId !== environmentId) continue;
    const { path } = origin;
    await search([path], async () => {
      const found = await readRoot(path, "catalog");
      if (found) return found;
      await search(subfolders(path, await files.listCatalog(origin)), async (folder) => {
        const plugin = await readPlugin(folder, "catalog");
        return plugin && [plugin];
      });
      return undefined;
    });
  }

  await attempt(pluginHome, async () => {
    const home = await files.listHome();
    if (!home) return;
    const { path } = home.root;
    await search([path, ...subfolders(path, home.folders)], (folder) =>
      readRoot(folder, "plugins-folder"),
    );
  });
  signal.throwIfAborted();
  return { matches: [...matches.values()], errors: [...errors] };
}
