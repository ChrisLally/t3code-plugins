import { environmentSource } from "../installation/environmentSource";
import { useEffect, useState } from "react";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import { resolveWorkspaceFilePath, workspaceRelativeFilePath } from "@t3tools/shared/path";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { useProjects } from "~/state/entities";
import { useConnectedEnvironmentIds } from "~/state/environments";
import type { SourceLocation } from "./SourceFileHeader";
import type { InspectableFile } from "./inspectablePackage";
import {
  environmentDirectory,
  pluginSourceDirectory,
  type InstallOrigin,
  type Snapshot,
} from "../installation/installSource";

export function usePluginFolderLocation(origin: InstallOrigin | undefined):
  | {
      readonly location: SourceLocation;
      readonly isProject: boolean;
    }
  | undefined {
  const projects = useProjects();
  const connected = useConnectedEnvironmentIds();
  if (origin?.kind !== "environment" || !connected.includes(origin.environmentId)) return undefined;
  const dir = environmentDirectory(origin);
  const project = projects
    .filter(
      (candidate) =>
        candidate.environmentId === origin.environmentId &&
        workspaceRelativeFilePath(dir, candidate.workspaceRoot) !== null,
    )
    .sort((a, b) => b.workspaceRoot.length - a.workspaceRoot.length)[0];
  return {
    location: {
      environmentId: origin.environmentId,
      absolutePath: project?.workspaceRoot ?? dir,
    },
    isProject: Boolean(project),
  };
}

export function usePluginSourceLocation(
  snapshot: Snapshot | undefined,
  file: InspectableFile | undefined,
) {
  const projects = useProjects();
  const connected = useConnectedEnvironmentIds();
  const [result, setResult] = useState<{
    file: InspectableFile;
    snapshot: Snapshot;
    location?: SourceLocation;
    message: string;
  }>();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- verify the selected client file against a connected checkout before offering an external editor
  useEffect(() => {
    if (!snapshot || !file || !("contents" in file)) return;
    const origin = snapshot.origin;
    const candidates =
      origin?.kind === "environment"
        ? connected.includes(origin.environmentId)
          ? [{ environmentId: origin.environmentId, cwd: environmentDirectory(origin), dir: "" }]
          : []
        : projects.flatMap(({ workspaceRoot, environmentId }) => {
            if (!origin || !connected.includes(environmentId)) return [];
            const dir = pluginSourceDirectory(origin, workspaceRoot);
            return dir === undefined ? [] : [{ environmentId, cwd: workspaceRoot, dir }];
          });
    const report = (message: string) => setResult({ file, snapshot, message });
    const candidate = candidates[0];
    if (!candidate || candidates.length !== 1) {
      report(
        candidates.length
          ? "More than one source folder matches this plugin."
          : origin?.kind === "environment"
            ? "Reconnect to the source environment."
            : "No matching file on disk.",
      );
      return;
    }
    const controller = new AbortController();
    const remote =
      origin?.kind === "environment" ? environmentSource(origin, controller.signal) : null;
    let active = true;
    const { environmentId, cwd, dir } = candidate;
    async function matches(path: string, contents: string) {
      if (remote) return (await remote.read(path)) === contents;
      const read = await executeAtomQuery(
        appAtomRegistry,
        projectEnvironment.readFile({ environmentId, input: { cwd, relativePath: dir + path } }),
        { label: "Check plugin source", reportFailure: false, refresh: true },
      );
      if (read._tag === "Failure") throw Error("Could not read the original file.");
      return !read.value.truncated && read.value.contents === contents;
    }
    const verify = async () => {
      const same =
        (await matches("plugin.json", snapshot.manifest)) &&
        (file.path === "plugin.json" || (await matches(file.path, file.contents)));
      if (!active) return;
      if (!same) return report("The file on disk differs from this installed copy.");
      setResult({
        file,
        snapshot,
        location: { environmentId, absolutePath: resolveWorkspaceFilePath(dir + file.path, cwd) },
        message: "",
      });
    };
    void verify().catch((error: unknown) => {
      if (active) report(String(error));
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [projects, connected, snapshot, file]);
  return result && result.file === file && result.snapshot === snapshot ? result : undefined;
}
