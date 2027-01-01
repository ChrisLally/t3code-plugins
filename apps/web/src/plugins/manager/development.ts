import { workspaceRelativeFilePath } from "@t3tools/shared/path";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import {
  environmentDirectory,
  type EnvironmentOrigin,
  type Prepared,
} from "../installation/installSource";
import { developmentScope, pluginManagement, type Row } from "../registry";

export function developmentAction(row: Row, next: Prepared) {
  if (!row.development || developmentScope(next) !== row.development) return "review";
  return row.format === "html" ? "apply" : "reload";
}

export function relevantCompletion(
  origin: EnvironmentOrigin,
  projects: readonly Pick<EnvironmentProject, "environmentId" | "workspaceRoot" | "id">[],
  threads: readonly Pick<
    EnvironmentThreadShell,
    "environmentId" | "id" | "latestRun" | "projectId" | "worktreePath"
  >[],
) {
  const directory = environmentDirectory(origin);
  const roots = new Map(
    projects
      .filter((p) => p.environmentId === origin.environmentId)
      .map((p) => [p.id, p.workspaceRoot]),
  );
  const scoped = [...roots.values()].some(
    (root) => workspaceRelativeFilePath(directory, root) !== null,
  );
  let latest = "";
  for (const thread of threads) {
    const run = thread.latestRun;
    if (
      thread.environmentId !== origin.environmentId ||
      run?.status !== "completed" ||
      !run.completedAt
    )
      continue;
    if (
      scoped &&
      workspaceRelativeFilePath(directory, thread.worktreePath ?? roots.get(thread.projectId)) ===
        null
    )
      continue;
    if (run.completedAt > latest) latest = run.completedAt;
  }
  return latest;
}

// A focus event can finish checks for several plugins together. Each save refreshes
// the shared registry, so wait for that refresh before committing another change.
let saving = Promise.resolve();
function enqueue(save: () => Promise<void>) {
  saving = saving.then(save, save);
  return saving;
}
export function saveDevelopmentUpdate(row: Row, next: Prepared, signal: AbortSignal) {
  return enqueue(() => {
    signal.throwIfAborted();
    return pluginManagement.updateDevelopment(next, row);
  });
}
export function stopDevelopment(row: Row) {
  return enqueue(() => pluginManagement.stopDevelopment(row));
}

export function scheduleChecks(check: () => Promise<void>, signal: AbortSignal) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let queued = false;
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  function trigger() {
    if (signal.aborted) return;
    if (running) {
      queued = true;
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(async () => {
      running = true;
      try {
        await check();
      } finally {
        running = false;
        if (queued) {
          queued = false;
          trigger();
        }
      }
    }, 500);
  }
  return trigger;
}
