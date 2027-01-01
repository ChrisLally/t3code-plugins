import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import type { AppRouter } from "~/router";
import { useProjects, useQuietThreadShells } from "~/state/entities";
import { useEnvironmentConnectedWithConfig } from "~/state/environments";
import { toastManager } from "~/components/ui/toast";
import { Switch } from "~/components/ui/switch";
import { Button } from "~/components/ui/button";
import { pluginDisplayName } from "./catalog";
import {
  checkPluginUpdate,
  environmentDirectory,
  type EnvironmentOrigin,
  type Prepared,
} from "./installSource";
import { pluginManagement, pluginSnapshot, usePluginState, type Row } from "./registry";
import {
  developmentAction,
  relevantCompletion,
  scheduleChecks,
  saveDevelopmentUpdate,
} from "./development";

type Review = { row: Row; next: Prepared };
const useDevelopment = create<{
  review: Review | null;
  paused: string | null;
  /** Mounted plugin pages: in Settings, in a tab, or briefly both while Settings closes. */
  pages: number;
  status: Record<string, string>;
}>(() => ({ review: null, paused: null, pages: 0, status: {} }));

export function useDevelopmentReview(
  paused: string | null,
  open: (row: Row, next: Prepared) => void,
) {
  const request = useDevelopment((s) => s.review);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- lets an update review open in the page already on screen
  useEffect(() => {
    useDevelopment.setState((s) => ({ pages: s.pages + 1 }));
    return () => useDevelopment.setState((s) => ({ pages: s.pages - 1 }));
  }, []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- suspend background writes while a manual edit or review owns this revision
  useEffect(() => {
    useDevelopment.setState({ paused });
    return () => useDevelopment.setState({ paused: null });
  }, [paused]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- consume the toast's review request once a plugins page is mounted
  useEffect(() => {
    if (!request || useDevelopment.getState().review !== request) return;
    useDevelopment.setState({ review: null });
    if (paused || !isCurrent(request.row)) {
      toastManager.add({
        type: "error",
        title: "Finish your current changes and check for updates again.",
      });
      return;
    }
    open(request.row, request.next);
  }, [request, paused, open]);
}

function isCurrent(row: Row) {
  return pluginSnapshot().rows.some(
    (r) =>
      r.id === row.id &&
      r.enabled &&
      !r.pending &&
      !r.error &&
      r.development === row.development &&
      r.revision === row.revision,
  );
}

export function PluginDevelopment({ router }: { router: AppRouter }) {
  const { rows } = usePluginState();
  return rows.map((row) => {
    if (!row.development || !row.enabled || row.pending || row.error) return null;
    const origin = pluginManagement.installedCopy(row.id)?.origin;
    return origin?.kind === "environment" ? (
      <Watch
        key={row.id + row.revision + row.development}
        row={row}
        origin={origin}
        router={router}
      />
    ) : null;
  });
}

function Watch({
  row: initialRow,
  origin,
  router,
}: {
  row: Row;
  origin: EnvironmentOrigin;
  router: AppRouter;
}) {
  // The key pins this component to one approved revision. Unrelated registry refreshes
  // create new row objects but must not start additional package downloads.
  const [row] = useState(initialRow);
  const connected = useEnvironmentConnectedWithConfig(origin.environmentId);
  const projects = useProjects();
  const threads = useQuietThreadShells();
  const completed = relevantCompletion(origin, projects, threads);
  const paused = useDevelopment((s) => s.paused === row.id);
  const schedule = useRef<() => void>(() => {});
  const previous = useRef(completed);
  const checkedSinceConnect = useRef(false);
  const { id } = row;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- schedule only on a new completed run, not thread removal
  useEffect(() => {
    if (completed > previous.current) schedule.current();
    previous.current = completed;
  }, [completed]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- own event listeners, request cancellation and toast lifetime for one installation
  useEffect(() => {
    if (!connected) {
      checkedSinceConnect.current = false;
      return;
    }
    if (paused) return;
    const controller = new AbortController();
    const { signal } = controller;
    let notice: string | undefined;
    let offered: string | undefined;
    const status = (text: string) =>
      useDevelopment.setState((s) => ({ status: { ...s.status, [id]: text } }));
    const clearNotice = () => {
      if (notice) toastManager.close(notice);
      notice = undefined;
      offered = undefined;
    };
    const fail = (error: unknown) => {
      if (signal.aborted) return;
      clearNotice();
      const text = error instanceof Error ? error.message : String(error);
      status(text);
      notice = toastManager.add({
        type: "error",
        title: pluginDisplayName(row) + " update failed",
        description: text,
      });
    };
    async function check() {
      if (!isCurrent(row)) return;
      checkedSinceConnect.current = true;
      try {
        const snapshot = pluginManagement.installedCopy(id);
        if (!snapshot) return;
        status("Checking…");
        const result = await checkPluginUpdate(row, snapshot, signal);
        if (signal.aborted || !isCurrent(row) || useDevelopment.getState().paused === id) return;
        if (result.status === "up-to-date") {
          clearNotice();
          status("Up to date");
          return;
        }
        const next = result.prepared;
        const action = developmentAction(row, next);
        if (action === "apply") {
          clearNotice();
          await saveDevelopmentUpdate(row, next, signal);
          return;
        }
        status("Update available");
        if (offered === next.item.revision) return;
        clearNotice();
        offered = next.item.revision;
        const view = () => {
          if (signal.aborted || offered !== next.item.revision) return;
          clearNotice();
          useDevelopment.setState({ review: { row, next } });
          if (useDevelopment.getState().pages > 0) return;
          void router.navigate({ to: "/settings/plugins" }).catch((error: unknown) => {
            useDevelopment.setState({ review: null });
            fail(error);
          });
        };
        const update = async () => {
          if (signal.aborted || offered !== next.item.revision || !isCurrent(row)) return;
          clearNotice();
          try {
            await saveDevelopmentUpdate(row, next, signal);
            window.location.reload();
          } catch (error) {
            fail(error);
          }
        };
        notice = toastManager.add({
          title: pluginDisplayName(row) + " has changed",
          description:
            action === "reload"
              ? "JavaScript runs with full frontend access. Save your work before reloading."
              : "Review changes to the plugin format or access before applying.",
          actionProps:
            action === "reload"
              ? { children: "Update and reload", onClick: () => void update() }
              : { children: "View changes", onClick: view },
          ...(action === "reload"
            ? {
                data: {
                  actionLayout: "stacked-end" as const,
                  secondaryActionProps: { children: "View changes", onClick: view },
                },
              }
            : {}),
          timeout: 0,
        });
      } catch (error) {
        fail(error);
      }
    }
    const trigger = scheduleChecks(check, signal);
    schedule.current = trigger;
    window.addEventListener("focus", trigger);
    if (!checkedSinceConnect.current) trigger();
    return () => {
      controller.abort();
      clearNotice();
      useDevelopment.setState((s) => {
        const status = { ...s.status };
        delete status[id];
        return { status };
      });
      window.removeEventListener("focus", trigger);
      schedule.current = () => {};
    };
  }, [connected, paused, id, row, router]);
  return null;
}

export function DevelopmentSetting({
  row,
  origin,
  connected,
  disabled,
  onChange,
}: {
  row: Row;
  origin: EnvironmentOrigin;
  connected: boolean;
  disabled: boolean;
  onChange: (enabled: boolean) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const status = useDevelopment((s) => s.status[row.id]);
  const html = row.format === "html";
  return (
    <section className="space-y-2 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-medium">Development mode</h3>
        <Switch
          aria-label="Development mode"
          checked={!!row.development}
          disabled={disabled}
          onCheckedChange={(value) => {
            if (value && html) setConfirm(true);
            else onChange(value);
          }}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        Check for changes after agent runs, on reconnect and when you return to this window.{" "}
        {html
          ? "HTML updates apply automatically and reset the page. Changes to access or format require review."
          : "JavaScript updates wait for your approval before reloading."}
      </p>
      <p className="break-all text-xs">
        {origin.label} · {environmentDirectory(origin)}
      </p>
      {confirm && (
        <div className="space-y-2 text-sm">
          <p>
            Trust this folder? Anyone who can write here, including agents, can change the HTML
            running on this device.
          </p>
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={disabled}
              onClick={() => {
                setConfirm(false);
                onChange(true);
              }}
            >
              Trust and enable
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {row.development && (
        <p className="text-xs">
          {!row.enabled || row.error
            ? "Paused"
            : row.pending
              ? "Reload required"
              : !connected
                ? "Waiting for connection"
                : (status ?? "Checks enabled")}
        </p>
      )}
    </section>
  );
}
