import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type FormEvent, useId, useState } from "react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Label } from "~/components/ui/label";
import { Textarea } from "~/components/ui/textarea";
import { toastManager } from "~/components/ui/toast";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useProjects } from "~/state/entities";
import { useEnvironmentConnectedWithConfig, useEnvironmentLabel } from "~/state/environments";
import { filesystemEnvironment } from "~/state/filesystem";
import { useEnvironmentQuery } from "~/state/query";
import { useEnvironmentShellHasSnapshot } from "~/state/shell";
import { addTaskProject, findTaskProject, foldersUpward } from "./agentTaskProject";

export type AgentTaskTarget = {
  readonly environmentId: EnvironmentId;
  /** Absolute path of the folder the agent should work on. */
  readonly directory: string;
  /**
   * Requires a project at exactly this folder. Without it, any project containing `directory`
   * works, and a new one is added at the root of its Git repository.
   */
  readonly projectRoot?: string;
  /** Runs before a project is added or a draft opens. Throw to stop with a message. */
  readonly verify?: () => Promise<void>;
};

export type AgentTaskDialogProps = {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly description?: string;
  readonly label?: string;
  readonly placeholder?: string;
  /** Null when no environment can edit the files. The task can still be copied. */
  readonly target: AgentTaskTarget | null;
  /** Receives the trimmed request, which can be empty. */
  readonly buildPrompt: (request: string) => string;
  /** Runs after the draft opens, for example to close a dialog underneath. */
  readonly onOpened?: () => void;
};

/** Takes a request and opens it as an unsent draft in the project that owns the target folder. */
export function AgentTaskDialog({ open, onOpenChange, ...task }: AgentTaskDialogProps) {
  const [opening, setOpening] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!opening) onOpenChange(value);
      }}
    >
      <DialogPopup>
        <AgentTaskForm
          {...task}
          opening={opening}
          setOpening={setOpening}
          close={() => onOpenChange(false)}
        />
      </DialogPopup>
    </Dialog>
  );
}

function useTaskProject(target: AgentTaskTarget | null) {
  const environmentId = target?.environmentId ?? null;
  const connected = useEnvironmentConnectedWithConfig(environmentId);
  const loaded = useEnvironmentShellHasSnapshot(environmentId);
  const label = useEnvironmentLabel(environmentId);
  const projects = useProjects();
  const ready = connected && loaded;
  const project =
    target && ready
      ? findTaskProject(projects, target.environmentId, target.directory, target.projectRoot)
      : undefined;
  const folders =
    target && ready && !project && target.projectRoot === undefined
      ? foldersUpward(target.directory)
      : [];
  const repository = useEnvironmentQuery(
    target && folders.length
      ? filesystemEnvironment.getMetadata({
          environmentId: target.environmentId,
          input: { paths: folders.map((folder) => folder + "/.git") },
        })
      : null,
  );
  const newRoot =
    target?.projectRoot ??
    (repository.data
      ? (folders[repository.data.entries.findIndex((entry) => entry !== null)] ?? target?.directory)
      : undefined);
  return { connected, loaded, label, project, newRoot, error: repository.error };
}

function AgentTaskForm({
  title,
  description,
  label = "Request",
  placeholder,
  target,
  buildPrompt,
  onOpened,
  opening,
  setOpening,
  close,
}: Omit<AgentTaskDialogProps, "open" | "onOpenChange"> & {
  opening: boolean;
  setOpening: (opening: boolean) => void;
  close: () => void;
}) {
  const id = useId();
  const [request, setRequest] = useState("");
  const [failure, setFailure] = useState("");
  const openDraft = useNewThreadHandler();
  const { project, newRoot, ...environment } = useTaskProject(target);
  const environmentLabel = environment.label ?? "The environment";
  const prompt = () => buildPrompt(request.trim());

  const attempt = async (action: () => Promise<void>) => {
    setFailure("");
    try {
      await action();
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : String(cause));
    }
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    // React bubbles submits through portals, so a form around this dialog would submit too.
    event.stopPropagation();
    if (!target || opening) return;
    setOpening(true);
    await attempt(async () => {
      await target.verify?.();
      const ref = project
        ? { environmentId: project.environmentId, projectId: project.id }
        : newRoot && (await addTaskProject(target.environmentId, newRoot));
      if (!ref) throw Error("Add this folder as a T3 project first.");
      const opened = await openDraft(ref, {
        prompt: prompt(),
        envMode: "local",
        branch: null,
        worktreePath: null,
        startFromOrigin: false,
        environmentSelection: "manual",
      });
      if (!opened) throw Error("Could not open the draft.");
      close();
      onOpened?.();
    });
    setOpening(false);
  };

  let status: string | undefined;
  if (!target)
    status = "No connected environment can edit these files. Copy the task to an agent that can.";
  else if (!environment.connected)
    status = `${environmentLabel} isn’t connected. Reconnect to open a draft, or copy the task.`;
  else if (!environment.loaded) status = "Loading projects…";
  else if (!project && environment.error)
    status = `Could not look for the project folder: ${environment.error}`;
  else if (!project && !newRoot) status = "Looking for the project folder…";
  else if (!project) status = `This adds ${newRoot} as a T3 project.`;
  const canOpen = Boolean(
    target && environment.connected && environment.loaded && (project || newRoot),
  );

  return (
    <form className="contents" onSubmit={(event) => void submit(event)}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {description ?? "Opens a draft for you to review before sending."}
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="space-y-2">
          <Label htmlFor={id}>{label}</Label>
          <Textarea
            id={id}
            rows={4}
            value={request}
            placeholder={placeholder}
            disabled={opening}
            onChange={(event) => setRequest(event.target.value)}
          />
        </div>
        <div className="space-y-1 text-xs text-muted-foreground">
          {target && (
            <p className="break-all">
              {environment.label && environment.label + " · "}
              {target.directory}
            </p>
          )}
          {status && (
            <p role="status" className="wrap-anywhere">
              {status}
            </p>
          )}
        </div>
        {failure && (
          <p role="alert" className="text-sm text-destructive wrap-anywhere">
            {failure}
          </p>
        )}
      </DialogPanel>
      <DialogFooter>
        <Button type="button" variant="ghost" disabled={opening} onClick={close}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={opening}
          onClick={() =>
            void attempt(async () => {
              await navigator.clipboard.writeText(prompt());
              toastManager.add({ type: "success", title: "Task copied" });
            })
          }
        >
          Copy task
        </Button>
        <Button type="submit" disabled={!canOpen || opening}>
          {opening ? "Opening…" : project || !canOpen ? "Open draft" : "Add project and open draft"}
        </Button>
      </DialogFooter>
    </form>
  );
}
