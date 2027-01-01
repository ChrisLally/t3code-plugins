import type { ContextMenuItem } from "@t3tools/contracts/ipc";
import type * as SDK from "../../../../packages/plugin-sdk/types";
import type { T3ConnectAccountPageUrl } from "~/components/clerk/T3ConnectAccountPages";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";

export type {
  AppearanceToggle,
  EligibilityComponent,
  PluginActivateContext,
  PluginChatHeaderProps,
  PluginMessageContext,
  PluginMessageAction,
  PluginContribution,
  PluginRuntimeProps,
  PluginSidebarAction,
  PluginSidebarDialogProps,
  PluginSurfaceOption,
  PluginSurfaceProps,
  PluginToolsMcpReplacement,
  PluginToolsTab,
  SettingsAccountReplacementProps,
  ToolsMcpPanelProps,
  ToolsTabRenderProps,
} from "../../../../packages/plugin-sdk/types";

interface T3Host {
  project: SidebarProjectSnapshot;
  menuItem: ContextMenuItem;
  accountPage: T3ConnectAccountPageUrl;
}

export type ProjectMenuContributor = SDK.ProjectMenuContributor<T3Host>;
export type ProjectMenuContributorComponent = SDK.ProjectMenuContributorComponent<T3Host>;
export type AccountDialogReplacementProps = SDK.AccountDialogReplacementProps<T3Host>;

export interface FrontendPlugin extends SDK.FrontendPlugin<T3Host> {
  readonly htmlSurface?: {
    title: string;
    html: string;
    connect: readonly string[];
    revision: string;
  };
}
