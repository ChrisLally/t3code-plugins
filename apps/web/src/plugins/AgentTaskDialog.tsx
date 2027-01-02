import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { handoffTargetProjects } from "@t3tools/client-runtime/handoff-request";
import { resolveEnvironmentMachineKind } from "@t3tools/contracts/server";
import { fileBasename, isSameOrInsideProjectPath } from "@t3tools/shared/path";
import { type FormEvent, type RefObject, useId, useRef, useState } from "react";
import { EnvironmentMachineIcon } from "~/components/EnvironmentMachineIcon";
import { settingsScopeEnvironmentLabels } from "~/components/settings/settingsScopeAxis";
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
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Textarea } from "~/components/ui/textarea";
import { toastManager } from "~/components/ui/toast";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useProjects } from "~/state/entities";
import {
  type EnvironmentPresentation,
  useEnvironmentConnectedWithConfig,
  useEnvironments,
} from "~/state/environments";
import { filesystemEnvironment } from "~/state/filesystem";
import { useEnvironmentQuery } from "~/state/query";
import { useEnvironmentShellHasSnapshot } from "~/state/shell";
import { addTaskProject, findTaskProject, foldersUpward } from "./agentTaskProject";

export type AgentTaskTarget = {
  readonly environmentId: EnvironmentId;
  /** Absolute path of the folder the agent should work on. */
  readonly directory: string;
  /**
   * Suggests a project at exactly this folder. Without it, the closest project containing
   * `directory` is suggested, or a new one at the root of its Git repository.
   */
  readonly projectRoot?: string;
  /** Runs before a draft opens on the target's environment. Throw to stop with a message. */
  readonly verify?: () => Promise<void>;
};

export type AgentTaskDialogProps = {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly title: string;
  readonly description?: string;
  /** Where the files are. Null when no known environment has them, so the user picks one. */
  readonly target: AgentTaskTarget | null;
  /** The start of the message. The user edits it before the draft opens. */
  readonly message: string;
  /** Runs after the draft opens, for example to close a dialog underneath. */
  readonly onOpened?: () => void;
};

const NEW_PROJECT = "action:add-project";

/** Lets the user finish a message, then opens it as an unsent draft in the chosen project. */
export function AgentTaskDialog({ open, onOpenChange, ...task }: AgentTaskDialogProps) {
  const [opening, setOpening] = useState(false);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!opening) onOpenChange(value);
      }}
    >
      <DialogPopup
        initialFocus={(openType) => {
          const message = messageRef.current;
          // Focusing a field on touch would open the keyboard over the dialog.
          if (openType === "touch" || !message) return true;
          message.setSelectionRange(message.value.length, message.value.length);
          return message;
        }}
      >
        <AgentTaskForm
          {...task}
          messageRef={messageRef}
          opening={opening}
          setOpening={setOpening}
          close={() => onOpenChange(false)}
        />
      </DialogPopup>
    </Dialog>
  );
}

/** The project to suggest for the target, or the folder a new one would be added at. */
function useSuggestedProject(target: AgentTaskTarget | null) {
  const environmentId = target?.environmentId ?? null;
  const connected = useEnvironmentConnectedWithConfig(environmentId);
  const loaded = useEnvironmentShellHasSnapshot(environmentId);
  const projects = handoffTargetProjects(useProjects(), environmentId ?? undefined);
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
    !target || !ready || project
      ? undefined
      : (target.projectRoot ??
        (repository.data
          ? (folders[repository.data.entries.findIndex((entry) => entry !== null)] ??
            target.directory)
          : undefined));
  return { project, newRoot, error: repository.error };
}

function EnvironmentName({ environment }: { environment: EnvironmentPresentation }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <EnvironmentMachineIcon
        kind={resolveEnvironmentMachineKind(environment.serverConfig)}
        className="size-4 shrink-0"
      />
      <span className="truncate">{environment.label}</span>
    </span>
  );
}

function AgentTaskForm({
  title,
  description,
  target,
  message: initialMessage,
  onOpened,
  messageRef,
  opening,
  setOpening,
  close,
}: Omit<AgentTaskDialogProps, "open" | "onOpenChange"> & {
  messageRef: RefObject<HTMLTextAreaElement | null>;
  opening: boolean;
  setOpening: (opening: boolean) => void;
  close: () => void;
}) {
  const id = useId();
  const [message, setMessage] = useState(initialMessage);
  const [failure, setFailure] = useState("");
  const [environmentId, setEnvironmentId] = useState(target?.environmentId ?? null);
  const [pickedProject, setPickedProject] = useState<string | null>(null);
  const openDraft = useNewThreadHandler();
  const { environments } = useEnvironments();
  const connectedEnvironments = environments.filter(
    (entry) => entry.connection.phase === "connected" && entry.serverConfig !== null,
  );
  const environment = environments.find((entry) => entry.environmentId === environmentId);
  const connected = connectedEnvironments.some((entry) => entry.environmentId === environmentId);
  const loaded = useEnvironmentShellHasSnapshot(environmentId);
  const projects = handoffTargetProjects(useProjects(), environmentId ?? undefined);
  const suggested = useSuggestedProject(target);

  const onTarget = target !== null && environmentId === target.environmentId;
  const newRoot = onTarget ? suggested.newRoot : undefined;
  const selected =
    pickedProject ??
    (onTarget ? (suggested.project?.id ?? (newRoot === undefined ? null : NEW_PROJECT)) : null);
  const adding = selected === NEW_PROJECT && newRoot !== undefined;
  const project = projects.find((entry) => entry.id === selected);
  const text = message.trim();
  const canOpen = Boolean(connected && loaded && (project || adding) && text);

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
    if (!canOpen || opening || !environmentId) return;
    setOpening(true);
    await attempt(async () => {
      if (onTarget) await target.verify?.();
      const ref = project
        ? { environmentId: project.environmentId, projectId: project.id }
        : newRoot && (await addTaskProject(environmentId, newRoot));
      if (!ref) throw Error("Choose a project first.");
      const opened = await openDraft(ref, {
        prompt: text,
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

  const targetLabel =
    environments.find((entry) => entry.environmentId === target?.environmentId)?.label ??
    "another environment";
  let status: string | undefined;
  if (!environmentId)
    status = "Choose an environment that can edit these files, or copy the message.";
  else if (!connected)
    status = `${environment?.label ?? "This environment"} isn’t connected. Reconnect to open a draft, or copy the message.`;
  else if (!loaded) status = "Loading projects…";
  else if (target && !onTarget)
    status = `The files are on ${targetLabel}. An agent on ${environment?.label} may not be able to reach them.`;
  else if (adding) status = `Adds ${newRoot} as a T3 project.`;
  else if (project && target && !isSameOrInsideProjectPath(project.workspaceRoot, target.directory))
    status = `This project doesn’t contain ${target.directory}.`;
  else if (!project && suggested.error)
    status = `Could not look for the project folder: ${suggested.error}`;
  else if (!project && target) status = "Looking for the project folder…";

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
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor={id + "-environment"}>Environment</Label>
              <Select
                value={environmentId}
                disabled={opening}
                onValueChange={(value) => {
                  const next = connectedEnvironments.find((entry) => entry.environmentId === value);
                  if (!next) return;
                  setEnvironmentId(next.environmentId);
                  setPickedProject(null);
                }}
              >
                <SelectTrigger id={id + "-environment"} size="sm">
                  <SelectValue placeholder="Choose an environment">
                    {environment ? (
                      <EnvironmentName environment={environment} />
                    ) : environmentId ? (
                      "Unavailable environment"
                    ) : undefined}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup alignItemWithTrigger={false}>
                  {connectedEnvironments.map((entry) => {
                    const { secondary } = settingsScopeEnvironmentLabels(
                      entry,
                      connectedEnvironments,
                    );
                    return (
                      <SelectItem
                        key={entry.environmentId}
                        value={entry.environmentId}
                        label={entry.label}
                      >
                        <EnvironmentName environment={entry} />
                        {secondary && (
                          <span className="block max-w-72 truncate text-xs text-muted-foreground">
                            {secondary}
                          </span>
                        )}
                      </SelectItem>
                    );
                  })}
                </SelectPopup>
              </Select>
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor={id + "-project"}>Project</Label>
              <Select
                value={selected}
                disabled={opening || !connected || !loaded}
                // The new project is the suggestion, so clearing the pick follows it once it exists.
                onValueChange={(value) => setPickedProject(value === NEW_PROJECT ? null : value)}
              >
                <SelectTrigger id={id + "-project"} size="sm">
                  <SelectValue placeholder="Choose a project">
                    {project?.title ?? (adding ? `Add ${fileBasename(newRoot)}` : undefined)}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup alignItemWithTrigger={false}>
                  {newRoot !== undefined && (
                    <ProjectOption
                      value={NEW_PROJECT}
                      title={`Add ${fileBasename(newRoot)}`}
                      folder={newRoot}
                    />
                  )}
                  {projects.map((entry) => (
                    <ProjectOption
                      key={entry.id}
                      value={entry.id}
                      title={entry.title}
                      folder={entry.workspaceRoot}
                    />
                  ))}
                </SelectPopup>
              </Select>
            </div>
          </div>
          {status && (
            <p role="status" className="text-xs text-muted-foreground wrap-anywhere">
              {status}
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor={id + "-message"}>Message</Label>
          <Textarea
            ref={messageRef}
            id={id + "-message"}
            rows={6}
            value={message}
            disabled={opening}
            onChange={(event) => setMessage(event.target.value)}
          />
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
          disabled={opening || !text}
          onClick={() =>
            void attempt(async () => {
              await navigator.clipboard.writeText(text);
              toastManager.add({ type: "success", title: "Message copied" });
            })
          }
        >
          Copy message
        </Button>
        <Button type="submit" disabled={!canOpen || opening}>
          {opening ? "Opening…" : adding ? "Add project and open draft" : "Open draft"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ProjectOption({ value, title, folder }: { value: string; title: string; folder: string }) {
  return (
    <SelectItem value={value} label={title}>
      <span className="block truncate">{title}</span>
      <span className="block max-w-72 truncate text-xs text-muted-foreground">{folder}</span>
    </SelectItem>
  );
}
