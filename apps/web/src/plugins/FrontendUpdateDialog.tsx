import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogPopup,
  DialogPanel,
} from "~/components/ui/dialog";
import { lazy, Suspense, useState } from "react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { AuthTerminalOperateScope } from "@t3tools/contracts/auth";
import { useEnvironmentScope } from "~/state/session";
import { useEnvironment } from "~/state/environments";
import { Button } from "~/components/ui/button";
import { toastManager } from "~/components/ui/toast";
import { ensureLocalApi } from "~/localApi";
import { releases, updateCommand } from "./frontendUpdates";
import { updateThread, type Session } from "./frontendInstall";

const Terminal = lazy(async () => ({
  default: (await import("~/components/ThreadTerminalDrawer")).TerminalViewport,
}));

function FailedTerminal({ session, close }: { session: Session; close: () => void }) {
  const { environmentId, terminalId, cwd, env } = session;
  const environment = useEnvironment(environmentId);
  const permitted = useEnvironmentScope(environmentId, AuthTerminalOperateScope);
  if (!permitted || environment?.connection.phase !== "connected" || !environment.serverConfig)
    return <CopyCommand />;
  return (
    <div data-thread-terminal-drawer className="h-64 overflow-hidden rounded-lg border">
      <Suspense fallback="Opening terminal…">
        <Terminal
          threadRef={scopeThreadRef(environmentId, updateThread)}
          threadId={updateThread}
          terminalId={terminalId}
          terminalLabel="Frontend update"
          cwd={cwd}
          runtimeEnv={env}
          advancedTypography={false}
          visible
          onSessionExited={close}
          keybindings={environment.serverConfig.keybindings}
        />
      </Suspense>
    </div>
  );
}

function CopyCommand() {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Run this command on the computer running T3 Code Desktop.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="select-all rounded bg-muted px-2 py-1 text-xs">{updateCommand}</code>
        <Button
          size="sm"
          variant="outline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(updateCommand);
              setCopied(true);
            } catch {
              setCopied(false);
              toastManager.add({
                type: "error",
                title: "Select and copy the command manually.",
              });
            }
          }}
        >
          {copied ? "Copied" : "Copy command"}
        </Button>
      </div>
    </div>
  );
}

export default function FrontendUpdateDialog({
  version,
  managed,
  reason,
  session,
  close,
}: {
  version: string;
  managed: boolean;
  reason?: string;
  session?: Session;
  close: () => void;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Update plugins frontend to {version}</DialogTitle>
          <DialogDescription>
            {reason ??
              (managed
                ? "A verified local terminal is unavailable."
                : "Extract the ZIP and select the folder in View → Use Custom Frontend…")}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {session && <FailedTerminal session={session} close={close} />}
          {managed && !session && <CopyCommand />}
          <div className="flex flex-wrap items-center gap-2">
            {!managed && (
              <Button
                size="sm"
                onClick={() =>
                  void ensureLocalApi().shell.openExternal(
                    releases + "/download/v" + version + "/t3code-plugins.zip",
                  )
                }
              >
                Download ZIP
              </Button>
            )}
            <Button
              size="sm"
              variant="link"
              onClick={() =>
                void ensureLocalApi().shell.openExternal(releases + "/tag/v" + version)
              }
            >
              Release notes
            </Button>
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
