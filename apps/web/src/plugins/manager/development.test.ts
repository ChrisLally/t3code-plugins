import { EnvironmentId, ProjectId, ThreadId, RunId } from "@t3tools/contracts/baseSchemas";
import { pluginManagement } from "../registry";
import { expect, it, vi } from "vite-plus/test";
import { relevantCompletion, scheduleChecks, saveDevelopmentUpdate } from "./development";

it("checks the containing project and worktree, or the environment for an unregistered folder", () => {
  const environmentId = EnvironmentId.make("vm");
  const origin = {
    kind: "environment" as const,
    environmentId,
    label: "VM",
    path: "/repo",
    entry: "plugins/demo",
  };
  const project = { id: ProjectId.make("repo"), environmentId, workspaceRoot: "/repo" };
  const completedAt = "2026-12-28T12:00:00Z";
  const thread = {
    id: ThreadId.make("one"),
    projectId: project.id,
    environmentId,
    worktreePath: null,
    latestRun: {
      runId: RunId.make("run"),
      status: "completed" as const,
      completedAt,
      requestedAt: null,
      startedAt: null,
      assistantMessageId: null,
    },
  };
  const other = { ...thread, projectId: ProjectId.make("other") };
  expect(relevantCompletion(origin, [project], [thread])).toBe(completedAt);
  expect(
    relevantCompletion(
      origin,
      [project],
      [
        other,
        { ...thread, worktreePath: "/other" },
        { ...thread, environmentId: EnvironmentId.make("elsewhere") },
        { ...thread, latestRun: null },
      ],
    ),
  ).toBe("");
  expect(relevantCompletion(origin, [], [other])).toBe(completedAt);
});

it("debounces focus and turn events, queues one follow-up and cancels on disconnect", async () => {
  vi.useFakeTimers();
  try {
    const controller = new AbortController();
    const pending = Promise.withResolvers<void>();
    const check = vi.fn(async () => {}).mockReturnValueOnce(pending.promise);
    const trigger = scheduleChecks(check, controller.signal);
    trigger();
    trigger();
    await vi.advanceTimersByTimeAsync(500);
    trigger();
    trigger();
    await vi.advanceTimersByTimeAsync(1000);
    expect(check).toHaveBeenCalledTimes(1);
    pending.resolve();
    await vi.advanceTimersByTimeAsync(500);
    expect(check).toHaveBeenCalledTimes(2);
    trigger();
    controller.abort();
    await vi.advanceTimersByTimeAsync(1000);
    expect(check).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

it("serializes concurrent saves and skips a queued check when its source disconnects", async () => {
  const first = Promise.withResolvers<void>();
  const install = vi
    .spyOn(pluginManagement, "updateDevelopment")
    .mockReturnValueOnce(first.promise)
    .mockResolvedValue(undefined);
  const controller = new AbortController();
  const row = {
    id: "one",
    revision: "old",
    enabled: true,
    minFrontendVersion: "0.0.0-20270101.25",
    files: [],
  };
  const next = {
    item: { ...row, revision: "new" },
    snapshot: { manifest: "", source: "VM", code: "" },
  };
  try {
    const started = saveDevelopmentUpdate(row, next, new AbortController().signal);
    const cancelled = saveDevelopmentUpdate(row, next, controller.signal);
    const last = saveDevelopmentUpdate(row, next, new AbortController().signal);
    await Promise.resolve();
    expect(install).toHaveBeenCalledTimes(1);
    controller.abort(Error("disconnected"));
    first.resolve();
    await started;
    await expect(cancelled).rejects.toThrow("disconnected");
    await last;
    expect(install).toHaveBeenCalledTimes(2);
  } finally {
    install.mockRestore();
  }
});
