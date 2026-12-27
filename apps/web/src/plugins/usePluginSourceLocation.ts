import { useEffect, useState } from "react";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import { isSameOrInsideProjectPath, resolveWorkspaceFilePath } from "@t3tools/shared/path";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { useProjects, useServerConfigs } from "~/state/entities";
import { useConnectedEnvironmentIds } from "~/state/environments";
import type { SourceLocation } from "./SourceFileHeader";
import type { InspectableFile } from "./inspectablePackage";
import { pluginSourceDirectory, type Snapshot } from "./installSource";

export function usePluginSourceLocation(
  snapshot: Snapshot | undefined,
  file: InspectableFile | undefined,
  frontendRoot: string | undefined,
) {
  const projects = useProjects();
  const configs = useServerConfigs();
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
    const candidates = projects.flatMap(({ workspaceRoot, environmentId }) => {
      if (!origin || !connected.includes(environmentId)) return [];
      const dir = pluginSourceDirectory(origin, workspaceRoot, frontendRoot);
      return dir === undefined ? [] : [{ environmentId, cwd: workspaceRoot, dir }];
    });
    // Bundled examples have a known source root. Reading it needs no registered project.
    if (!candidates.length && origin?.kind === "example" && frontendRoot) {
      const dir = pluginSourceDirectory(origin, frontendRoot, frontendRoot);
      if (dir)
        for (const environmentId of connected) {
          const home = configs.get(environmentId)?.homeDirectory;
          if (home && isSameOrInsideProjectPath(home, frontendRoot))
            candidates.push({ environmentId, cwd: frontendRoot, dir });
        }
    }
    const report = (message: string) => setResult({ file, snapshot, message });
    const candidate = candidates[0];
    if (!candidate || candidates.length !== 1) {
      report(
        candidates.length
          ? "More than one source folder matches this plugin."
          : "No matching file on disk.",
      );
      return;
    }
    let active = true;
    const { environmentId, cwd, dir } = candidate;
    async function matches(path: string, contents: string) {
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
    };
  }, [projects, connected, configs, snapshot, file, frontendRoot]);
  return result && result.file === file && result.snapshot === snapshot ? result : undefined;
}
