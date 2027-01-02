import type { ProjectReadFileResult } from "@t3tools/contracts/project";
import { executeAtomQuery, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { resolveAssetUrl } from "~/assets/assetUrls";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { assetEnvironment } from "~/state/assets";
import { readEnvironment } from "~/state/environments";
import { filesystemEnvironment } from "~/state/filesystem";
import { projectEnvironment } from "~/state/projects";
import { readPreparedConnection } from "~/state/session";
import {
  base64ToBytes,
  discoverCatalog,
  environmentDirectory,
  verifyOrigin,
  downloadBytes,
  type EnvironmentOrigin,
  type Source,
} from "./installSource";
import { validPath } from "../marketplaceSource";
import { imageLimit, jsLimit, limit } from "../package";

export function requirePluginFiles(environmentId: EnvironmentOrigin["environmentId"]) {
  const environment = readEnvironment(environmentId);
  if (environment?.connection.phase !== "connected")
    throw Error("Reconnect to the plugin’s environment to read its files.");
  if (!environment.serverConfig?.environment.capabilities.base64FileTransfer)
    throw Error("Update T3 Code on this environment to read plugin files.");
}

export function environmentSource(origin: EnvironmentOrigin, lifetime: AbortSignal): Source {
  const { environmentId, path: cwd } = origin;
  async function bytes(path: string, max: number, signal = lifetime) {
    const relativePath = origin.entry ? origin.entry + "/" + path : path;
    signal.throwIfAborted();
    if (!validPath.test(relativePath)) throw Error("Invalid plugin file path.");
    requirePluginFiles(environmentId);
    const options = { label: "Read plugin file", refresh: true, reportFailure: false };
    const result = await executeAtomQuery(
      appAtomRegistry,
      projectEnvironment.readFile({
        environmentId,
        input: { cwd, relativePath, encoding: "base64", allowMissing: true },
      }),
      options,
    );
    signal.throwIfAborted();
    if (result._tag === "Failure") throw squashAtomCommandFailure(result);
    return completePluginFile(result.value, max, async () => {
      // projects.readFile truncates at 1 MiB. Fetch larger entries through T3's file download grant.
      const base = readPreparedConnection(environmentId)?.httpBaseUrl;
      if (!base) throw Error("Reconnect to the plugin’s environment.");
      const grant = await executeAtomQuery(
        appAtomRegistry,
        assetEnvironment.createUrl({
          environmentId,
          input: {
            resource: {
              _tag: "draft-workspace-file",
              cwd,
              path: relativePath,
              disposition: "attachment",
            },
          },
        }),
        options,
      );
      signal.throwIfAborted();
      if (grant._tag === "Failure") throw squashAtomCommandFailure(grant);
      const url = resolveAssetUrl(base, grant.value.relativeUrl);
      if (!url) throw Error("Could not resolve plugin file.");
      return downloadBytes(url, signal, max, "*/*", "Environment");
    });
  }
  return {
    label: origin.label + " · " + cwd + (origin.entry ? "/" + origin.entry : ""),
    origin,
    async read(path, signal) {
      const value = await bytes(
        path,
        path.split("/").at(-1) === "index.js" ? jsLimit : limit,
        signal,
      );
      return value && new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(value);
    },
    readBytes: (path, signal) => bytes(path, imageLimit, signal),
  };
}

export async function completePluginFile(
  file: ProjectReadFileResult,
  max: number,
  download: () => Promise<Uint8Array | undefined>,
) {
  if (file.exists === false) return;
  if (file.readOnly) throw Error("Plugin files must stay inside the selected directory.");
  if (file.byteLength > max)
    throw Error(file.relativePath + " exceeds the plugin file size limit.");
  const prefix = base64ToBytes(file.contents);
  const bytes = file.truncated ? await download() : prefix;
  if (
    !bytes ||
    bytes.length !== file.byteLength ||
    (file.truncated && !prefix.every((byte, i) => byte === bytes[i]))
  )
    throw Error("File changed while reading. Inspect the plugin again.");
  return bytes;
}

export const pluginHome = "~/.t3/plugins/";

/** List the environment's plugins directory. Returns nothing when it does not exist. */
export async function listPluginHome(
  target: Pick<EnvironmentOrigin, "environmentId" | "label">,
  signal: AbortSignal,
) {
  const result = await executeAtomQuery(
    appAtomRegistry,
    filesystemEnvironment.browse({
      environmentId: target.environmentId,
      input: { partialPath: pluginHome },
    }),
    { refresh: true, reportFailure: false, label: "Find environment plugins" },
  );
  signal.throwIfAborted();
  if (result._tag === "Failure") {
    const error = squashAtomCommandFailure(result);
    if (error && typeof error === "object" && "pathMissing" in error && error.pathMissing === true)
      return;
    throw error;
  }
  const root: EnvironmentOrigin = {
    kind: "environment",
    environmentId: target.environmentId,
    label: target.label,
    path: result.value.parentPath,
  };
  verifyOrigin(root);
  return { root, folders: result.value.entries.map((entry) => entry.name) };
}

export async function discoverEnvironmentPlugins(
  target: Pick<EnvironmentOrigin, "environmentId" | "label">,
  signal: AbortSignal,
) {
  const home = await listPluginHome(target, signal);
  if (!home) return { entries: [], errors: [] };
  const { root, folders } = home;
  return discoverCatalog(
    environmentSource(root, signal),
    async () => folders,
    (entry) =>
      environmentSource({ ...root, path: environmentDirectory({ ...root, entry }) }, signal),
  );
}

/** List the folders directly inside a catalog that has no marketplace.json. */
export async function listCatalogFolders(origin: EnvironmentOrigin, signal: AbortSignal) {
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
  if (result.value.truncated) throw Error("Directory listing incomplete. Add a marketplace.json.");
  return result.value.entries.filter((item) => item.kind === "directory").map((item) => item.path);
}
