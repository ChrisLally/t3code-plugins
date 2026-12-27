// oxlint-disable effecttsgo/node-builtin-import -- Resolve source aliases relative to the Vite config.
import * as NodePath from "node:path";
import { searchForWorkspaceRoot } from "vite-plus";
import type { Plugin } from "vite-plus";

// Keep this list independent of installed plugins. Only the listed ~/components/ui/
// exports are supported UI imports. Other dependencies follow the current T3 build.
export const pluginHostImports = new Map<string, string[]>([
  ["@base-ui/react/menu", ["Menu"]],
  ["@base-ui/react/radio", ["Radio"]],
  ["@base-ui/react/tabs", ["Tabs"]],
  ["@clerk/react", ["useAuth", "useClerk"]],
  ["@effect/atom-react", ["RegistryContext", "useAtomMount", "useAtomRefresh", "useAtomValue"]],
  ["@t3tools/client-runtime/connection", ["ConnectionTransientError"]],
  ["@t3tools/client-runtime/environment", ["scopeProjectRef", "scopeThreadRef"]],
  ["@t3tools/client-runtime/providerSkills", ["resolveProviderSkillSourceKind"]],
  ["@t3tools/client-runtime/rpc", ["EnvironmentRpcUnavailableError", "isLostTransportCause"]],
  ["@t3tools/client-runtime/state/server", ["writeAgentMcpServerOff"]],
  ["@t3tools/client-runtime/state/shared-settings", ["T3_TOOLS_TITLE", "alwaysAllowedCount"]],
  [
    "@t3tools/client-runtime/tools-settings",
    [
      "ALL_AGENTS",
      "GATEWAY_OFF_MESSAGES",
      "MCP_SERVER_GROUP_LABELS",
      "agentMcpServerList",
      "classifyMcpServerGroup",
      "configOf",
      "formatAgentSourcesCompact",
      "formatAgentSourcesDetail",
      "gatewayOffImpact",
      "groupMcpServers",
      "isAgentMcpServerInT3",
      "mcpFailureKey",
      "mcpFailureSettingPath",
      "mcpFailureSource",
      "mcpFailuresInScope",
      "mcpServerNote",
      "offersMcpSignIn",
      "projectCheckouts",
      "projectMcpServerConfigs",
      "saveMcpServerPatch",
    ],
  ],
  [
    "@tanstack/react-router",
    ["Link", "lazyRouteComponent", "useBlocker", "useLocation", "useNavigate", "useRouter"],
  ],
  ["@t3tools/contracts/agentTools", ["mcpServerTransportSummary", "suggestMcpServerName"]],
  ["@t3tools/contracts/auth", ["AuthSettingsWriteScope", "AuthFilesystemWriteScope"]],
  ["@t3tools/contracts/baseSchemas", ["ProjectId"]],
  [
    "@t3tools/contracts/environment",
    ["repositoryGroupingDisplayNameOf", "repositoryGroupingKeyOf"],
  ],
  ["@t3tools/contracts/managedPolicy", ["isManagedSettingPath"]],
  ["@t3tools/contracts/server", ["resolveEnvironmentMachineKind"]],
  ["@t3tools/contracts/settings", ["codexMcpToolApprovalKey"]],
  ["@t3tools/shared/agentTools", ["isAgentMcpServerOff", "isSkillDisabled"]],
  ["@t3tools/shared/markdownFrontmatter", ["maskMarkdownFrontmatter"]],
  [
    "@t3tools/shared/path",
    [
      "isHostPath",
      "normalizeProjectPathForComparison",
      "resolveWorkspaceFilePath",
      "workspaceRelativeFilePath",
      "foldSearchText",
    ],
  ],
  ["effect/Cause", ["squash"]],
  [
    "effect/Effect",
    [
      "all",
      "catchCause",
      "catchIf",
      "fail",
      "flatMap",
      "forEach",
      "gen",
      "map",
      "promise",
      "provide",
      "provideService",
      "provideServiceEffect",
      "result",
      "retry",
      "runPromiseExit",
      "scoped",
      "suspend",
      "timeout",
    ],
  ],
  ["effect/Exit", ["isFailure"]],
  ["effect/Match", ["exhaustive", "value", "when", "whenOr"]],
  ["effect/Option", ["isNone", "isSome"]],
  ["effect/Result", ["isFailure"]],
  ["effect/Schedule", ["spaced"]],
  [
    "effect/Schema",
    [
      "Array",
      "Boolean",
      "Int",
      "Json",
      "JsonObject",
      "Literal",
      "Literals",
      "NonEmptyArray",
      "NonEmptyString",
      "NullOr",
      "Number",
      "Record",
      "String",
      "Struct",
      "Union",
      "Unknown",
      "decodeOption",
      "decodeUnknownExit",
      "decodeUnknownOption",
      "decodeUnknownResult",
      "decodeUnknownSync",
      "fromJsonString",
      "is",
      "isMaxLength",
      "isMinLength",
      "isPattern",
      "isTrimmed",
      "isUnique",
      "optional",
      "optionalKey",
      "toEncoded",
    ],
  ],
  ["effect/ai/McpClient", ["Transport", "http", "make"]],
  ["effect/ai/McpProtocol", ["v2025_03_26", "v2025_06_18", "v2025_11_25"]],
  [
    "effect/ai/McpSchema",
    [
      "ElicitAcceptResult",
      "ElicitDeclineResult",
      "ElicitRequestFormParams",
      "ElicitationBoolean",
      "ElicitationNumber",
      "ElicitationString",
      "LegacyTitledEnum",
      "UntitledMultiSelectEnum",
      "UntitledSingleSelectEnum",
      "optional",
    ],
  ],
  ["effect/http/FetchHttpClient", ["RequestInit", "layer"]],
  ["effect/http/HttpClient", ["TracerDisabledWhen", "TracerPropagationEnabled"]],
  ["effect/reactivity/AsyncResult", ["isSuccess"]],
  ["effect/reactivity/Atom", ["family", "keepAlive", "make", "setIdleTTL", "withLabel"]],
  ["effect/reactivity/AtomRegistry", ["getResult"]],
  ["gt-react", ["T", "useGT", "useMessages"]],
  ["~/cloud/publicConfig", ["hasCloudPublicConfig"]],
  ["~/components/AppRouteModal", ["AppRouteModalClose"]],
  ["~/components/EnvironmentMachineIcon", ["EnvironmentMachineIcon"]],
  ["~/components/Icons", ["AppleIcon", "GitHubIcon", "GoogleIcon"]],
  ["~/components/McpServerIcon", ["McpServerIcon"]],
  ["~/components/ProjectFavicon", ["ProjectFavicon", "ProjectIconGlyph"]],
  ["~/components/RelativeTime", ["RelativeTime"]],
  ["~/components/RenderErrorBoundary", ["RenderErrorBoundary"]],
  ["~/components/T3Wordmark", ["T3Wordmark"]],
  [
    "~/components/WorkspaceBreadcrumb",
    [
      "WorkspaceBreadcrumb",
      "WorkspaceBreadcrumbItem",
      "WorkspaceBreadcrumbSeparator",
      "WorkspaceBreadcrumbText",
    ],
  ],
  ["~/components/chat/McpSignInAction", ["McpSessionSignIn"]],
  ["~/components/chat/McpSignInDialog", ["useMcpSignInDialog"]],
  ["~/components/chat/ProviderInstanceIcon", ["ProviderInstanceIcon"]],
  ["~/components/chat/markdownRenderer", ["createMarkdownRenderer"]],
  [
    "~/components/chat/useProviderWorkspaceSnapshotRefresh",
    ["useProviderWorkspaceSnapshotRefresh"],
  ],
  ["~/components/clerk/T3ConnectAccountPages", ["T3_CONNECT_ACCOUNT_PAGES"]],
  ["~/components/clerk/clerkLoadFailure", ["useClerkLoadFailed"]],
  ["~/components/clerk/useT3ConnectAuthPrompt", ["useT3ConnectAuthPrompt"]],
  [
    "~/components/files/fileSaveSessions",
    ["changeFileSaveSession", "dropFileDraft", "saveOverChangedFile", "useFileSaveSession"],
  ],
  [
    "~/components/files/projectFilesQueryState",
    [
      "getProjectFileContents",
      "optimisticFileAtom",
      "setProjectFileQueryData",
      "useProjectFileQuery",
    ],
  ],
  ["~/components/mcp/logos/claude.png", ["default"]],
  ["~/components/mcp/logos/muse.png", ["default"]],
  ["~/components/mcp/mcpApps", ["MCP_APPS"]],
  ["~/components/settings/FoldedSettingsSection", ["FoldedSettingsSection"]],
  ["~/components/settings/McpServerDialog", ["useMcpServerDialog"]],
  ["~/components/settings/RedactedSensitiveText", ["RedactedSensitiveText"]],
  ["~/components/settings/SettingsGroup", ["SettingsGroup"]],
  ["~/components/settings/SettingsScopeContext", ["useSettingsScope"]],
  ["~/components/settings/SettingsScopeSentence", ["EnvironmentScopeMenu"]],
  [
    "~/components/settings/ToolsSettingsPanel",
    [
      "AgentIcons",
      "AgentOption",
      "EditControl",
      "McpServerNoteBadge",
      "McpServerTitle",
      "RemoveMcpServer",
      "ServerAddressText",
    ],
  ],
  [
    "~/components/settings/settingsLayout",
    ["SettingsPageContainer", "SettingsRow", "SettingsSection"],
  ],
  [
    "~/components/settings/settingsScopeAxis",
    ["countProjectDisplayNames", "selectProjectAxis", "settingsScopeEnvironmentLabel"],
  ],
  [
    "~/components/ui/alert-dialog",
    [
      "AlertDialog",
      "AlertDialogClose",
      "AlertDialogDescription",
      "AlertDialogFooter",
      "AlertDialogHeader",
      "AlertDialogPopup",
      "AlertDialogTitle",
    ],
  ],
  ["~/components/ui/badge", ["Badge"]],
  ["~/components/ui/button", ["Button", "InlineButton"]],
  ["~/components/ui/checkbox", ["Checkbox"]],
  [
    "~/components/ui/combobox",
    [
      "Combobox",
      "ComboboxEmpty",
      "ComboboxItem",
      "ComboboxList",
      "ComboboxPopup",
      "ComboboxSearchInput",
      "ComboboxTrigger",
    ],
  ],
  [
    "~/components/ui/dialog",
    [
      "Dialog",
      "DialogClose",
      "DialogDescription",
      "DialogFooter",
      "DialogHeader",
      "DialogPanel",
      "DialogPopup",
      "DialogTitle",
    ],
  ],
  ["~/components/ui/input", ["Input"]],
  ["~/components/ui/input-group", ["InputGroup", "InputGroupAddon", "InputGroupInput"]],
  ["~/components/ui/label", ["Label"]],
  [
    "~/components/ui/menu",
    [
      "Menu",
      "MenuGroup",
      "MenuGroupLabel",
      "MenuItem",
      "MenuPopup",
      "MenuSeparator",
      "MenuSub",
      "MenuSubPopup",
      "MenuTrigger",
    ],
  ],
  ["~/components/ui/radio-group", ["RadioGroup"]],
  ["~/components/ui/refresh-icon", ["RefreshIcon"]],
  [
    "~/components/ui/select",
    [
      "Select",
      "SelectButton",
      "SelectContent",
      "SelectItem",
      "SelectPopup",
      "SelectTrigger",
      "SelectValue",
    ],
  ],
  ["~/components/ui/shared-tooltip", ["SharedTooltipTrigger"]],
  ["~/components/ui/sidebar", ["SidebarMenu", "SidebarMenuButton", "SidebarMenuItem"]],
  ["~/components/ui/skeleton", ["Skeleton"]],
  ["~/components/ui/spinner", ["Spinner"]],
  ["~/components/ui/standalone-page", ["StandalonePage"]],
  ["~/components/ui/switch", ["Switch"]],
  ["~/components/ui/textarea", ["Textarea"]],
  ["~/components/ui/toast", ["stackedThreadToast", "toastManager"]],
  ["~/components/ui/toggle-group", ["Toggle", "ToggleGroup", "ToggleGroupItem"]],
  ["~/components/ui/tooltip", ["Tooltip", "TooltipPopup", "TooltipTrigger"]],
  ["~/composerDraftStore", ["useComposerDraftStore"]],
  ["~/editorPreferences", ["useOpenInPreferredEditor"]],
  ["~/hooks/useHandleNewThread", ["useHandleNewThread"]],
  ["~/hooks/useLocalStorage", ["useLocalStorage"]],
  ["~/hooks/useSettings", ["useClientSettings"]],
  ["~/hooks/useStableCallback", ["useStableCallback"]],
  ["~/hooks/useTheme", ["useTheme"]],
  ["~/lib/clientErrorReporting", ["reportClientError"]],
  ["~/lib/sideChatPane", ["resolveThreadOpenRoute"]],
  ["~/lib/utils", ["cn", "randomUUID"]],
  ["~/localApi", ["ensureLocalApi"]],
  ["~/plugins/DialogSidebar", ["DialogNavItem", "DialogSidebar"]],
  ["~/plugins/SourceFileBrowser", ["SourceCodeFile", "SourceFileBrowser", "SourcePreview"]],
  ["~/plugins/SourceFileHeader", ["SourceFileHeader"]],
  ["~/plugins/ToolDetailDialog", ["ToolDetailDialog", "ToolDetailPopup"]],
  ["~/plugins/registry", ["usePluginState"]],
  ["~/rpc/atomRegistry", ["appAtomRegistry"]],
  ["~/state/entities", ["readThreadShell", "useProjects"]],
  ["~/state/environmentAtomList", ["environmentAtomList", "environmentIdsKey"]],
  ["~/state/environments", ["useEnvironments"]],
  ["~/state/managedPolicy", ["useManagedPolicy"]],
  ["~/state/presentation", ["mcpFailuresByEnvironmentAtom"]],
  ["~/state/query", ["formatEnvironmentQueryError", "useEnvironmentQuery"]],
  ["~/state/server", ["serverEnvironment"]],
  ["~/state/session", ["useEnvironmentScope", "useEnvironmentsWithScope"]],
  ["~/state/use-atom-command", ["useAtomCommand"]],
  ["~/threadRoutes", ["buildThreadRouteParams"]],
]);

export function pluginRuntime(): Plugin {
  const lazy = ["~/components/settings/ProjectIconPickerDialog"];
  const bridge = "virtual:plugin-host";
  const virtualId = NodePath.resolve(import.meta.dirname, "..", "src/plugins/virtualHost.ts");
  return {
    name: "plugin-runtime",
    config(_, { command }) {
      const web = NodePath.resolve(import.meta.dirname, "..");
      const dir = command === "serve" ? process.env.T3_PLUGIN_DIR : undefined;
      return {
        resolve: {
          alias: {
            "@dev-plugins": dir ?? NodePath.join(web, ".plugins/no-sources"),
            ...(dir ? { "~": NodePath.join(web, "src") } : {}),
          },
          ...(dir
            ? {
                dedupe: [
                  ...new Set([
                    "@effect/vitest",
                    ...Array.from(pluginHostImports.keys())
                      .filter((key) => !key.startsWith("~/"))
                      .map((key) =>
                        key
                          .split("/")
                          .slice(0, key.startsWith("@") ? 2 : 1)
                          .join("/"),
                      ),
                  ]),
                ],
              }
            : {}),
        },
        ...(dir
          ? {
              define: { "import.meta.env.T3_PLUGIN_DIR": JSON.stringify(dir) },
              server: { fs: { allow: [searchForWorkspaceRoot(web), dir] } },
            }
          : {}),
      };
    },
    resolveId(id) {
      if (id === bridge) return virtualId;
    },
    load(id) {
      if (id === virtualId) {
        const lines = [
          'import * as React from "react";',
          'import * as JSX from "react/jsx-runtime";',
        ];
        const fields = ["react: React", '"react/jsx-runtime":JSX'];
        for (const [key, names] of pluginHostImports) {
          const exports = [...names].map((name, index) => [name, "m" + lines.length + "_" + index]);
          lines.push(`import {${exports.map(([a, b]) => a + " as " + b)}} from "${key}";`);
          fields.push(`"${key}":{${exports.map(([a, b]) => a + ":" + b)}}`);
        }
        for (const key of lazy) fields.push(`"${key}":()=>import("${key}")`);
        return lines.join("\n") + "\nexport default {" + fields.join(",") + "};";
      }
    },
  };
}
