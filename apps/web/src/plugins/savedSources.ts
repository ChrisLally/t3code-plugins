import { normalizeProjectPathForComparison } from "@t3tools/shared/path";
import { executeAtomQuery, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { environmentSource } from "./environmentSource";
import {
  discoverCatalog,
  environmentDirectory,
  resolveGithub,
  githubKey,
  ownerChange,
  type GithubOrigin,
  pluginCatalogUrl,
  verifyOrigin,
  type EnvironmentOrigin,
  type InstallOrigin,
} from "./installSource";

export type Library = {
  hidden?: boolean;
  name: string;
  origin: EnvironmentOrigin | GithubOrigin;
};
export const defaultLibrary: Library = {
  name: "Community catalog",
  origin: {
    kind: "github",
    url: pluginCatalogUrl,
    repositoryId: 1513113232,
    ownerId: 24978693,
    ownerLogin: "ChrisLally",
  },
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
  if (!Array.isArray(saved?.sources) || typeof saved.defaultRemoved !== "boolean")
    throw Error("Invalid saved plugin catalogs.");
  const list: Library[] = saved.sources;
  for (const item of list) {
    const origin = verifyOrigin(item?.origin);
    if (
      (item?.hidden !== undefined && typeof item.hidden !== "boolean") ||
      !origin ||
      (origin.kind !== "github" && origin.kind !== "environment") ||
      origin.entry !== undefined ||
      typeof item.name !== "string" ||
      !item.name.trim()
    )
      throw Error("Invalid saved plugin catalog.");
  }
  return [saved.defaultRemoved ? { ...defaultLibrary, hidden: true } : defaultLibrary, ...list];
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
export type LibraryAction = "add" | "remove" | "hide" | "show";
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
export async function loadLibrary({ origin }: Library, signal: AbortSignal) {
  if (origin.kind === "github") {
    const repository = await resolveGithub(origin, signal);
    const change = ownerChange(origin, repository.origin);
    if (!change) return discoverCatalog(await repository.open());
    if (githubKey(origin) === libraryId(defaultLibrary))
      throw Error(change + " Update the frontend to use this catalog.");
    return { entries: [], errors: [change], transfer: { origin, next: repository.origin } };
  }
  return discoverCatalog(environmentSource(origin, signal), async () => {
    const result = await executeAtomQuery(
      appAtomRegistry,
      projectEnvironment.listEntries({
        environmentId: origin.environmentId,
        input: { cwd: origin.path, directoryPath: "" },
      }),
      { refresh: true, reportFailure: false, label: "List plugin folders" },
    );
    signal.throwIfAborted();
    if (result._tag === "Failure") throw squashAtomCommandFailure(result);
    if (result.value.truncated)
      throw Error("Directory listing incomplete. Add a marketplace.json.");
    return result.value.entries
      .filter((item) => item.kind === "directory")
      .map((item) => item.path);
  });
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
