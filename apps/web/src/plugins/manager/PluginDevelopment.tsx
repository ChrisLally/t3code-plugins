import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import type { AppRouter } from "~/router";
import { useProjects, useQuietThreadShells } from "~/state/entities";
import { useEnvironmentConnectedWithConfig } from "~/state/environments";
import { ManagerPart, PluginUpdateChecks } from "./ManagerPart";
import { ManagerDevelopment } from "./managerDevelopment";
import type { DevelopmentControls, DevelopmentStatus } from "./developmentTypes";
import type { DevelopmentNotice } from "./managerSession";
import { pluginDisplayName } from "../catalog";
import {
  checkPluginUpdate,
  type EnvironmentOrigin,
  type Prepared,
} from "../installation/installSource";
import { pluginManagement, pluginSnapshot, usePluginState, type Row } from "../registry";
import {
  developmentAction,
  relevantCompletion,
  scheduleChecks,
  saveDevelopmentUpdate,
  stopDevelopment,
} from "./development";

type Review = { row: Row; next: Prepared };
const useDevelopment = create<{
  review: Review | null;
  paused: string | null;
  /** Mounted plugin pages: in Settings, in a tab, or briefly both while Settings closes. */
  pages: number;
  /** Written by the watcher of each connected development copy. */
  watched: Record<string, { status?: DevelopmentStatus; check: () => void }>;
}>(() => ({ review: null, paused: null, pages: 0, watched: {} }));

export function useDevelopmentReview(
  paused: string | null,
  open: (row: Row, next: Prepared) => void,
  blocked: () => void,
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
      blocked();
      return;
    }
    open(request.row, request.next);
  }, [request, paused, open, blocked]);
}

function isCurrent(row: Row) {
  return pluginSnapshot().rows.some(
    (r) =>
      r.id === row.id &&
      r.enabled &&
      !r.pending &&
      r.development === row.development &&
      r.revision === row.revision,
  );
}

export function PluginDevelopment({ router }: { router: AppRouter }) {
  const { rows, catalog } = usePluginState();
  return (
    <>
      {catalog && (
        <PluginUpdateChecks key={catalog.installation} installation={catalog.installation} />
      )}
      {catalog && <ManagerDevelopment installation={catalog.installation} />}
      {rows.map((row) => {
        // Keep watching a copy that failed to load, since the folder may hold the fix.
        if (!row.development || !row.enabled || row.pending) return null;
        if (!pluginManagement.originalCopy(row.id)) return null;
        const origin = pluginManagement.installedCopy(row.id)?.origin;
        return origin?.kind === "environment" ? (
          <Watch
            key={row.id + row.revision + row.development}
            row={row}
            origin={origin}
            router={router}
          />
        ) : null;
      })}
    </>
  );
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
  const [notice, setNotice] = useState<DevelopmentNotice>();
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

    let offered: string | undefined;
    let repeat = false;
    const status = (text: DevelopmentStatus) =>
      useDevelopment.setState((s) => ({
        watched: { ...s.watched, [id]: { check: checkNow, status: text } },
      }));
    const clearNotice = () => {
      setNotice(undefined);
      offered = undefined;
    };
    const fail = (error: unknown) => {
      if (signal.aborted) return;
      clearNotice();
      const text = error instanceof Error ? error.message : String(error);
      status({ error: text });
      setNotice({ name: pluginDisplayName(row), error: text });
    };
    async function check() {
      if (!isCurrent(row)) return;
      checkedSinceConnect.current = true;
      try {
        const snapshot = pluginManagement.installedCopy(id);
        if (!snapshot) return;
        status("checking");
        const result = await checkPluginUpdate(row, snapshot, signal);
        if (signal.aborted || !isCurrent(row) || useDevelopment.getState().paused === id) return;
        if (result.status === "up-to-date") {
          clearNotice();
          status("current");
          return;
        }
        const next = result.prepared;
        const action = developmentAction(row, next);
        if (action === "apply") {
          clearNotice();
          await saveDevelopmentUpdate(row, next, signal);
          return;
        }
        status("available");
        if (offered === next.item.revision && !repeat) return;
        repeat = false;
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
            // Another window changed it first. Finish the reload the user asked for.
            if (pluginSnapshot().rows.some((r) => r.id === id && r.pending))
              window.location.reload();
            else fail(error);
          }
        };
        setNotice({
          name: pluginDisplayName(row),
          review: view,
          reload: action === "reload" ? () => void update() : undefined,
        });
      } catch (error) {
        fail(error);
      }
    }
    const trigger = scheduleChecks(check, signal);
    // A manual check shows the offer again, even after its notification was dismissed.
    function checkNow() {
      repeat = true;
      trigger();
    }
    schedule.current = trigger;
    useDevelopment.setState((s) => ({ watched: { ...s.watched, [id]: { check: checkNow } } }));
    window.addEventListener("focus", trigger);
    if (!checkedSinceConnect.current) trigger();
    return () => {
      controller.abort();
      clearNotice();
      useDevelopment.setState((s) => {
        const watched = { ...s.watched };
        delete watched[id];
        return { watched };
      });
      window.removeEventListener("focus", trigger);
      schedule.current = () => {};
    };
  }, [connected, paused, id, row, router]);
  return notice ? <ManagerPart>{(ui) => <ui.Notification notice={notice} />}</ManagerPart> : null;
}

export function useDevelopmentControls(row: Row): DevelopmentControls {
  const watched = useDevelopment((s) => s.watched[row.id]);
  const source = row.development ? pluginManagement.installedCopy(row.id)?.origin : undefined;
  const origin = source?.kind === "environment" ? source : undefined;
  const connected = useEnvironmentConnectedWithConfig(origin?.environmentId ?? null);
  const status = watched?.status;
  const state = (): DevelopmentControls["state"] => {
    if (!row.development) return "off";
    if (row.error && status !== "checking" && status !== "available") return { error: row.error };
    if (!row.enabled) return "paused";
    if (row.pending) return "reload";
    if (!connected) return "disconnected";
    return status ?? "enabled";
  };
  return {
    origin,
    state: state(),
    check: watched?.check,
    async stop() {
      await stopDevelopment(row);
      if (pluginSnapshot().rows.some((r) => r.id === row.id && r.pending)) window.location.reload();
    },
  };
}
