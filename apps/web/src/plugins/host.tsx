import type { ContextMenuItem } from "@t3tools/contracts/ipc";
import { Component, Suspense, useRef, useState, type ComponentType, type ReactNode } from "react";

import type { T3ConnectAccountPageUrl } from "~/components/clerk/T3ConnectAccountPages";
import { RenderErrorBoundary } from "~/components/RenderErrorBoundary";
import { StandalonePage } from "~/components/ui/standalone-page";
import { useStableCallback } from "~/hooks/useStableCallback";
import { reportClientError } from "~/lib/clientErrorReporting";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { usePlugins } from "./registry";
import type {
  FrontendPlugin,
  ProjectMenuContributor,
  ProjectMenuContributorComponent,
} from "./types";
import { parseQualifiedMenuAction, qualifyContributionId, qualifyMenuItems } from "./validate";

/**
 * Error boundary for wrapper providers: if a plugin's Provider throws during render,
 * pass `fallbackChildren` straight through so T3's router and core UI stay mounted.
 */
export class PassthroughErrorBoundary extends Component<
  {
    readonly children: ReactNode;
    readonly fallbackChildren: ReactNode;
  },
  { readonly failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    reportClientError("react.error_boundary", error);
  }

  override render() {
    return this.state.failed ? this.props.fallbackChildren : this.props.children;
  }
}

export function PluginProviders({
  plugins: supplied,
  children,
}: {
  readonly plugins?: readonly FrontendPlugin[];
  readonly children: ReactNode;
}) {
  const plugins = usePlugins(supplied);
  return plugins.reduceRight<ReactNode>((acc, plugin) => {
    const Provider = plugin.Provider;
    if (!Provider) return acc;
    return (
      <PassthroughErrorBoundary key={plugin.id} fallbackChildren={acc}>
        <Provider>{acc}</Provider>
      </PassthroughErrorBoundary>
    );
  }, children);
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
            <RenderErrorBoundary key={qualifiedId} fallback={null}>
              <Contribution />
            </RenderErrorBoundary>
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
            <RenderErrorBoundary key={qualifiedId} fallback={null}>
              <Contribution group={group} />
            </RenderErrorBoundary>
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
  if (!Dialog) return null;
  return (
    <RenderErrorBoundary resetKeys={[open, initialPage]} fallback={null}>
      <Dialog
        open={open}
        initialPage={initialPage}
        onClose={onClose}
        onReadyChange={onReadyChange}
      />
    </RenderErrorBoundary>
  );
}

export function PluginDeviceApprovalPage({
  plugins: supplied,
}: {
  readonly plugins?: readonly FrontendPlugin[];
}) {
  const plugins = usePlugins(supplied);
  const owner = plugins.find((plugin) => plugin.replace?.deviceApprovalPage);
  const Page = owner?.replace?.deviceApprovalPage;
  if (!Page) {
    return (
      <StandalonePage>
        <h1 className="text-xl font-semibold">Device approval unavailable</h1>
        <p className="mt-4 text-sm text-muted-foreground">
          No plugin in this build handles device approval requests.
        </p>
      </StandalonePage>
    );
  }
  return (
    <RenderErrorBoundary
      fallback={
        <StandalonePage>
          <h1 className="text-xl font-semibold">Device approval unavailable</h1>
          <p role="alert" className="mt-4 text-sm text-muted-foreground">
            Could not load the device approval page. Reload or retry from the desktop app.
          </p>
        </StandalonePage>
      }
    >
      <Suspense fallback={null}>
        <Page />
      </Suspense>
    </RenderErrorBoundary>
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
        <RenderErrorBoundary key={qualifiedId} fallback={null}>
          <ProjectMenuBridge
            qualifiedId={qualifiedId}
            pluginId={plugin.id}
            Contributor={Contributor}
            entriesRef={entriesRef}
          />
        </RenderErrorBoundary>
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
        reportClientError("react.error_boundary", error);
      }
    }
    return dispatched;
  };

  return { bridges, getItems, dispatch };
}
