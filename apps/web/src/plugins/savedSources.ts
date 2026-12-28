import { normalizeProjectPathForComparison } from "@t3tools/shared/path";
import { executeAtomQuery, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { environmentSource } from "./environmentSource";
import {
  discoverCatalog,
  environmentDirectory,
  githubSource,
  pluginCatalogUrl,
  verifyOrigin,
  type EnvironmentOrigin,
  type InstallOrigin,
} from "./installSource";

export type Library = { name: string; origin: EnvironmentOrigin | { kind: "github"; url: string } };
export const defaultLibrary: Library = {
  name: "Community catalog",
  origin: { kind: "github", url: pluginCatalogUrl },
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
  return origin.kind === "github"
    ? origin.url
        .replace(/\/$/, "")
        .replace(/^(https:\/\/github.com\/[^/]+\/[^/]+)/i, (v) => v.toLowerCase())
    : environmentKey(origin);
}
function storageKey(installation: string) {
  return "t3code:plugins:" + installation + ":sources";
}
export function readLibraries(installation: string): Library[] {
  const raw = localStorage.getItem(storageKey(installation));
  if (raw === null) return [defaultLibrary];
  const saved = JSON.parse(raw);
  if (!Array.isArray(saved?.sources) || typeof saved.defaultRemoved !== "boolean")
    throw Error("Invalid saved plugin sources.");
  const list: Library[] = saved.sources;
  for (const item of list) {
    const origin = verifyOrigin(item?.origin);
    if (
      !origin ||
      (origin.kind !== "github" && origin.kind !== "environment") ||
      origin.entry !== undefined ||
      typeof item.name !== "string" ||
      !item.name.trim()
    )
      throw Error("Invalid saved plugin source.");
  }
  return saved.defaultRemoved ? list : [defaultLibrary, ...list];
}
export function resetLibraries(installation: string) {
  localStorage.removeItem(storageKey(installation));
  return [defaultLibrary];
}
export function changeLibraries(installation: string, library: Library, remove: boolean) {
  const current = readLibraries(installation);
  const match = (entry: Library) => libraryId(entry) === libraryId(library);
  if (!remove && current.some(match)) throw Error("This source is already saved.");
  if (!remove && current.some((item) => item.name.toLowerCase() === library.name.toLowerCase()))
    throw Error("Choose a different source name.");
  const next = remove ? current.filter((entry) => !match(entry)) : [...current, library];
  const custom = next.filter((item) => libraryId(item) !== libraryId(defaultLibrary));
  const defaultRemoved = custom.length === next.length;
  localStorage.setItem(
    storageKey(installation),
    JSON.stringify({ sources: custom, defaultRemoved }),
  );
  return defaultRemoved ? custom : [defaultLibrary, ...custom];
}

export async function loadLibrary({ origin }: Library, signal: AbortSignal) {
  if (origin.kind === "github") return discoverCatalog(await githubSource(origin.url, signal));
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
      return b.kind === "github" && a.url === b.url && a.entry === b.entry;
    case "bundled":
      return b.kind === "bundled" && a.id === b.id;
    case "folder":
      return b.kind === "folder" && a.name === b.name;
  }
}
