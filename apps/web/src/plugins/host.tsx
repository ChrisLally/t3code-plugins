import { reportPluginFailure } from "./registry";
import { PluginBoundary } from "./PluginBoundary";
import type { ContextMenuItem } from "@t3tools/contracts/ipc";
import { useRef, useState, type ComponentType, type ReactNode } from "react";

import type { T3ConnectAccountPageUrl } from "~/components/clerk/T3ConnectAccountPages";
import { RenderErrorBoundary } from "~/components/RenderErrorBoundary";
import { useStableCallback } from "~/hooks/useStableCallback";
import { reportClientError } from "~/lib/clientErrorReporting";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { appearanceToggles, useAppearancePreferences } from "./appearance";
import { usePlugins } from "./registry";
import type {
  FrontendPlugin,
  PluginChatHeaderProps,
  PluginMessageContext,
  PluginRuntimeProps,
  ProjectMenuContributor,
  ProjectMenuContributorComponent,
} from "./types";
import { parseQualifiedMenuAction, qualifyContributionId, qualifyMenuItems } from "./validate";

function PluginAppearanceStyles({ plugins }: { plugins: readonly FrontendPlugin[] }) {
  const [values] = useAppearancePreferences();
  return appearanceToggles(plugins).map(({ id, css }) =>
    values[id] === true ? <style key={id}>{css}</style> : null,
  );
}

export function PluginRuntimes({
  activeThread,
  plugins: supplied,
}: PluginRuntimeProps & {
  readonly plugins?: readonly FrontendPlugin[];
}) {
  const plugins = usePlugins(supplied);
  return (
    <>
      <PluginAppearanceStyles plugins={plugins} />
      {plugins.map(({ id, Runtime }) =>
        Runtime ? (
          <PluginBoundary pluginId={id} part="Runtime" key={id} fallback={null}>
            <Runtime activeThread={activeThread} />
          </PluginBoundary>
        ) : null,
      )}
    </>
  );
}

export function PluginMessageActions({
  thread,
  messageId,
  text,
  role,
  selection,
  plugins: supplied,
}: {
  thread: PluginRuntimeProps["activeThread"] | undefined;
  messageId: string;
  text: string;
  role: PluginMessageContext["role"];
  selection?: { valid: () => boolean; dismiss: () => void };
  plugins?: readonly FrontendPlugin[];
}) {
  const plugins = usePlugins(supplied);
  if (!thread || !text?.trim()) return null;
  const slot = selection ? "selectionMenu" : "messageActions";
  return (
    <>
      {plugins.flatMap((plugin) =>
        (plugin.contribute?.[slot] ?? []).map((action) => (
          <button
            type="button"
            key={qualifyContributionId(plugin.id, action.id)}
            className="rounded-md px-1.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            onClick={async () => {
              if (selection && !selection.valid()) {
                selection.dismiss();
                return;
              }
              const context = {
                environmentId: thread.environmentId,
                threadId: thread.threadId,
                messageId,
                text,
                role,
              };
              selection?.dismiss();
              try {
                await action.run(context);
              } catch (error) {
                reportPluginFailure(plugin.id, slot);
                reportClientError("react.error_boundary", error);
              }
            }}
          >
            {action.label}
          </button>
        )),
      )}
    </>
  );
}

export function PluginChatHeader({
  thread,
  usage,
  plugins: supplied,
}: {
  readonly thread: PluginRuntimeProps["activeThread"];
  readonly usage: Omit<PluginChatHeaderProps, "threadId" | "environmentId">;
  readonly plugins?: readonly FrontendPlugin[];
}) {
  const plugins = usePlugins(supplied);
  if (!thread) return null;
  const controls = plugins.flatMap((plugin) =>
    (plugin.contribute?.chatHeader ?? []).map(({ id, value: Contribution }) => (
      <PluginBoundary
        pluginId={plugin.id}
        part="Chat header"
        key={JSON.stringify([
          qualifyContributionId(plugin.id, id),
          thread.environmentId,
          thread.threadId,
        ])}
        fallback={null}
        resetKeys={[Contribution]}
      >
        <Contribution {...thread} {...usage} />
      </PluginBoundary>
    )),
  );
  if (!controls.length) return null;
  return (
    <div className="flex min-w-0 max-w-[40%] items-center gap-1 overflow-x-auto overscroll-x-contain empty:hidden [scrollbar-width:none] [&>*]:shrink-0 [-webkit-app-region:no-drag]">
      {controls}
    </div>
  );
}

export function PluginSidebarFooter({
  plugins: supplied,
}: {
  readonly plugins?: readonly FrontendPlugin[];
}) {
  const plugins = usePlugins(supplied);
  return (
    <>
      {plugins.flatMap((plugin) =>
        (plugin.contribute?.sidebarFooter ?? []).map(({ id, value: Contribution }) => {
          const qualifiedId = qualifyContributionId(plugin.id, id);
          return (
            <PluginBoundary
              pluginId={plugin.id}
              part="Sidebar footer"
              key={qualifiedId}
              fallback={null}
            >
              <Contribution />
            </PluginBoundary>
          );
        }),
      )}
    </>
  );
}

export function PluginProjectSettingsRows({
  group,
  plugins: supplied,
}: {
  readonly group: SidebarProjectSnapshot;
  readonly plugins?: readonly FrontendPlugin[];
}) {
  const plugins = usePlugins(supplied);
  return (
    <>
      {plugins.flatMap((plugin) =>
        (plugin.contribute?.projectSettings ?? []).map(({ id, value: Contribution }) => {
          const qualifiedId = qualifyContributionId(plugin.id, id);
          return (
            <PluginBoundary
              pluginId={plugin.id}
              part="Project settings"
              key={qualifiedId}
              fallback={null}
            >
              <Contribution group={group} />
            </PluginBoundary>
          );
        }),
      )}
    </>
  );
}

export function PluginSettingsAccount({
  Original,
  plugins: supplied,
}: {
  readonly Original: ComponentType;
  readonly plugins?: readonly FrontendPlugin[];
}) {
  const plugins = usePlugins(supplied);
  const owner = plugins.find((plugin) => plugin.replace?.settingsAccount);
  const Replacement = owner?.replace?.settingsAccount;
  if (!Replacement) return <Original />;
  return (
    <RenderErrorBoundary fallback={<Original />}>
      <Replacement Original={Original} />
    </RenderErrorBoundary>
  );
}

export function usePluginAccountDialog(
  open: ((page?: T3ConnectAccountPageUrl) => void) | null,
  portals: ReactNode,
) {
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<T3ConnectAccountPageUrl | null>(null);
  return {
    open:
      open && ready ? (page: T3ConnectAccountPageUrl = "t3-connect") => setSelected(page) : open,
    portals: (
      <>
        {portals}
        <PluginAccountDialog
          open={selected !== null}
          initialPage={selected ?? "t3-connect"}
          onClose={() => setSelected(null)}
          onReadyChange={setReady}
        />
      </>
    ),
  };
}

function PluginAccountDialog({
  open,
  initialPage,
  onClose,
  onReadyChange,
  plugins: supplied,
}: {
  readonly open: boolean;
  readonly initialPage: T3ConnectAccountPageUrl;
  readonly onClose: () => void;
  readonly onReadyChange: (ready: boolean) => void;
  readonly plugins?: readonly FrontendPlugin[];
}) {
  const plugins = usePlugins(supplied);
  const owner = plugins.find((plugin) => plugin.replace?.accountDialog);
  const Dialog = owner?.replace?.accountDialog;
  if (!owner || !Dialog) return null;
  return (
    <PluginBoundary
      pluginId={owner.id}
      part="Account dialog"
      resetKeys={[open, initialPage]}
      fallback={null}
    >
      <Dialog
        open={open}
        initialPage={initialPage}
        onClose={onClose}
        onReadyChange={onReadyChange}
      />
    </PluginBoundary>
  );
}

interface RegisteredMenuEntry {
  readonly pluginId: string;
  readonly contributor: ProjectMenuContributor;
}

function ProjectMenuBridge({
  qualifiedId,
  pluginId,
  Contributor,
  entriesRef,
}: {
  readonly qualifiedId: string;
  readonly pluginId: string;
  readonly Contributor: ProjectMenuContributorComponent;
  readonly entriesRef: { current: Map<string, RegisteredMenuEntry> };
}) {
  const onRegister = useStableCallback((contributor: ProjectMenuContributor | null) => {
    if (contributor) {
      entriesRef.current.set(qualifiedId, { pluginId, contributor });
    } else {
      entriesRef.current.delete(qualifiedId);
    }
  });
  return <Contributor onRegister={onRegister} />;
}

/**
 * Mounts headless contributor components (each isolated in its own error boundary) and exposes
 * click-time menu building and owner-only action dispatch.
 */
export function usePluginProjectContextMenu(supplied?: readonly FrontendPlugin[]): {
  readonly bridges: ReactNode;
  readonly getItems: (group: SidebarProjectSnapshot) => ContextMenuItem[];
  readonly dispatch: (group: SidebarProjectSnapshot, actionId: string | null) => boolean;
} {
  const plugins = usePlugins(supplied);
  const entriesRef = useRef(new Map<string, RegisteredMenuEntry>());

  const orderedIds: string[] = [];
  const bridges = plugins.flatMap((plugin) =>
    (plugin.contribute?.projectMenu ?? []).map(({ id, value: Contributor }) => {
      const qualifiedId = qualifyContributionId(plugin.id, id);
      orderedIds.push(qualifiedId);
      return (
        <PluginBoundary pluginId={plugin.id} part="Project menu" key={qualifiedId} fallback={null}>
          <ProjectMenuBridge
            qualifiedId={qualifiedId}
            pluginId={plugin.id}
            Contributor={Contributor}
            entriesRef={entriesRef}
          />
        </PluginBoundary>
      );
    }),
  );

  const getItems = (group: SidebarProjectSnapshot): ContextMenuItem[] => {
    const items: ContextMenuItem[] = [];
    for (const qualifiedId of orderedIds) {
      const entry = entriesRef.current.get(qualifiedId);
      if (!entry) continue;
      try {
        const contributed = entry.contributor.getItems(group);
        if (contributed.length > 0) {
          items.push(...qualifyMenuItems(entry.pluginId, contributed));
        }
      } catch (error) {
        reportPluginFailure(entry.pluginId, "Project menu");
        reportClientError("react.error_boundary", error);
      }
    }
    return items;
  };

  const dispatch = (group: SidebarProjectSnapshot, actionId: string | null): boolean => {
    const parsed = parseQualifiedMenuAction(actionId);
    if (!parsed) return false;
    let dispatched = false;
    for (const qualifiedId of orderedIds) {
      const entry = entriesRef.current.get(qualifiedId);
      if (!entry || entry.pluginId !== parsed.pluginId) continue;
      try {
        entry.contributor.onSelect(group, parsed.localId);
        dispatched = true;
      } catch (error) {
        reportPluginFailure(entry.pluginId, "Project menu");
        reportClientError("react.error_boundary", error);
      }
    }
    return dispatched;
  };

  return { bridges, getItems, dispatch };
}
