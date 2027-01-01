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
  validPath,
  type EnvironmentOrigin,
  type Source,
} from "./installSource";
import { imageLimit, jsLimit, limit } from "../package";

export function environmentSource(origin: EnvironmentOrigin, lifetime: AbortSignal): Source {
  const { environmentId, path: cwd } = origin;
  async function bytes(path: string, max: number, signal = lifetime) {
    const relativePath = origin.entry ? origin.entry + "/" + path : path;
    signal.throwIfAborted();
    if (!validPath.test(relativePath)) throw Error("Invalid plugin file path.");
    const environment = readEnvironment(environmentId);
    if (environment?.connection.phase !== "connected")
      throw Error("Reconnect to the plugin’s environment to read its files.");
    if (!environment.serverConfig?.environment.capabilities.base64FileTransfer)
      throw Error("Update T3 Code on this environment to read plugin files.");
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

export async function discoverEnvironmentPlugins(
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
      return { entries: [], errors: [] };
    throw error;
  }
  const root: EnvironmentOrigin = {
    kind: "environment",
    environmentId: target.environmentId,
    label: target.label,
    path: result.value.parentPath,
  };
  verifyOrigin(root);
  return discoverCatalog(
    environmentSource(root, signal),
    async () => result.value.entries.map((entry) => entry.name),
    (entry) =>
      environmentSource({ ...root, path: environmentDirectory({ ...root, entry }) }, signal),
  );
}
