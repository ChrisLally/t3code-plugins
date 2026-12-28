import type { ContextMenuItem } from "@t3tools/contracts/ipc";
import type { ComponentType, ReactNode } from "react";
import type { T3ConnectAccountPageUrl } from "~/components/clerk/T3ConnectAccountPages";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";

export interface PluginContribution<T> {
  /** Unique identifier within its plugin (qualified as `${plugin.id}.${id}`). */
  readonly id: string;
  readonly value: T;
}

export interface ProjectMenuContributor {
  readonly getItems: (group: SidebarProjectSnapshot) => readonly ContextMenuItem[];
  readonly onSelect: (group: SidebarProjectSnapshot, actionId: string) => void;
}

export type ProjectMenuContributorComponent = ComponentType<{
  readonly onRegister: (contributor: ProjectMenuContributor | null) => void;
}>;

export interface AccountDialogReplacementProps {
  readonly open: boolean;
  readonly initialPage: T3ConnectAccountPageUrl;
  readonly onClose: () => void;
  readonly onReadyChange: (ready: boolean) => void;
}

export interface SettingsAccountReplacementProps {
  readonly Original: ComponentType;
}

export type EligibilityComponent = ComponentType<{
  readonly onChange: (eligible: boolean) => void;
}>;

export interface ToolsMcpPanelProps {
  readonly Original: ComponentType<{ readonly showScope?: boolean }>;
  readonly hash: string;
  readonly hasTabs: boolean;
  readonly navigateTab: (hash: string, state?: unknown) => void;
}

export interface PluginToolsMcpReplacement {
  readonly Component: ComponentType<ToolsMcpPanelProps>;
  /** First hash segments reserved by this replacement (e.g. ["servers"]). */
  readonly hashSegments?: readonly string[];
  /** Validates a full hash (without leading `#`) owned by this replacement. */
  readonly matchesHash?: (hash: string) => boolean;
  /** Reactive eligibility reporter component; when omitted, always eligible. */
  readonly Eligibility?: EligibilityComponent;
}

export interface ToolsTabRenderProps {
  readonly hash: string;
  readonly navigateTab: (hash: string, state?: unknown) => void;
}

export interface PluginToolsTab {
  /** Unique identifier within its plugin (qualified as `${plugin.id}.${id}`). */
  readonly id: string;
  readonly label: string;
  /** Single first hash segment owned by this tab (e.g. "skills", "apps", "accounts"). */
  readonly hashSegment: string;
  /** "primary" renders beside MCP servers; "plugin" renders after the divider. */
  readonly group?: "primary" | "plugin";
  /** Validates a full hash (without leading `#`). Defaults to exact match on `hashSegment`. */
  readonly matchesHash?: (hash: string) => boolean;
  /** Reactive visibility reporter component; when omitted, always visible. */
  readonly Eligibility?: EligibilityComponent;
  /** Optional header above the tab bar (defaults to T3's SettingsScopeSentence). */
  readonly Header?: ComponentType;
  readonly Component: ComponentType<ToolsTabRenderProps>;
}

/** Device-local switches in Appearance → Interface. Layout changes are opt-in. */
export interface AppearanceToggle {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly searchTerms?: readonly string[];
  /** Shared conflict key for plugins targeting the same layout behavior. */
  readonly layout: string;
  /** Mounted only while this toggle and the contributing plugin are enabled. */
  readonly css: string;
}

export interface PluginSurfaceProps {
  readonly active: boolean;
  readonly environmentId: string;
  readonly threadId: string;
  readonly projectId: string | undefined;
  readonly projectName: string | null;
  readonly workspaceRoot: string | undefined;
}

export interface FrontendPlugin {
  readonly htmlSurface?: {
    title: string;
    html: string;
    connect: readonly string[];
    revision: string;
  };
  readonly id: string;
  /** Optional controls for the running plugin's settings dialog. */
  readonly SettingsPanel?: ComponentType;
  /** Mounted beside the router while enabled. Release subscriptions on unmount. */
  readonly Runtime?: ComponentType;
  readonly contribute?: {
    /** One workspace-aware tab per plugin and thread. */
    readonly surface?: {
      readonly title: string;
      readonly Component: ComponentType<PluginSurfaceProps>;
    };
    readonly appearanceToggles?: readonly AppearanceToggle[];
    readonly sidebarFooter?: readonly PluginContribution<ComponentType>[];
    readonly projectSettings?: readonly PluginContribution<
      ComponentType<{ readonly group: SidebarProjectSnapshot }>
    >[];
    readonly projectMenu?: readonly PluginContribution<ProjectMenuContributorComponent>[];
    readonly toolsWrapper?: readonly PluginContribution<
      ComponentType<{ readonly children: ReactNode }>
    >[];
    readonly toolsTabs?: readonly PluginToolsTab[];
  };
  readonly replace?: {
    readonly settingsAccount?: ComponentType<SettingsAccountReplacementProps>;
    readonly accountDialog?: ComponentType<AccountDialogReplacementProps>;
    readonly toolsMcpPanel?: PluginToolsMcpReplacement;
  };
}
