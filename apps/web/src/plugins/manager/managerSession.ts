import { createStore } from "zustand/vanilla";
import type { PluginSurfaceId } from "../views";
import type { ComponentType, ReactNode } from "react";
import { prepareSnapshot, type Prepared } from "../installation/installSource";
import { checkImports } from "../hostImports";
import { readFactory } from "../loader";
import { withTimeout } from "../registry";
import { managerVersion } from "./managerIdentity";
import { managerReleases } from "./managerRelease";
import type { ClientRecord } from "../clientStore";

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
};
export type ManagerUI = {
  Panel: ComponentType<{ manager: ManagerInfo }>;
  SidebarItems: ComponentType<{ manage: () => void }>;
  ViewIcon: ComponentType<{ id: PluginSurfaceId; className?: string }>;
  ViewDialog: ComponentType<{
    title: string;
    html: boolean;
    close: () => void;
    children: ReactNode;
  }>;
  DiffView: ComponentType<{ current: Prepared["snapshot"]; next: Prepared }>;
  SidebarShortcuts: ComponentType<{ items: readonly Shortcut[] }>;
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
  active?: Prepared;
  ui?: ManagerUI;
  builtIn?: boolean;
};
async function start(installation: string, { bundled, modules }: ManagerBuild) {
  const bundle = await prepareSnapshot(bundled);
  managerVersion(bundle);
  const releases = managerReleases(
    installation,
    bundle,
    modules,
    import.meta.env.VITE_PLUGINS_RELEASE,
  );
  const store = createStore<State>(() => ({ record: undefined }));
  try {
    store.setState({ record: await releases.read() });
  } catch (error) {
    store.setState({ failure: message(error) });
  }
  let started = false;
  async function failed(reason: string) {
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
  return {
    store,
    failed,
    async load() {
      if (started || store.getState().failure) return;
      started = true;
      try {
        const { record } = store.getState();
        const active = record ? await releases.select(record) : bundle;
        store.setState({ builtIn: active === bundle });
        const ui = await activate(active, modules);
        store.setState({ active, ui });
      } catch (error) {
        await failed(message(error));
      }
    },
    check: releases.check,
    restore: releases.restore,
    async approve(review: Prepared, record: ClientRecord | undefined) {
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
