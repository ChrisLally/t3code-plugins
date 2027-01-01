import { armRestart, cancelRestart, type RestartTarget } from "./frontendRestart";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import { terminalOutputText } from "@t3tools/client-runtime/state/terminal";
import { AuthTerminalOperateScope, AuthTerminalReadScope } from "@t3tools/contracts/auth";
import { ThreadId, type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { PRIMARY_LOCAL_ENVIRONMENT_ID, type DesktopUpdateState } from "@t3tools/contracts/ipc";
import { create } from "zustand";
import { confirmFrontendUpdate } from "./FrontendReleaseNotes";
import { randomUUID } from "~/lib/utils";
import { appAtomRegistry as registry } from "~/rpc/atomRegistry";
import { readEnvironment, readPrimaryEnvironmentId } from "~/state/environments";
import { readHostEnvironmentId } from "~/state/primaryEnvironment";
import { readEnvironmentScope } from "~/state/session";
import { terminalEnvironment as terminal } from "~/state/terminal";
import {
  installation,
  installerEvent,
  installerWrite,
  nativeTerminalAllowed,
  runningVersion,
  useFrontendUpdate,
} from "./frontendUpdates";

export const updateThread = ThreadId.make("plugins-frontend-update");

function localHome(id: EnvironmentId) {
  const bridge = window.desktopBridge;
  const environment = readEnvironment(id);
  const config = environment?.serverConfig;
  if (
    !bridge ||
    !bridge.getLocalEnvironmentEnabled() ||
    !config?.homeDirectory ||
    environment?.connection.phase !== "connected" ||
    config.managedPolicy?.limits?.updates?.mode === "off" ||
    readPrimaryEnvironmentId() !== id
  )
    return null;
  const primary = bridge
    .getLocalEnvironmentBootstraps()
    .find((entry) => entry.id === PRIMARY_LOCAL_ENVIRONMENT_ID);
  return primary &&
    nativeTerminalAllowed({
      primary: id,
      host: readHostEnvironmentId(),
      clientOS: bridge.getClientPlatform(),
      serverOS: config.environment.platform.os,
      wsl: Boolean(primary.runningDistro || bridge.takeWslImagePaste),
      permitted:
        readEnvironmentScope(id, AuthTerminalOperateScope) &&
        readEnvironmentScope(id, AuthTerminalReadScope),
    })
    ? config.homeDirectory
    : null;
}

export type Session = {
  environmentId: EnvironmentId;
  terminalId: string;
  cwd: string;
  env: Record<string, string>;
};
type Prompt = { version: string; managed: boolean; reason?: string; session?: Session };
export const useInstall = create<{ progress: string | null; prompt: Prompt | null }>(() => ({
  progress: null,
  prompt: null,
}));

function closeSession(session: Session) {
  if (readEnvironmentScope(session.environmentId, AuthTerminalOperateScope)) {
    void runAtomCommand(registry, terminal.close, {
      environmentId: session.environmentId,
      input: { threadId: updateThread, terminalId: session.terminalId, deleteHistory: true },
    });
  }
}

export function closeInstaller() {
  const session = useInstall.getState().prompt?.session;
  if (session) closeSession(session);
  useInstall.setState({ prompt: null });
}

function observe(
  session: Session,
  version: string,
  pid: number,
  finish: (success: boolean) => void,
) {
  const { environmentId, terminalId } = session;
  const atom = terminal.observe({ environmentId, input: { threadId: updateThread, terminalId } });
  let stopped = false;
  let timer = setTimeout(
    () =>
      fail("The installer has not responded. Check the terminal for a prompt or missing Node.js."),
    20000,
  );
  function stop() {
    stopped = true;
    clearTimeout(timer);
    unsubscribe();
  }
  function fail(reason: string) {
    if (stopped) return;
    stop();
    finish(false);
    useInstall.setState({ progress: null, prompt: { version, managed: true, reason, session } });
  }
  let last = "";
  function inspect() {
    if (stopped) return;
    const result = registry.get(atom);
    if (result._tag === "Failure") return fail("Lost the installer connection.");
    if (result._tag !== "Success") return;
    const buffer = result.value;
    if (!buffer.version) return;
    if (buffer.pid !== pid || buffer.status !== "running")
      return fail("The update terminal stopped or changed.");
    const event = installerEvent(terminalOutputText(buffer.output), version);
    if (!event || last === event) return;
    last = event;
    if (event === "failed") return fail("The installer reported an error.");
    if (event === "ready") {
      stop();
      closeSession(session);
      useInstall.setState({ progress: "Reloading…" });
      // Desktop normally reloads when the install directory is replaced.
      setTimeout(async () => {
        try {
          if ((await installation(version, AbortSignal.timeout(5000))) !== "managed")
            throw Error("Missing installer marker.");
          window.location.reload();
          finish(true);
        } catch {
          finish(false);
          useInstall.setState({
            progress: null,
            prompt: {
              version,
              managed: true,
              reason:
                "Could not verify the new frontend. Restart Desktop and check the installed version.",
            },
          });
        }
      }, 3000);
      return;
    }
    useInstall.setState({ progress: event });
    clearTimeout(timer);
    timer = setTimeout(() => fail("The update is taking longer than expected."), 190000);
  }
  const unsubscribe = registry.subscribe(atom, inspect);
  inspect();
  return fail;
}

function localInstaller() {
  const environmentId = readPrimaryEnvironmentId();
  const cwd = environmentId && localHome(environmentId);
  return environmentId && cwd ? { environmentId, cwd } : null;
}

export async function startInstaller() {
  const { available: version, kind, notes } = useFrontendUpdate.getState();
  const { progress, prompt } = useInstall.getState();
  if (!version || !kind || progress || prompt) return;
  const local = kind === "managed" && localInstaller();
  if (!local || !runningVersion) {
    useInstall.setState({ prompt: { version, managed: kind === "managed" } });
    return;
  }
  if (await confirmFrontendUpdate(version, notes)) await installApprovedFrontend(version, local);
}

// A combined run has already confirmed this exact build in Update Everything.
async function installApprovedFrontend(
  version: string,
  { environmentId, cwd }: NonNullable<ReturnType<typeof localInstaller>>,
  restart?: RestartTarget,
) {
  const offer = useFrontendUpdate.getState();
  const install = useInstall.getState();
  if (
    !runningVersion ||
    install.progress ||
    install.prompt ||
    offer.available !== version ||
    offer.kind !== "managed" ||
    localHome(environmentId) !== cwd
  ) {
    useFrontendUpdate.setState({
      error: "The update or local environment changed. Check for updates again.",
    });
    return false;
  }
  const terminalId = "update-" + randomUUID();
  const env = { T3_PLUGINS_FROM: runningVersion, T3_PLUGINS_TO: version };
  const session = { environmentId, terminalId, cwd, env };
  const input = { threadId: updateThread, terminalId };
  useInstall.setState({ progress: "Starting update…" });
  const opened = await runAtomCommand(
    registry,
    terminal.open,
    { environmentId, input: { ...input, cwd, env, cols: 160 } },
    { signal: AbortSignal.timeout(15000), reportFailure: false },
  );
  const write =
    opened._tag === "Success"
      ? installerWrite(
          opened.value,
          localHome(environmentId),
          useFrontendUpdate.getState().available,
          { cwd, version },
        )
      : null;
  if (!write) {
    closeSession(session);
    useInstall.setState({
      progress: null,
      prompt: { version, managed: true, reason: "Could not verify a local update terminal." },
    });
    return false;
  }
  const { promise: completion, resolve: finish } = Promise.withResolvers<boolean>();
  const fail = observe(session, version, write.expectedPid, finish);
  try {
    if (!useInstall.getState().progress) return false;
    if (restart) armRestart(restart);
    const written = await runAtomCommand(
      registry,
      terminal.write,
      { environmentId, input: { ...input, ...write } },
      { signal: AbortSignal.timeout(10000), reportFailure: false },
    );
    if (written._tag !== "Success") fail("Could not send the update command.");
  } catch (error) {
    fail(error instanceof Error ? error.message : "Could not start the frontend update.");
  }
  const success = await completion;
  if (!success && restart) cancelRestart();
  return success;
}

export function combinedFrontend(
  frontend: string,
  desktop: string | null,
  state: DesktopUpdateState | null,
) {
  const local = localInstaller();
  if (!local) return null;
  return {
    version: frontend,
    async install(
      version: string | null,
      savedAt: number | null,
      report: (title: string, reason: string) => void,
    ) {
      try {
        if (savedAt === null) throw Error("Could not save the update result. Check local storage.");
        if (version !== desktop || (version && !state))
          throw Error("The Desktop release changed. Check for updates again.");
        const target =
          version && state
            ? {
                desktop: version,
                frontend,
                savedAt,
                currentVersion: state.currentVersion,
                channel: state.channel,
              }
            : undefined;
        if (await installApprovedFrontend(frontend, local, target)) return true;
        throw Error("Check Settings → About to finish updating.");
      } catch (error) {
        report(
          "Frontend update stopped",
          error instanceof Error ? error.message : "Check for updates again.",
        );
        return false;
      }
    },
  };
}
