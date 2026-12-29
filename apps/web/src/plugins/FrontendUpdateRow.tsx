import { useAtomValue } from "@effect/atom-react";
import { AuthTerminalOperateScope } from "@t3tools/contracts/auth";
import { ThreadId, type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { PRIMARY_LOCAL_ENVIRONMENT_ID } from "@t3tools/contracts/ipc";
import { usePrimaryManagedPolicy } from "~/state/managedPolicy";
import { lazy, Suspense, useState } from "react";
import { SettingsRow } from "~/components/settings/settingsLayout";
import { useUpdateEverythingRun } from "~/components/sidebar/updateEverythingRun";
import { Button } from "~/components/ui/button";
import { toastManager } from "~/components/ui/toast";
import { ensureLocalApi } from "~/localApi";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useEnvironmentConnectedWithConfig } from "~/state/environments";
import { hostEnvironmentIdAtom, primaryEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { serverEnvironment } from "~/state/server";
import { useEnvironmentScope } from "~/state/session";
import {
  checkFrontendUpdate,
  nativeTerminalAllowed,
  releases,
  runningVersion,
  updateCommand,
  useFrontendUpdate,
} from "./frontendUpdates";

const Terminal = lazy(async () => ({
  default: (await import("~/components/onboarding/WelcomePage")).AgentInstallTerminal,
}));
const updateThread = ThreadId.make("plugins-frontend-update");

function isNative(id: EnvironmentId, os: string, permitted: boolean) {
  const bridge = window.desktopBridge;
  if (!bridge || !bridge.getLocalEnvironmentEnabled()) return false;
  const primary = bridge
    .getLocalEnvironmentBootstraps()
    .find((entry) => entry.id === PRIMARY_LOCAL_ENVIRONMENT_ID);
  return (
    !!primary &&
    id === appAtomRegistry.get(primaryEnvironmentIdAtom) &&
    nativeTerminalAllowed({
      primary: id,
      host: appAtomRegistry.get(hostEnvironmentIdAtom),
      clientOS: bridge.getClientPlatform(),
      serverOS: os,
      wsl: Boolean(primary.runningDistro || bridge.takeWslImagePaste),
      permitted,
    })
  );
}

function LocalTerminal({ id }: { id: EnvironmentId }) {
  const permitted = useEnvironmentScope(id, AuthTerminalOperateScope);
  const config = useAtomValue(serverEnvironment.configValueAtom(id));
  const host = useAtomValue(hostEnvironmentIdAtom);
  const [open, setOpen] = useState(false);
  const [canPrepare] = useState(() => () => {
    const current = appAtomRegistry.get(serverEnvironment.configValueAtom(id));
    return !!current && isNative(id, current.environment.platform.os, true);
  });
  if (
    host !== id ||
    !config?.homeDirectory ||
    !isNative(id, config.environment.platform.os, permitted)
  )
    return null;
  if (!open)
    return (
      <Button size="sm" onClick={() => setOpen(true)}>
        Open local terminal
      </Button>
    );
  return (
    <Suspense fallback="Opening terminal…">
      <Terminal
        session={{
          agent: "Plugins frontend",
          cwd: config.homeDirectory,
          command: updateCommand,
          environmentId: id,
          keybindings: config.keybindings,
          threadId: updateThread,
          canPrepare,
        }}
        onClose={() => setOpen(false)}
        onCommandFinished={() => {
          toastManager.add({
            type: "info",
            title: "If the frontend changed, reload to see the installed version.",
          });
        }}
      />
    </Suspense>
  );
}

function ReleaseActions({ version, managed }: { version: string; managed: boolean }) {
  const primary = useAtomValue(primaryEnvironmentIdAtom);
  const connected = useEnvironmentConnectedWithConfig(primary);
  const run = useUpdateEverythingRun();
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-3 pb-2 text-sm">
      {managed ? (
        <p>Save your work. The frontend may reload during installation.</p>
      ) : (
        <p>Extract the ZIP and select the folder in View → Use Custom Frontend…</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {managed && (
          <>
            <code className="select-all text-xs">{updateCommand}</code>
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
          </>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void ensureLocalApi().shell.openExternal(
              releases + "/download/v" + version + "/t3code-plugins.zip",
            )
          }
        >
          Download ZIP
        </Button>
        <Button
          size="sm"
          variant="link"
          onClick={() => void ensureLocalApi().shell.openExternal(releases + "/tag/v" + version)}
        >
          Release notes
        </Button>
      </div>
      {run ? (
        <p>Wait for T3 Code updates to finish before updating the frontend.</p>
      ) : managed && primary && connected ? (
        <LocalTerminal key={primary} id={primary} />
      ) : null}
    </div>
  );
}

export function FrontendUpdateRow() {
  const policy = usePrimaryManagedPolicy();
  const { available, checking, kind, checked, error } = useFrontendUpdate();
  if (import.meta.env.DEV) return null;
  if (policy?.limits?.updates?.mode === "off")
    return (
      <SettingsRow
        title={runningVersion ? "Plugins frontend · " + runningVersion : "Plugins frontend"}
        description="Your organization manages updates."
      />
    );
  if (!runningVersion)
    return (
      <SettingsRow
        title="Plugins frontend"
        description="Source build. Pull the latest changes with Git and rebuild the frontend."
      />
    );
  return (
    <SettingsRow
      title={"Plugins frontend · " + runningVersion}
      description={
        error
          ? "Could not check for updates. " + error
          : available
            ? "Update " + available + " available."
            : checking
              ? "Checking for updates…"
              : checked
                ? "Up to date."
                : "Community frontend for T3 Code Desktop."
      }
      control={
        <Button
          size="sm"
          variant="outline"
          disabled={checking}
          onClick={() => void checkFrontendUpdate()}
        >
          {checking ? "Checking…" : "Check for Updates"}
        </Button>
      }
    >
      {available ? (
        <ReleaseActions key={available} version={available} managed={kind === "managed"} />
      ) : null}
    </SettingsRow>
  );
}
