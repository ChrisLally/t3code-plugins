import * as managerBuild from "virtual:plugin-manager";
import { useStore } from "zustand";
import { Component, Suspense, use, useEffect, useState, type ReactNode } from "react";
import { SettingsPageContainer } from "~/components/settings/settingsLayout";
import { Button } from "~/components/ui/button";
import { toastManager } from "~/components/ui/toast";
import { Badge } from "~/components/ui/badge";
import { usePluginState, withTimeout } from "./registry";
import { managerSession, message, type ManagerUI } from "./managerSession";
import type { Prepared } from "./installSource";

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

function useManager(installation: string) {
  const session = use(managerSession(installation, managerBuild));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mount recovery controls before executing reviewed JavaScript
  useEffect(() => {
    void session.load();
  }, [session]);
  return session;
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
  const { ui, failure } = useStore(session.store);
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
    <ManagerBoundary onFailure={(reason) => void session.failed(reason)}>
      {children(ui)}
    </ManagerBoundary>
  );
}

function Manager({ installation }: { installation: string }) {
  const session = useManager(installation);
  const { active, ui, builtIn, record, staged, failure } = useStore(session.store);
  const [review, setReview] = useState<Prepared>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>Plugin Manager {active?.item.version}</span>
        {builtIn && <Badge>Built-in</Badge>}
        {active && !failure && !staged && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy || !!review}
            onClick={() =>
              void run(async () => {
                const next = await withTimeout("Plugin Manager update", (signal) =>
                  session.check(active, signal),
                );
                if (next) setReview(next);
                else setNotice("Plugin Manager is up to date.");
              })
            }
          >
            Check for updates
          </Button>
        )}
        {record && (!builtIn || failure || staged) && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await session.restore(record);
                window.location.reload();
              })
            }
          >
            Restore built-in Plugin Manager
          </Button>
        )}
        {(staged || failure) && (
          <Button size="sm" onClick={() => window.location.reload()}>
            {staged ? "Reload to apply update" : "Reload frontend"}
          </Button>
        )}
        {busy && <span role="status">Working…</span>}
        {notice && <span role="status">{notice}</span>}
      </div>
      {(error || failure) && (
        <p role="alert" className="text-sm text-destructive">
          {error || failure}
        </p>
      )}
      {review && active && ui && !failure && (
        <section className="space-y-3 rounded-lg border p-4">
          <h3>Review Plugin Manager {review.item.version}</h3>
          <p className="text-xs wrap-anywhere">{review.snapshot.source}</p>
          <ManagerBoundary
            key={review.item.revision}
            onFailure={(reason) => void session.failed(reason)}
          >
            <div className="flex h-96 overflow-auto">
              <ui.DiffView current={active.snapshot} next={review} />
            </div>
            <p className="text-sm">
              This code runs with full frontend access after reload. Review the changes before
              trusting this release.
            </p>
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await session.approve(review, record);
                    setReview(undefined);
                  })
                }
              >
                Trust and update
              </Button>
            </div>
          </ManagerBoundary>
          <div>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setReview(undefined)}>
              Cancel
            </Button>
          </div>
        </section>
      )}
      {ui && !failure && (
        <ManagerBoundary onFailure={(reason) => void session.failed(reason)}>
          <ui.Panel />
        </ManagerBoundary>
      )}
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
