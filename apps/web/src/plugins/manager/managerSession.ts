import { createStore } from "zustand/vanilla";
import type { PluginSurfaceId } from "../views";
import type { ComponentType, ReactNode } from "react";
import { prepareSnapshot, type Prepared } from "../installation/installSource";
import { checkImports } from "../hostImports";
import { readFactory } from "../loader";
import { withTimeout } from "../registry";
import { managerVersion } from "./managerIdentity";
import { managerDevelopments, managerReleases } from "./managerRelease";
import type { ClientRecord } from "../clientStore";
import type { DevelopmentControls } from "./developmentTypes";

type ManagerBuild = typeof import("virtual:plugin-manager");

export function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export type ViewAction = { id: PluginSurfaceId; title: string; onClick: () => void };
export type Shortcut = ViewAction & { disabled: boolean };
export type DevelopmentNotice = { name: string } & (
  | { error: string }
  | { review: () => void; reload?: (() => void) | undefined }
);
export type ManagerInfo = {
  /** The running copy. */
  active: Prepared;
  version: string;
  description: string;
  source: string;
  builtIn: boolean;
  task: "checking" | "restoring" | "approving" | undefined;
  staged: boolean;
  check: () => void;
  reviewChecked: () => void;
  dismiss: () => void;
  notice: string;
  error: string;
  review: ReactNode;
  recovery: ReactNode;
  development: DevelopmentControls;
};
export type ManagerUI = {
  Panel: ComponentType<{ manager: ManagerInfo }>;
  /** `entry` is the sidebar entry that was right-clicked. */
  SidebarItems: ComponentType<{ manage: () => void; entry?: string | undefined }>;
  ViewIcon: ComponentType<{ id: PluginSurfaceId; className?: string }>;
  ViewDialog: ComponentType<{
    title: string;
    html: boolean;
    close: () => void;
    children: ReactNode;
  }>;
  DiffView: ComponentType<{ current: Prepared["snapshot"]; next: Prepared }>;
  SidebarShortcuts: ComponentType<{
    items: readonly Shortcut[];
    /** Puts a shortcut where the target shortcut is now. */
    move: (id: string, target: string) => void;
  }>;
  PanelItems: ComponentType<{ items: readonly ViewAction[]; place: "menu" | "launcher" }>;
  Appearance: ComponentType;
  Notification: ComponentType<{
    notice: DevelopmentNotice;
  }>;
};
const parts = [
  "Panel",
  "SidebarItems",
  "ViewIcon",
  "ViewDialog",
  "DiffView",
  "SidebarShortcuts",
  "PanelItems",
  "Appearance",
  "Notification",
] as const satisfies readonly (keyof ManagerUI)[];
async function activate(active: Prepared, modules: ManagerBuild["modules"]) {
  if (!checkImports(active.item, active.snapshot.code, modules))
    throw Error("Missing Plugin Manager imports.");
  const factory = await withTimeout("Plugin Manager", (signal) =>
    readFactory(active.snapshot.code, signal),
  );
  if (typeof factory !== "function") throw Error("Invalid Plugin Manager entry.");
  const ui: ManagerUI = factory({ modules });
  if (parts.some((part) => typeof ui?.[part] !== "function"))
    throw Error("Invalid Plugin Manager components.");
  return ui;
}

type State = {
  record?: ClientRecord | undefined;
  failure?: string;
  staged?: boolean;
  active?: Prepared | undefined;
  ui?: ManagerUI | undefined;
  builtIn?: boolean;
  /** The saved development copy. It is running unless developmentFailure is set. */
  development?: ClientRecord | undefined;
  developmentFailure?: string;
  surfacesReady?: boolean;
  panelReady?: boolean;
};

type Surface = "surfacesReady" | "panelReady";

async function start(installation: string, { bundled, modules }: ManagerBuild) {
  const bundle = await prepareSnapshot(bundled);
  managerVersion(bundle);
  const releases = managerReleases(
    installation,
    bundle,
    modules,
    import.meta.env.VITE_PLUGINS_RELEASE,
  );
  const developments = managerDevelopments(
    installation,
    modules,
    import.meta.env.VITE_PLUGINS_RELEASE,
  );
  const store = createStore<State>(() => ({ record: undefined }));
  try {
    store.setState({ record: await releases.read(), development: await developments.read() });
  } catch (error) {
    store.setState({ failure: message(error) });
  }
  let started = false;
  async function originalFailed(reason: string) {
    const { record, builtIn, staged, failure } = store.getState();
    if (failure) return;
    store.setState({ failure: reason });
    if (record && !record.failed && !builtIn && !staged) {
      try {
        await releases.quarantine(record, reason);
        store.setState({ record: { ...record, failed: reason } });
      } catch (error) {
        store.setState({ failure: reason + " Could not save failure: " + message(error) });
      }
    }
  }
  async function loadOriginal() {
    try {
      const { record } = store.getState();
      const active = record ? await releases.select(record) : bundle;
      store.setState({ builtIn: active === bundle });
      const ui = await activate(active, modules);
      store.setState({ active, ui });
    } catch (error) {
      await originalFailed(message(error));
    }
  }
  async function developmentFailed(reason: string, executed?: ClientRecord) {
    // Unmount the broken UI first. Its other mounts may still report the same failure.
    store.setState({ developmentFailure: reason, active: undefined, ui: undefined });
    if (executed) {
      try {
        await developments.fail(executed, reason);
      } catch (error) {
        store.setState({
          developmentFailure: reason + " Could not save failure: " + message(error),
        });
      }
    }
    await loadOriginal();
  }
  // One window starts at a time, so another window's start in progress never looks interrupted.
  const exclusive = (action: () => Promise<void>) =>
    navigator.locks.request(
      "t3code:plugins:manager-development:" + installation,
      { signal: AbortSignal.timeout(15_000) },
      action,
    );
  const startFailure = (error: unknown) =>
    error instanceof DOMException && error.name === "TimeoutError"
      ? "Another window is still starting this build. Reload to retry."
      : message(error);
  // The manager can activate before any surfaces exist. Guard each group when it
  // first mounts, including Settings, which may be opened much later.
  function renderGroup() {
    return { mounts: new Set<symbol>(), ...Promise.withResolvers<void>() };
  }
  type Group = ReturnType<typeof renderGroup>;
  const pending = new Map<Surface, Group>();
  function finish(surface: Surface, id: symbol, rendered: boolean) {
    const group = pending.get(surface);
    if (!group?.mounts.delete(id) || group.mounts.size) return;
    pending.delete(surface);
    // If the last mount left before committing, guard the next opening too.
    if (!rendered) store.setState({ [surface]: false });
    group.resolve();
  }
  function mount(surface: Surface, id: symbol) {
    const { development, developmentFailure } = store.getState();
    if (!development || developmentFailure) return;
    const group = pending.get(surface);
    if (group) {
      group.mounts.add(id);
    } else if (!store.getState()[surface]) {
      const next = renderGroup();
      next.mounts.add(id);
      pending.set(surface, next);
      void guard(surface, next, development);
    }
    return () => finish(surface, id, false);
  }
  async function guard(surface: Surface, group: Group, development: ClientRecord) {
    try {
      await exclusive(async () => {
        if (!group.mounts.size || store.getState().developmentFailure) return;
        const show = async () => {
          if (!group.mounts.size) return;
          store.setState({ [surface]: true });
          await group.promise;
          // Error-boundary cleanup also unmounts the group. Leave its failure marker intact.
          const failure = store.getState().developmentFailure;
          if (failure) throw Error(failure);
        };
        const saved = await developments.read();
        if (!saved || !developments.same(saved, development)) return show();
        await developments.select(saved);
        await developments.attempt(saved, show);
      });
    } catch (error) {
      if (!store.getState().developmentFailure) await developmentFailed(startFailure(error));
    }
  }
  async function loadDevelopment() {
    let executed: ClientRecord | undefined;
    try {
      await exclusive(async () => {
        const development = await developments.read();
        store.setState({ development });
        if (!development) return;
        const active = await developments.select(development);
        await developments.attempt(development, async () => {
          executed = development;
          const ui = await activate(active, modules);
          store.setState({ builtIn: false, active, ui });
        });
      });
    } catch (error) {
      // A render failure during the start has already switched to the original manager.
      if (store.getState().developmentFailure) return;
      await developmentFailed(startFailure(error), executed);
      return;
    }
    if (!store.getState().development) await loadOriginal();
  }
  return {
    store,
    developments,
    mount,
    rendered(surface: Surface, id: symbol) {
      finish(surface, id, true);
    },
    /** Ignores reports from a UI that is no longer in use. */
    async failed(reason: string, ui: ManagerUI) {
      const state = store.getState();
      if (state.ui !== ui) return;
      if (state.development && !state.developmentFailure)
        await developmentFailed(reason, state.development);
      else await originalFailed(reason);
    },
    async load() {
      if (started || store.getState().failure) return;
      started = true;
      if (store.getState().development) await loadDevelopment();
      else await loadOriginal();
    },
    check: releases.check,
    restore: releases.restore,
    async approve(review: Prepared, record: ClientRecord | undefined) {
      const { development, failure } = store.getState();
      if (failure) throw Error("Plugin Manager stopped working. Reload the frontend first.");
      // Another window may have turned development mode on.
      if (development || (await developments.read()))
        throw Error("Turn off development mode before updating Plugin Manager.");
      const saved = await releases.approve(review, record);
      store.setState({ record: saved, staged: true });
    },
  };
}
// Closing Settings must not activate a staged update. Both mounts share one session.
const sessions = new Map<string, ReturnType<typeof start>>();
export function managerSession(installation: string, build: ManagerBuild) {
  let session = sessions.get(installation);
  if (!session) {
    session = start(installation, build);
    sessions.set(installation, session);
  }
  return session;
}
