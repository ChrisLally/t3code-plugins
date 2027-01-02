// oxlint-disable effecttsgo/node-builtin-import -- Resolve virtual modules relative to the Vite config.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { jsEntry } from "../src/plugins/catalog.ts";
import { pluginMetadata, jsLimit } from "../src/plugins/package.ts";
import { importsPrefix } from "../src/plugins/hostImports.ts";
import { managerId, managerVersion } from "../src/plugins/manager/managerIdentity.ts";
import { compatibilityError } from "../src/plugins/releaseVersion.ts";
import { normalizePath, searchForWorkspaceRoot, type Plugin } from "vite-plus";

export const pluginHostImports = new Map<string, string[]>([
  ["~/plugins/registry", ["usePluginState"]],
  ["~/components/settings/themeEditorStore", ["useThemeEditorStore"]],
  [
    // Removing and replacing saved themes stays with T3's own settings.
    "~/themePalette",
    [
      "applyThemeColorPreview",
      "getCustomThemes",
      "getThemeColorsForMode",
      "getThemeModes",
      "installCustomTheme",
      "parseThemeFile",
      "subscribeToCustomThemes",
    ],
  ],
  ["@base-ui/react/menu", ["Menu"]],
  ["@base-ui/react/radio", ["Radio"]],
  ["@base-ui/react/tabs", ["Tabs"]],
  ["@clerk/react", ["useAuth", "useClerk"]],
  ["@effect/atom-react", ["RegistryContext", "useAtomMount", "useAtomRefresh", "useAtomValue"]],
  ["@t3tools/client-runtime/clock", ["toServerClock"]],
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
]);

const sharedModules = [
  "~/cloud/publicConfig",
  "~/components/AppRouteModal",
  "~/components/EnvironmentMachineIcon",
  "~/components/Icons",
  "~/components/McpServerIcon",
  "~/components/ProjectFavicon",
  "~/components/RelativeTime",
  "~/components/RenderErrorBoundary",
  "~/components/T3Wordmark",
  "~/components/WorkspaceBreadcrumb",
  "~/components/chat/McpSignInAction",
  "~/components/chat/McpSignInDialog",
  "~/components/chat/ProviderInstanceIcon",
  "~/components/chat/markdownRenderer",
  "~/components/chat/useProviderWorkspaceSnapshotRefresh",
  "~/components/clerk/T3ConnectAccountPages",
  "~/components/clerk/clerkLoadFailure",
  "~/components/clerk/useT3ConnectAuthPrompt",
  "~/components/files/fileSaveSessions",
  "~/components/files/projectFilesQueryState",
  "~/components/mcp/logos/claude.png",
  "~/components/mcp/logos/muse.png",
  "~/components/mcp/mcpApps",
  "~/components/settings/FoldedSettingsSection",
  "~/components/settings/McpServerDialog",
  "~/components/settings/RedactedSensitiveText",
  "~/components/settings/SettingsGroup",
  "~/components/settings/SettingsScopeContext",
  "~/components/settings/SettingsScopeSentence",
  "~/components/settings/ToolsSettingsPanel",
  "~/components/settings/settingsLayout",
  "~/components/settings/settingsScopeAxis",
  "~/composerDraftStore",
  "~/editorPreferences",
  "~/hooks/useHandleNewThread",
  "~/hooks/useLocalStorage",
  "~/hooks/useSettings",
  "~/hooks/useStableCallback",
  "~/hooks/useTheme",
  "~/lib/clientErrorReporting",
  "~/lib/sideChatPane",
  "~/lib/utils",
  "~/localApi",
  "~/plugins/AgentTaskDialog",
  "~/plugins/DialogSidebar",
  "~/plugins/loadedQuestions",
  "~/plugins/SettingsPageSurface",
  "~/plugins/SourceFileBrowser",
  "~/plugins/SourceFileHeader",
  "~/plugins/ToolDetailDialog",
  "~/rpc/atomRegistry",
  "~/state/entities",
  "~/state/environmentAtomList",
  "~/state/environments",
  "~/state/filesystem",
  "~/state/managedPolicy",
  "~/state/presentation",
  "~/state/query",
  "~/state/review",
  "~/state/server",
  "~/state/session",
  "~/state/sourceControlActions",
  "~/state/use-atom-command",
  "~/state/vcs",
  "~/threadRoutes",
];
const lazy = ["~/components/settings/ProjectIconPickerDialog"];

export function discoverUiModules(files: string[]) {
  const modules = new Set<string>();
  for (const file of files) {
    if (
      !/^[\w-]+(?:\.[\w-]+)*\.tsx?$/.test(file) ||
      /(?:^|\.)(?:d|test|spec|stories|story|fixtures?|dev|development|mocks?|worker|bench)\./i.test(
        file,
      )
    )
      continue;
    const id = "~/components/ui/" + file.replace(/\.tsx?$/, "");
    if (modules.has(id)) throw Error("Ambiguous plugin UI module: " + id);
    modules.add(id);
  }
  return [...modules].sort();
}

export function parseDocumentedUiTable(markdown: string): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const line of markdown.split("\n")) {
    const match = line.match(/^\|\s*`(~\/components\/ui\/[^`]+)`\s*\|\s*([^|]+)\|/);
    if (!match) continue;
    const moduleId = match[1]!;
    const exports = Array.from(match[2]!.matchAll(/`([A-Za-z0-9_]+)`/g), (m) => m[1]!).toSorted();
    if (!exports.length || result[moduleId])
      throw Error("Invalid UI documentation row: " + moduleId);
    result[moduleId] = exports;
  }
  if (!Object.keys(result).length) throw Error("No supported UI exports found in plugins-ui.md");
  return result;
}

export function hostInventory(available: Map<string, string[]>) {
  const docs = NodeFS.readFileSync(
    NodePath.resolve(import.meta.dirname, "../../../docs/user/plugins-ui.md"),
    "utf8",
  );
  const supported = parseDocumentedUiTable(docs);
  for (const [key, names] of Object.entries(supported)) {
    for (const name of names) {
      if (!available.get(key)?.includes(name))
        throw Error(`Missing supported plugin export ${key}: ${name}`);
    }
  }
  return Object.fromEntries(
    [...available.keys()].sort().map((key) => [
      key,
      {
        loading: lazy.includes(key) ? "lazy" : "static",
        exports: available.get(key)!.toSorted(),
        supportedUiExports: supported[key] ?? [],
      },
    ]),
  );
}

export function pluginTestConfig(directory: string | undefined) {
  if (!directory) return {};
  const web = NodePath.resolve(import.meta.dirname, "..");
  const packages = Array.from(pluginHostImports.keys()).map((id) =>
    id
      .split("/")
      .slice(0, id.startsWith("@") ? 2 : 1)
      .join("/"),
  );
  return {
    resolve: {
      alias: [{ find: "~", replacement: NodePath.join(web, "src") }],
      dedupe: [...new Set(["@effect/vitest", ...packages])],
    },
    server: { fs: { allow: [searchForWorkspaceRoot(web), directory] } },
  };
}

// Only the manager receives these bindings. Derive them from the bundled
// release so updates cannot silently gain imports unavailable in this build.
function managerModule(entry: string, metadata: string) {
  const manifest = NodeFS.readFileSync(metadata, "utf8");
  const item = pluginMetadata(manifest);
  managerVersion({ item });
  const release = process.env.VITE_PLUGINS_RELEASE;
  if (release !== undefined) {
    const issue = compatibilityError(item.minFrontendVersion, release);
    if (issue) throw Error("Plugin Manager: " + issue);
  }
  const code = NodeFS.readFileSync(entry, "utf8");
  if (!code.startsWith(importsPrefix) || Buffer.byteLength(code) > jsLimit)
    throw Error("Invalid Plugin Manager entry. Rebuild " + entry);
  const imports: Record<string, string[]> = JSON.parse(
    code.slice(importsPrefix.length, code.indexOf("\n")),
  );
  const lines: string[] = [];
  const fields = Object.entries(imports).map(([path, names], i) => {
    const bindings = names.map((name, j) => [name, "m" + i + "_" + j]);
    lines.push(
      `import {${bindings.map(([a, b]) => a + " as " + b)}} from ${JSON.stringify(path)};`,
    );
    return JSON.stringify(path) + ":{" + bindings.map(([a, b]) => a + ":" + b).join(",") + "}";
  });
  return (
    lines.join("\n") +
    `\nexport const modules={${fields}};export const bundled=${JSON.stringify({ code, manifest, source: "Built-in Plugin Manager" })};`
  );
}

function managerFiles(catalog: string) {
  if (!NodePath.isAbsolute(catalog))
    throw Error(
      "Set T3_PLUGIN_CATALOG to the absolute path of the t3code-plugin-catalog checkout.",
    );
  const manager = NodePath.join(catalog, "plugins", managerId);
  const entry = NodePath.join(manager, jsEntry);
  const metadata = NodePath.join(manager, "plugin.json");
  for (const file of [metadata, entry]) {
    if (!NodeFS.statSync(file, { throwIfNoEntry: false })?.isFile())
      throw Error(
        "Missing Plugin Manager file " +
          file +
          ". Check out ChrisLally/t3code-plugin-catalog and set T3_PLUGIN_CATALOG to its absolute root. See README.md.",
      );
  }
  return { entry, metadata };
}

export function pluginRuntime(): Plugin {
  const catalog =
    process.env.T3_PLUGIN_CATALOG ??
    NodePath.resolve(import.meta.dirname, "../../../../chrislally-t3code-plugin-catalog");
  const stylesheet = normalizePath(NodePath.resolve(import.meta.dirname, "../src/index.css"));
  const directory = NodePath.resolve(import.meta.dirname, "../src/components/ui");
  const ui = discoverUiModules(
    NodeFS.readdirSync(directory, { withFileTypes: true })
      .filter((file) => file.isFile())
      .map((file) => file.name),
  );
  const modules = [...sharedModules, ...ui];
  const bridge = "virtual:plugin-host";
  const virtualId = NodePath.resolve(import.meta.dirname, "..", "src/plugins/virtualHost.ts");
  const host = {
    name: "plugin-runtime",
    resolveId(id: string) {
      if (id === "virtual:plugin-manager") return virtualId + "-manager.ts";
      if (id === bridge) return virtualId;
    },
    load(this: { addWatchFile?(path: string): void }, id: string) {
      if (id === virtualId + "-manager.ts") {
        const { entry, metadata } = managerFiles(catalog);
        this.addWatchFile?.(entry);
        this.addWatchFile?.(metadata);
        return managerModule(entry, metadata);
      }
      if (id === virtualId) {
        const lines = [
          'import * as React from "react";',
          'import * as JSX from "react/jsx-runtime";',
        ];
        const fields = ["react: React", '"react/jsx-runtime":JSX'];
        for (const key of modules) {
          const name = "ns" + lines.length;
          lines.push(`import * as ${name} from "${key}";`);
          fields.push(`"${key}":${name}`);
        }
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
  return {
    ...host,
    // Scan exactly the bundle used for the built-in UI, including in isolated release builds.
    transform: {
      order: "pre",
      handler(css, id) {
        if (id !== stylesheet) return;
        const { entry } = managerFiles(catalog);
        const relative = normalizePath(NodePath.relative(NodePath.dirname(stylesheet), entry));
        return css + "\n@source " + JSON.stringify(relative) + ";";
      },
    },
    async generateBundle(_, bundle) {
      const bridgeChunk = Object.values(bundle).find(
        (chunk) => chunk.type === "chunk" && Object.hasOwn(chunk.modules, virtualId),
      );
      if (!bridgeChunk) return;
      const available = new Map(pluginHostImports);
      // Node adds a synthetic "module.exports" key to CommonJS namespaces.
      available.set("react", ["default", ...Object.keys((await import("react")).default)]);
      available.set("react/jsx-runtime", [
        "default",
        ...Object.keys((await import("react/jsx-runtime")).default),
      ]);
      for (const key of [...modules, ...lazy]) {
        const resolved = await this.resolve(key, virtualId);
        const info = resolved && this.getModuleInfo(resolved.id);
        if (!info || info.exports.includes("*"))
          this.error("Cannot enumerate plugin exports for " + key);
        available.set(key, info.exports);
      }
      const inventory = hostInventory(available);
      this.emitFile({
        type: "asset",
        fileName: "plugin-host.json",
        source:
          JSON.stringify(
            {
              version: process.env.VITE_PLUGINS_RELEASE ?? null,
              bridge: bridgeChunk.fileName,
              modules: inventory,
            },
            null,
            2,
          ) + "\n",
      });
    },
    config() {
      // The dependency scanner runs its own Rolldown pipeline. Without this loader
      // it tries to read virtualHost.ts from disk and aborts the entire scan.
      return { optimizeDeps: { rolldownOptions: { plugins: [host] } } };
    },
  };
}
