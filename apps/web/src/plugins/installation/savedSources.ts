import { normalizeProjectPathForComparison } from "@t3tools/shared/path";
import { environmentSource, listCatalogFolders } from "./environmentSource";
import {
  discoverCatalog,
  environmentDirectory,
  resolveGithub,
  githubBatch,
  githubKey,
  ownerChange,
  type GithubOrigin,
  pluginCatalogOrigin,
  type Source,
  verifyOrigin,
  type EnvironmentOrigin,
  type InstallOrigin,
} from "./installSource";

export type Library = {
  hidden?: boolean;
  /** Offer every change on the catalog’s branch instead of its releases. */
  latest?: boolean;
  name: string;
  origin: EnvironmentOrigin | GithubOrigin;
};
export const defaultLibrary: Library = {
  name: "Community catalog",
  origin: pluginCatalogOrigin,
};

export function address({ origin }: Library) {
  return origin.kind === "github" ? origin.url : origin.label + " · " + origin.path;
}
function environmentKey(origin: EnvironmentOrigin) {
  return JSON.stringify([
    origin.environmentId,
    normalizeProjectPathForComparison(environmentDirectory(origin)),
  ]);
}
export function libraryId({ origin }: Library) {
  return origin.kind === "github" ? githubKey(origin) : environmentKey(origin);
}
function storageKey(installation: string) {
  return "t3code:plugins:" + installation + ":sources";
}
export function readLibraries(installation: string): Library[] {
  const raw = localStorage.getItem(storageKey(installation));
  if (raw === null) return [defaultLibrary];
  const saved = JSON.parse(raw);
  if (
    !Array.isArray(saved?.sources) ||
    typeof saved.defaultRemoved !== "boolean" ||
    (saved.defaultLatest !== undefined && typeof saved.defaultLatest !== "boolean")
  )
    throw Error("Invalid saved plugin catalogs.");
  const list: Library[] = saved.sources;
  for (const item of list) {
    const origin = verifyOrigin(item?.origin);
    if (
      (item?.hidden !== undefined && typeof item.hidden !== "boolean") ||
      (item?.latest !== undefined && typeof item.latest !== "boolean") ||
      !origin ||
      (origin.kind !== "github" && origin.kind !== "environment") ||
      origin.entry !== undefined ||
      typeof item.name !== "string" ||
      !item.name.trim()
    )
      throw Error("Invalid saved plugin catalog.");
  }
  return [
    {
      ...defaultLibrary,
      ...(saved.defaultRemoved ? { hidden: true } : {}),
      ...(saved.defaultLatest ? { latest: true } : {}),
    },
    ...list,
  ];
}
function defaultKey(installation: string) {
  return storageKey(installation) + ":default";
}
export function defaultCatalog(installation: string, libraries: Library[]) {
  const id = localStorage.getItem(defaultKey(installation));
  return id && libraries.some((item) => !item.hidden && libraryId(item) === id) ? id : "";
}
export function setDefaultCatalog(installation: string, id: string) {
  if (!id) {
    localStorage.removeItem(defaultKey(installation));
    return;
  }
  if (!readLibraries(installation).some((item) => !item.hidden && libraryId(item) === id))
    throw Error("Choose a visible catalog.");
  localStorage.setItem(defaultKey(installation), id);
}
export function resetLibraries(installation: string) {
  setDefaultCatalog(installation, "");
  localStorage.removeItem(storageKey(installation));
  return [defaultLibrary];
}
export type LibraryAction = "add" | "remove" | "hide" | "show" | "releases" | "latest";
export function changeLibraries(installation: string, library: Library, action: LibraryAction) {
  const current = readLibraries(installation);
  const index = current.findIndex((item) => libraryId(item) === libraryId(library));
  if (action === "add") {
    if (index >= 0) throw Error("This catalog is already saved.");
    if (current.some((item) => item.name.toLowerCase() === library.name.toLowerCase()))
      throw Error("Choose a different catalog name.");
    current.push(library);
  } else {
    const item = current[index];
    if (!item) throw Error("This catalog is no longer saved. Reopen the installer.");
    if (action === "remove") {
      if (index === 0) throw Error("The community catalog can only be hidden.");
      current.splice(index, 1);
    } else if (action === "releases" || action === "latest") {
      current[index] = { ...item, latest: action === "latest" };
    } else {
      current[index] = { ...item, hidden: action === "hide" };
    }
  }
  writeLibraries(installation, current);
  return current;
}
function writeLibraries(installation: string, current: Library[]) {
  if (localStorage.getItem(defaultKey(installation)) && !defaultCatalog(installation, current))
    setDefaultCatalog(installation, "");
  localStorage.setItem(
    storageKey(installation),
    JSON.stringify({
      sources: current.slice(1),
      defaultRemoved: !!current[0]?.hidden,
      ...(current[0]?.latest ? { defaultLatest: true } : {}),
    }),
  );
}

export type CatalogTransfer = { origin: GithubOrigin; next: GithubOrigin };
export function acceptTransfer(installation: string, transfer: CatalogTransfer) {
  const items = readLibraries(installation);
  const item = items
    .slice(1)
    .find(
      (entry) =>
        entry.origin.kind === "github" &&
        githubKey(entry.origin) === githubKey(transfer.origin) &&
        entry.origin.ownerId === transfer.origin.ownerId,
    );
  if (!item) throw Error("Catalog changed. Reopen the installer.");
  item.origin = transfer.next;
  writeLibraries(installation, items);
  return items;
}
/** Whether the catalog a plugin came from follows its branch. Removed catalogs use releases. */
export function followsLatest(libraries: readonly Library[], origin: InstallOrigin | undefined) {
  if (origin?.kind !== "github") return false;
  const key = githubKey(origin);
  return libraries.some((library) => !!library.latest && libraryId(library) === key);
}

/**
 * Opens a pasted GitHub link. A link to a saved catalog, or to a plugin in one, follows that
 * catalog’s saved Updates setting.
 */
export async function openGithubLink(
  installation: string,
  url: string,
  signal: AbortSignal,
): Promise<Source> {
  const batch = githubBatch();
  const linked = await resolveGithub(url, signal, batch);
  for (const library of readLibraries(installation)) {
    if (
      library.origin.kind !== "github" ||
      library.origin.repositoryId !== linked.origin.repositoryId ||
      library.origin.ownerId !== linked.origin.ownerId
    )
      continue;
    const catalog = await resolveGithub(library.origin, signal, batch);
    if (catalog.branch !== linked.branch) continue;
    if (catalog.folder === linked.folder)
      return { ...(await linked.open()), latest: library.latest };
    if (catalog.folder || !linked.folder) continue;
    const { entries } = await discoverCatalog({
      ...(await catalog.open()),
      latest: library.latest,
    });
    const entry = entries.find(
      ({ source }) => source.origin?.kind === "github" && source.origin.entry === linked.folder,
    );
    if (entry) return entry.source;
  }
  return linked.open();
}

export async function loadLibrary({ origin, latest }: Library, signal: AbortSignal) {
  if (origin.kind === "github") {
    const repository = await resolveGithub(origin, signal);
    const change = ownerChange(origin, repository.origin);
    if (!change) return discoverCatalog({ ...(await repository.open()), latest });
    if (githubKey(origin) === libraryId(defaultLibrary))
      throw Error(change + " Update the frontend to use this catalog.");
    return { entries: [], errors: [change], transfer: { origin, next: repository.origin } };
  }
  return discoverCatalog(environmentSource(origin, signal), () =>
    listCatalogFolders(origin, signal),
  );
}

export function samePluginOrigin(a: InstallOrigin | undefined, b: InstallOrigin | undefined) {
  if (!a || !b) return false;
  switch (a.kind) {
    case "environment":
      return b.kind === "environment" && environmentKey(a) === environmentKey(b);
    case "github":
      return b.kind === "github" && githubKey(a) === githubKey(b) && a.entry === b.entry;
    case "folder":
      return b.kind === "folder" && a.name === b.name;
  }
}
