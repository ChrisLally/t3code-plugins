import { runAtomCommand, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { inferProjectTitleFromPath } from "@t3tools/client-runtime/state/projects";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  isSameOrInsideProjectPath,
  isWindowsAbsolutePath,
  normalizeProjectPathForComparison,
  trimTrailingPathSeparators,
} from "@t3tools/shared/path";
import { newProjectId } from "~/lib/utils";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { waitForProject } from "~/state/entities";
import { projectEnvironment } from "~/state/projects";

type Project = Pick<EnvironmentProject, "id" | "environmentId" | "workspaceRoot">;

/** The closest project containing `directory`, or the one at exactly `root` when it is given. */
export function findTaskProject<P extends Project>(
  projects: readonly P[],
  environmentId: EnvironmentId,
  directory: string,
  root?: string,
): P | undefined {
  return projects
    .filter(
      (p) =>
        p.environmentId === environmentId &&
        (root === undefined
          ? isSameOrInsideProjectPath(p.workspaceRoot, directory)
          : normalizeProjectPathForComparison(p.workspaceRoot) ===
            normalizeProjectPathForComparison(root)),
    )
    .sort((a, b) => b.workspaceRoot.length - a.workspaceRoot.length)[0];
}

/** `directory` and the folders above it, closest first. Leaves out the filesystem root. */
export function foldersUpward(directory: string, limit = 32): string[] {
  const separator = isWindowsAbsolutePath(directory) ? /[\\/]/ : /\//;
  const folders: string[] = [];
  let current = trimTrailingPathSeparators(directory);
  while (folders.length < limit) {
    const parts = current.split(separator);
    const name = parts.at(-1);
    if (parts.length < 2 || !name) break;
    folders.push(current);
    current = current.slice(0, -name.length - 1);
  }
  return folders;
}

export async function addTaskProject(environmentId: EnvironmentId, workspaceRoot: string) {
  const projectId = newProjectId();
  const result = await runAtomCommand(appAtomRegistry, projectEnvironment.create, {
    environmentId,
    input: {
      projectId,
      title: inferProjectTitleFromPath(workspaceRoot),
      workspaceRoot,
      createWorkspaceRootIfMissing: false,
      defaultModelSelection: null,
    },
  });
  if (result._tag === "Failure") throw squashAtomCommandFailure(result);
  await waitForProject({ environmentId, projectId });
  return { environmentId, projectId };
}
