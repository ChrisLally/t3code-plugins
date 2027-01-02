import { lazy, Suspense, use, useEffect, useRef, useState } from "react";
import { create, useStore } from "zustand";
import { RenderErrorBoundary } from "~/components/RenderErrorBoundary";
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
import { toastManager } from "~/components/ui/toast";
import { stackedThreadToast, type StackedThreadToastOptions } from "~/components/ui/toastHelpers";
import { useProjects, useQuietThreadShells } from "~/state/entities";
import { useEnvironmentConnectedWithConfig } from "~/state/environments";
import { updatesOff, usePluginUpdatesOff } from "../automaticUpdates";
import type { ClientRecord } from "../clientStore";
import {
  checkPluginUpdate,
  prepareSnapshot,
  type EnvironmentOrigin,
  type Prepared,
} from "../installation/installSource";
import { developmentScope } from "../registry";
import { relevantCompletion, scheduleChecks } from "./development";
import type { DevelopmentControls } from "./developmentTypes";
import { managerId } from "./managerIdentity";
import { managerSession, message } from "./managerSession";

type Session = Awaited<ReturnType<typeof managerSession>>;

/** Save a reviewed local build as the development copy, then reload to run it. */
export async function startManagerDevelopment(
  installation: string,
  prepared: Prepared,
): Promise<void> {
  if (updatesOff()) throw Error("Updates are turned off by your organization.");
  const session = await managerSession(installation, await import("virtual:plugin-manager"));
  await session.developments.save(prepared, session.store.getState().development);
  window.location.reload();
}

// Written by the watcher and read by Settings. The page has one installation.
const useWatch = create<{
  status?: DevelopmentControls["state"] | undefined;
  check?: (() => void) | undefined;
}>(() => ({}));

export function useManagerDevelopmentControls(session: Session): DevelopmentControls {
  const { development, developmentFailure } = useStore(session.store);
  const { status, check } = useWatch();
  const origin = development?.snapshot.origin;
  const idle =
    !status || status === "current" || status === "disconnected" || status === "updates-off";
  return {
    origin: origin?.kind === "environment" ? origin : undefined,
    fallback: !!development && !!developmentFailure,
    state: !development
      ? "off"
      : idle && developmentFailure
        ? { error: developmentFailure }
        : (status ?? "enabled"),
    check,
    async stop() {
      if (!development) throw Error("Development mode is already off.");
      await session.developments.stop(development);
      window.location.reload();
    },
  };
}

const Development = lazy(async () => {
  const build = await import("virtual:plugin-manager");
  return {
    default: function Development({ installation }: { installation: string }) {
      return <DevelopmentSession session={use(managerSession(installation, build))} />;
    },
  };
});

/** Watches the Plugin Manager development folder. Uses host UI because the build may be broken. */
export function ManagerDevelopment({ installation }: { installation: string }) {
  return (
    <RenderErrorBoundary fallback={null}>
      <Suspense fallback={null}>
        <Development installation={installation} />
      </Suspense>
    </RenderErrorBoundary>
  );
}

function DevelopmentSession({ session }: { session: Session }) {
  const { development, developmentFailure } = useStore(session.store);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- start the saved build even when no other manager surface is mounted
  useEffect(() => {
    if (development) void session.load();
  }, [development, session]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- report one failed start through the toast manager
  useEffect(() => {
    if (!developmentFailure) return;
    toastManager.add({
      type: "error",
      title: "Your Plugin Manager development build failed",
      description: developmentFailure + " Switched to the original Plugin Manager.",
    });
  }, [developmentFailure]);
  const origin = development?.snapshot.origin;
  return development && origin?.kind === "environment" ? (
    <Watch
      key={development.revision + JSON.stringify(origin)}
      session={session}
      development={development}
      origin={origin}
    />
  ) : null;
}

function Watch({
  session,
  development: initial,
  origin,
}: {
  session: Session;
  development: ClientRecord;
  origin: EnvironmentOrigin;
}) {
  // The key pins this component to one build. Start and failure records reuse it.
  const [development] = useState(initial);
  const [review, setReview] = useState<Prepared>();
  const connected = useEnvironmentConnectedWithConfig(origin.environmentId);
  const off = usePluginUpdatesOff();
  const completed = relevantCompletion(origin, useProjects(), useQuietThreadShells());
  const previous = useRef(completed);
  const schedule = useRef<() => void>(() => {});
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- schedule only on a new completed run, not thread removal
  useEffect(() => {
    if (completed > previous.current) schedule.current();
    previous.current = completed;
  }, [completed]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- own event listeners, request cancellation and toast lifetime for one build
  useEffect(() => {
    if (!connected || off) {
      useWatch.setState({ status: connected ? "updates-off" : "disconnected" });
      return () => useWatch.setState({ status: undefined });
    }
    const controller = new AbortController();
    const { signal } = controller;
    const { developments } = session;
    let shown: { key: string; id: ReturnType<typeof toastManager.add> } | undefined;
    const clear = () => {
      if (shown) toastManager.close(shown.id);
      shown = undefined;
    };
    const show = (key: string, options: StackedThreadToastOptions) => {
      if (shown?.key === key) return;
      clear();
      shown = { key, id: toastManager.add(stackedThreadToast(options)) };
    };
    const fail = (error: unknown) => {
      if (signal.aborted) return;
      const text = message(error);
      useWatch.setState({ status: { error: text } });
      show("error:" + text, {
        type: "error",
        title: "Plugin Manager development update failed",
        description: text,
      });
    };
    async function check() {
      try {
        useWatch.setState({ status: "checking" });
        const saved = await developments.read();
        if (signal.aborted) return;
        if (!saved || !developments.same(saved, development)) {
          useWatch.setState({ status: "reload" });
          show("reload", {
            type: "info",
            title: "Plugin Manager development changed in another window",
            timeout: 0,
            actionProps: { children: "Reload", onClick: () => window.location.reload() },
          });
          return;
        }
        const result = await checkPluginUpdate(
          { id: managerId, revision: development.revision },
          development.snapshot,
          signal,
        );
        if (signal.aborted) return;
        if (result.status === "up-to-date") {
          clear();
          setReview(undefined);
          useWatch.setState({ status: "current" });
          return;
        }
        const next = await developments.verify(result.prepared.snapshot);
        const approved = developmentScope(await prepareSnapshot(development.snapshot));
        if (signal.aborted) return;
        useWatch.setState({ status: "available" });
        // Close the toast but remember its key, so the next check does not repeat it.
        const dismiss = () => shown && toastManager.close(shown.id);
        const open = {
          children: "View changes",
          onClick: () => {
            dismiss();
            setReview(next);
          },
        };
        const update = () => {
          dismiss();
          void developments.save(next, development).then(() => window.location.reload(), fail);
        };
        const inScope = developmentScope(next) === approved;
        show(next.item.revision, {
          type: "info",
          title: "Plugin Manager has changed",
          description: inScope
            ? "JavaScript runs with full frontend access. Save your work before reloading."
            : "Review changes to the plugin format or access before applying.",
          timeout: 0,
          actionProps: inScope ? { children: "Update and reload", onClick: update } : open,
          ...(inScope ? { data: { secondaryActionProps: open } } : {}),
        });
      } catch (error) {
        fail(error);
      }
    }
    const trigger = scheduleChecks(check, signal);
    schedule.current = trigger;
    window.addEventListener("focus", trigger);
    useWatch.setState({
      check: () => {
        // Show a dismissed result again when asked.
        clear();
        trigger();
      },
    });
    trigger();
    return () => {
      controller.abort();
      clear();
      window.removeEventListener("focus", trigger);
      schedule.current = () => {};
      useWatch.setState({ status: undefined, check: undefined });
    };
  }, [connected, off, session, development]);

  return review ? (
    <ReviewDialog
      key={review.item.revision}
      session={session}
      development={development}
      next={review}
      disabled={off}
      close={() => setReview(undefined)}
    />
  ) : null;
}

function ReviewDialog({
  session,
  development,
  next,
  disabled,
  close,
}: {
  session: Session;
  development: ClientRecord;
  next: Prepared;
  disabled: boolean;
  close: () => void;
}) {
  const { ui, failure } = useStore(session.store);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const unavailable = (
    <p className="text-sm">
      The changes cannot be shown because Plugin Manager is not running. Review the files in the
      folder before trusting them.
    </p>
  );
  const update = async () => {
    setBusy(true);
    setError("");
    try {
      await session.developments.save(next, development);
      window.location.reload();
    } catch (cause) {
      setError(message(cause));
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Review Plugin Manager development build</DialogTitle>
          <DialogDescription className="wrap-anywhere">{next.snapshot.source}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="space-y-3">
            {ui && !failure ? (
              <RenderErrorBoundary fallback={unavailable} resetKeys={[ui]}>
                <div className="flex h-96 overflow-auto">
                  <ui.DiffView current={development.snapshot} next={next} />
                </div>
              </RenderErrorBoundary>
            ) : (
              unavailable
            )}
            <p className="text-sm">This code runs with full frontend access after reload.</p>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button size="sm" variant="ghost" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button size="sm" disabled={busy || disabled} onClick={() => void update()}>
            {busy ? "Updating…" : "Trust, update and reload"}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
