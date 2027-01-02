import * as managerBuild from "virtual:plugin-manager";
import { useStore } from "zustand";
import { Component, Suspense, use, useEffect, useState, type ReactNode } from "react";
import { SettingsPageContainer } from "~/components/settings/settingsLayout";
import { Button, InlineButton } from "~/components/ui/button";
import { toastManager } from "~/components/ui/toast";
import {
  checkedUpdate,
  resetPluginChecks,
  clearPluginUpdate,
  recordManagerCheck,
  startPluginChecks,
  useAutomaticChecks,
  usePluginUpdatesOff,
} from "../automaticUpdates";
import { managerId, managerSource } from "./managerIdentity";
import { declaredAccess, usePluginState, withTimeout } from "../registry";
import { managerSession, message, type ManagerInfo, type ManagerUI } from "./managerSession";
import { useManagerDevelopmentControls } from "./managerDevelopment";
import type { Prepared } from "../installation/installSource";

class ManagerBoundary extends Component<
  { children: ReactNode; onFailure?: (reason: string) => void },
  { error?: string }
> {
  override state: { error?: string } = {};
  static getDerivedStateFromError(error: unknown) {
    return { error: message(error) };
  }
  override componentDidCatch(error: unknown) {
    this.props.onFailure?.(message(error));
  }
  override render() {
    return this.state.error ? (
      this.props.onFailure ? null : (
        <div role="alert">
          <p>Plugin Manager failed: {this.state.error}</p>
          <Button size="sm" onClick={() => window.location.reload()}>
            Reload frontend
          </Button>
        </div>
      )
    ) : (
      this.props.children
    );
  }
}

const sameAccess = (current: Prepared, next: Prepared) =>
  JSON.stringify(declaredAccess(current.item)) === JSON.stringify(declaredAccess(next.item));

function useManager(installation: string) {
  const session = use(managerSession(installation, managerBuild));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mount recovery controls before executing reviewed JavaScript
  useEffect(() => {
    void session.load();
  }, [session]);
  return session;
}

type Session = ReturnType<typeof useManager>;
type Surface = Parameters<Session["mount"]>[0];

function RenderConfirmation({
  session,
  surface,
  id,
}: {
  session: Session;
  surface: Surface;
  id: symbol;
}) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- confirm the committed subtree inside Suspense after a paint opportunity
  useEffect(() => {
    // Background windows may never get animation frames. A commit there is enough.
    if (document.hidden) return session.rendered(surface, id);
    function cleanup() {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", onVisibility);
    }
    function confirm() {
      cleanup();
      session.rendered(surface, id);
    }
    function onVisibility() {
      if (document.hidden) confirm();
    }
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(confirm);
    });
    document.addEventListener("visibilitychange", onVisibility);
    return cleanup;
  }, [session, surface, id]);
  return null;
}

function DevelopmentRender({
  session,
  surface,
  children,
}: {
  session: Session;
  surface: Surface;
  children: ReactNode;
}) {
  const [id] = useState(() => Symbol());
  const ready = useStore(session.store, (state) => state[surface]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- register this mount with the recovery guard until confirmation or unmount
  useEffect(() => session.mount(surface, id), [session, surface, id]);
  return ready ? (
    <Suspense fallback={null}>
      {children}
      <RenderConfirmation session={session} surface={surface} id={id} />
    </Suspense>
  ) : null;
}

// Several shortcuts and tabs can observe the same failure at once.
const notified = new WeakSet<ReturnType<typeof useManager>>();

export function ManagerContent({
  installation,
  children,
}: {
  installation: string;
  children: (ui: ManagerUI) => ReactNode;
}) {
  const session = useManager(installation);
  const { ui, failure, development, developmentFailure } = useStore(session.store);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- notify the toast manager once when a mounted plugin surface disappears
  useEffect(() => {
    if (!failure || notified.has(session)) return;
    notified.add(session);
    toastManager.add({
      type: "error",
      title: "Plugin Manager stopped working",
      description: "Open Settings → Plugins to see the error and recovery options.",
    });
  }, [failure, session]);
  if (!ui || failure) return null;
  return (
    <ManagerBoundary onFailure={(reason) => void session.failed(reason, ui)}>
      {development && !developmentFailure ? (
        <DevelopmentRender session={session} surface="surfacesReady">
          {children(ui)}
        </DevelopmentRender>
      ) : (
        children(ui)
      )}
    </ManagerBoundary>
  );
}

export function AutomaticUpdates({ installation }: { installation: string }) {
  const session = useManager(installation);
  const { active, failure } = useStore(session.store);
  const [automatic] = useAutomaticChecks(installation);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- discard snapshots only when leaving the installation or manager
  useEffect(() => {
    if (active && !failure) return resetPluginChecks;
  }, [active, failure]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- own the update timer and cancel pending source reads when checks stop
  useEffect(() => {
    if (!active || failure) return;
    return startPluginChecks(installation, automatic, {
      async check(signal, batch) {
        const { staged, development } = session.store.getState();
        if (staged || development) return;
        const next = await session.check(active, signal, batch);
        if (!session.store.getState().staged) return next;
      },
      // Like any other plugin, an update that declares different access needs its own review.
      canInclude: (next) => sameAccess(active, next),
      async apply(next) {
        const { staged, record } = session.store.getState();
        if (!sameAccess(active, next)) throw Error("Review this update in Settings → Plugins.");
        if (staged) throw Error("Reload to apply the update that is already saved.");
        await session.approve(next, record);
      },
    });
  }, [active, automatic, failure, installation, session]);
  return null;
}

function Manager({ installation }: { installation: string }) {
  const session = useManager(installation);
  const { active, ui, builtIn, record, staged, failure, development, developmentFailure } =
    useStore(session.store);
  const controls = useManagerDevelopmentControls(session);
  const updatesOff = usePluginUpdatesOff();
  const [review, setReview] = useState<Prepared>();
  const [task, setTask] = useState<ManagerInfo["task"]>();
  const busy = !!task;
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const run = async (operation: NonNullable<ManagerInfo["task"]>, action: () => Promise<void>) => {
    setTask(operation);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setTask(undefined);
    }
  };
  const recovery = (
    <>
      {record && (failure || (!development && (!builtIn || staged))) && (
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() =>
            void run("restoring", async () => {
              await session.restore(record);
              window.location.reload();
            })
          }
        >
          {task === "restoring" ? "Restoring…" : "Restore built-in Plugin Manager"}
        </Button>
      )}
      {(staged || failure) && (
        <Button size="sm" disabled={busy} onClick={() => window.location.reload()}>
          {staged ? "Reload to apply update" : "Reload frontend"}
        </Button>
      )}
    </>
  );
  // Kept outside the manager's own UI so a broken build can always be turned off.
  const stopDevelopment = () => void run("restoring", controls.stop);
  const stopError = error && !failure && (
    <p role="alert" className="basis-full text-destructive">
      {error}
    </p>
  );
  const developmentFailed = development && (failure || developmentFailure) && (
    <section
      aria-label="Plugin Manager development mode"
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 text-sm"
    >
      <div className="min-w-0 flex-1 wrap-anywhere">
        {developmentFailure ? (
          <p role="alert" className="text-destructive">
            Your Plugin Manager development build failed: {developmentFailure}{" "}
            {!failure && "The original Plugin Manager is running instead."}
          </p>
        ) : (
          <p>Plugin Manager development mode is on.</p>
        )}
        <p className="text-xs text-muted-foreground">{development.snapshot.source}</p>
      </div>
      <Button size="sm" variant="outline" disabled={busy} onClick={stopDevelopment}>
        Turn off development mode
      </Button>
      {stopError}
    </section>
  );
  // A build can render without errors and still have broken controls, so this stays visible.
  const developmentRunning = development && !developmentFailed && (
    <div className="mt-3 flex flex-wrap items-center gap-x-1.5 px-1 text-xs text-muted-foreground">
      <span>Plugin Manager is running a development build.</span>
      <InlineButton disabled={busy} onClick={stopDevelopment}>
        Turn off
      </InlineButton>
      {stopError}
    </div>
  );
  if (failure) {
    return (
      <div className="space-y-3">
        {developmentFailed}
        <p role="alert" className="text-sm text-destructive">
          {error || failure}
        </p>
        <div className="flex flex-wrap gap-2">{recovery}</div>
      </div>
    );
  }
  if (!ui || !active)
    return (
      <>
        {developmentFailed}
        <p role="status">Loading Plugin Manager…</p>
        {developmentRunning}
      </>
    );
  const check = () =>
    void run("checking", async () => {
      if (development) {
        setNotice("Plugin Manager release updates are paused while development mode is on.");
        return;
      }
      const next = await withTimeout("Plugin Manager update", (signal) =>
        session.check(active, signal),
      );
      const notice = next && "notice" in next ? next.notice : undefined;
      recordManagerCheck(next);
      if (next && "item" in next) setReview(next);
      else setNotice(notice ?? "Plugin Manager is up to date.");
    });
  const approval = review && (
    <section className="space-y-3 rounded-lg border p-4">
      <h3>Review Plugin Manager {review.item.version}</h3>
      <p className="text-xs wrap-anywhere">{review.snapshot.source}</p>

      <div className="flex h-96 overflow-auto">
        <ui.DiffView current={active.snapshot} next={review} />
      </div>
      <p className="text-sm">
        This code runs with full frontend access after reload. Review the changes before trusting
        this release.
      </p>
      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={busy || updatesOff}
          onClick={() =>
            void run("approving", async () => {
              await session.approve(review, record);
              clearPluginUpdate(managerId);
              setReview(undefined);
            })
          }
        >
          {task === "approving" ? "Updating…" : "Trust and update"}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setReview(undefined)}>
          Cancel
        </Button>
      </div>
    </section>
  );
  const panel = (
    <ui.Panel
      manager={{
        active,
        version: active.item.version!,
        description: active.item.description ?? "Manage plugins on this device.",
        source: builtIn ? managerSource : active.snapshot.source,
        builtIn: !!builtIn,
        task,
        staged: !!staged,
        check,
        reviewChecked: () => setReview(checkedUpdate(managerId, "")),
        dismiss: () => {
          setReview(undefined);
          setNotice("");
          setError("");
        },
        notice,
        error,
        review: approval,
        recovery,
        development: controls,
      }}
    />
  );
  return (
    <>
      {developmentFailed}
      <ManagerBoundary onFailure={(reason) => void session.failed(reason, ui)}>
        {development && !developmentFailure ? (
          <DevelopmentRender session={session} surface="panelReady">
            {panel}
          </DevelopmentRender>
        ) : (
          panel
        )}
      </ManagerBoundary>
      {developmentRunning}
    </>
  );
}
export function PluginsPanel() {
  const { catalog, error } = usePluginState();
  return (
    <SettingsPageContainer showScope={false}>
      <ManagerBoundary>
        <Suspense fallback={<p role="status">Loading Plugin Manager…</p>}>
          {catalog ? (
            <Manager key={catalog.installation} installation={catalog.installation} />
          ) : error ? (
            <p role="alert">{error}</p>
          ) : (
            <p role="status">Loading plugins…</p>
          )}
        </Suspense>
      </ManagerBoundary>
    </SettingsPageContainer>
  );
}
