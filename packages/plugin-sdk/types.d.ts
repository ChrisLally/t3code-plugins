import type { LucideIconName } from "./lucide-icons.js";
import type * as React from "react";
import type { ComponentType, ReactNode } from "react";

export interface PluginActivateContext {
  readonly React: typeof React;
}

export type PluginActivate = (context: PluginActivateContext) => FrontendPlugin;

export interface PluginContribution<T> {
  /** Unique identifier within its plugin (qualified as `${plugin.id}.${id}`). */
  readonly id: string;
  readonly value: T;
}

export interface PluginContextMenuItem {
  readonly id: string;
  readonly label: string;
  readonly destructive?: boolean;
  readonly disabled?: boolean;
}

// The frontend supplies its native types here. Standalone authors only need React.
interface HostTypes {
  readonly project: unknown;
  readonly menuItem: PluginContextMenuItem;
  readonly accountPage: string;
}

export interface ProjectMenuContributor<Host extends HostTypes = HostTypes> {
  readonly getItems: (group: Host["project"]) => readonly Host["menuItem"][];
  readonly onSelect: (group: Host["project"], actionId: string) => void;
}

export type ProjectMenuContributorComponent<Host extends HostTypes = HostTypes> = ComponentType<{
  readonly onRegister: (contributor: ProjectMenuContributor<Host> | null) => void;
}>;

export interface AccountDialogReplacementProps<Host extends HostTypes = HostTypes> {
  readonly open: boolean;
  readonly initialPage: Host["accountPage"];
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

/** Device-local switches in Appearance -> Interface. Layout changes are opt-in. */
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

export interface PluginRuntimeProps {
  /** The main chat behind any settings or usage modal. Null outside a server thread. */
  readonly activeThread: { readonly environmentId: string; readonly threadId: string } | null;
}

export interface PluginMessageContext {
  readonly environmentId: string;
  readonly threadId: string;
  readonly messageId: string;
  readonly role: "assistant" | "user";
  /** The exact citation for a selection, otherwise the message text. */
  readonly text: string;
}
export interface PluginMessageAction {
  readonly id: string;
  readonly label: string;
  readonly run: (context: PluginMessageContext) => void | Promise<void>;
}

export interface PluginComposerProps {
  readonly environmentId: string;
  readonly threadId: string | null;
  readonly draftId: string | null;
  /** Read the current selection on demand. Null once the control has unmounted. */
  readonly readSelectedText: () => string | null;
  readonly insertTextAtEnd: (text: string) => boolean;
  readonly focus: () => void;
  /** Resolves true if the draft staged at least one file. */
  readonly attachFiles: (files: File[]) => Promise<boolean>;
}

export interface PluginChatHeaderProps {
  readonly environmentId: string;
  readonly threadId: string;
  /** Current provider context, including a real zero when reported. */
  readonly contextTokens: number | null;
  readonly contextLimit: number | null;
  /** Estimated expiry on the environment clock, as an ISO timestamp. */
  readonly promptCacheExpiresAt: string | null;
}

export interface PluginChat {
  /** Present in an active workspace. Open a slash-separated relative path in this thread’s Files panel. */
  readonly openWorkspaceFile?: (relativePath: string) => void;
  readonly environmentId: string;
  readonly threadId: string;
  readonly projectId: string | undefined;
  readonly projectName: string | null;
  readonly workspaceRoot: string | undefined;
}

export type ViewPlace = "panel" | "dialog";
export type PluginViewProps = {
  readonly active: boolean;
  readonly chat: PluginChat | null;
} & ({ readonly place: "dialog"; readonly close: () => void } | { readonly place: "panel" });

/**
 * A Lucide icon name from https://lucide.dev/icons, a component, or an imported PNG or SVG.
 * Use `mask` for a single-color shape that follows the text color, and `src` to keep its colors.
 */
export type PluginViewIcon =
  | LucideIconName
  | ComponentType<{ className?: string; "aria-hidden"?: boolean }>
  | { readonly src: string }
  | { readonly mask: string };

export interface PluginView {
  readonly id: string;
  readonly title: string;
  /** Defaults to the plugin's logo. */
  readonly icon?: PluginViewIcon;
  readonly Component: ComponentType<PluginViewProps>;
  /** Optional, compact content for the thread details card. Users enable this separately. */
  readonly ThreadDetails?: ComponentType<
    Pick<PluginChat, "environmentId" | "threadId" | "workspaceRoot">
  >;
  /** Where the view can open. Leave it out to support both, or list only the places that work. */
  readonly places?: readonly ViewPlace[];
  readonly needsChat: boolean;
  /** Opens the dialog at the larger size HTML plugins use. Needs dialog support. */
  readonly dialogSize?: "wide";
  /** Suggestions for where the view starts. Users can change them. */
  readonly defaults?: {
    readonly panel?: boolean;
    readonly sidebar?: boolean;
    readonly sidebarOpens?: ViewPlace;
  };
}

export interface FrontendPlugin<Host extends HostTypes = HostTypes> {
  readonly id: string;
  /** Optional controls for the running plugin's settings dialog. */
  readonly SettingsPanel?: ComponentType;
  /** Mounted beside the router while enabled. Release subscriptions on unmount. */
  readonly Runtime?: ComponentType<PluginRuntimeProps>;
  readonly contribute?: {
    readonly views?: readonly PluginView[];
    readonly appearanceToggles?: readonly AppearanceToggle[];
    /** Compact controls for server chats, in registration order. */
    readonly messageActions?: readonly PluginMessageAction[];
    readonly selectionMenu?: readonly PluginMessageAction[];
    readonly chatHeader?: readonly PluginContribution<ComponentType<PluginChatHeaderProps>>[];
    readonly composerActions?: readonly PluginContribution<ComponentType<PluginComposerProps>>[];
    readonly composerBanners?: readonly PluginContribution<ComponentType<PluginComposerProps>>[];
    readonly sidebarFooter?: readonly PluginContribution<ComponentType>[];
    readonly projectSettings?: readonly PluginContribution<
      ComponentType<{ readonly group: Host["project"] }>
    >[];
    readonly projectMenu?: readonly PluginContribution<ProjectMenuContributorComponent<Host>>[];
    readonly toolsWrapper?: readonly PluginContribution<
      ComponentType<{ readonly children: ReactNode }>
    >[];
    readonly toolsTabs?: readonly PluginToolsTab[];
  };
  readonly replace?: {
    readonly settingsAccount?: ComponentType<SettingsAccountReplacementProps>;
    readonly accountDialog?: ComponentType<AccountDialogReplacementProps<Host>>;
    readonly toolsMcpPanel?: PluginToolsMcpReplacement;
  };
}
