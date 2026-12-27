import type { ContextMenuItem } from "@t3tools/contracts/ipc";
import { createContext, use, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { checkDesktopStorage } from "~/lib/desktopCompatibility";
import {
  PluginDeviceApprovalPage,
  PluginProviders,
  PluginSettingsAccount,
  PluginSidebarFooter,
  PassthroughErrorBoundary,
} from "./host";
import { getRegisteredPlugins } from "./registry";
import { ToolsSettingsView } from "./ToolsHost";
import type { FrontendPlugin } from "./types";
import {
  parseQualifiedMenuAction,
  qualifyMenuItems,
  resolveToolsScopeHash,
  validatePlugins,
} from "./validate";

const workspacePlugin: FrontendPlugin = {
  id: "workspace",
  contribute: {
    toolsTabs: [
      {
        id: "skills",
        label: "Skills",
        hashSegment: "skills",
        group: "primary",
        matchesHash: (hash) => hash === "skills" || hash.startsWith("skills/"),
        Component: () => null,
      },
      {
        id: "apps",
        label: "Apps",
        hashSegment: "apps",
        group: "plugin",
        Component: () => null,
      },
      {
        id: "accounts",
        label: "Accounts",
        hashSegment: "accounts",
        group: "plugin",
        Component: () => null,
      },
    ],
  },
  replace: {
    settingsAccount: ({ Original }) => <Original />,
    accountDialog: () => null,
    deviceApprovalPage: () => null,
    toolsMcpPanel: {
      Component: () => null,
      hashSegments: ["servers"],
      matchesHash: (hash) => hash === "servers" || hash.startsWith("servers/"),
    },
  },
};

const linearPlugin: FrontendPlugin = {
  id: "linear",
  contribute: {
    sidebarFooter: [
      {
        id: "status",
        value: () => <div data-testid="linear-footer">Linear footer</div>,
      },
    ],
    toolsTabs: [
      {
        id: "issues",
        label: "Linear",
        hashSegment: "linear",
        group: "plugin",
        matchesHash: (hash) => hash === "linear" || hash.startsWith("linear/"),
        Component: ({ hash }) => <div data-testid="linear-tab">{`Linear content:${hash}`}</div>,
      },
    ],
  },
};

function StubMcpPanel({ showScope = true }: { readonly showScope?: boolean } = {}) {
  return (
    <div data-testid="stock-mcp-panel" data-show-scope={String(showScope)}>
      Stock MCP panel
    </div>
  );
}

function StubScopeHeader() {
  return <div data-testid="t3-scope-sentence">T3 scope</div>;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("validatePlugins", () => {
  it("accepts empty, default registered, and compatible two-plugin registries", () => {
    expect(() => validatePlugins([])).not.toThrow();
    expect(() => validatePlugins(getRegisteredPlugins())).not.toThrow();
    expect(() => validatePlugins([workspacePlugin, linearPlugin])).not.toThrow();
  });

  it("rejects duplicate plugin IDs", () => {
    expect(() => validatePlugins([linearPlugin, linearPlugin])).toThrow(
      /duplicate plugin id "linear"/,
    );
  });

  it("rejects duplicate qualified contribution IDs", () => {
    const duplicateContribution: FrontendPlugin = {
      id: "alpha",
      contribute: {
        sidebarFooter: [
          { id: "widget", value: () => null },
          { id: "widget", value: () => null },
        ],
      },
    };
    expect(() => validatePlugins([duplicateContribution])).toThrow(
      /sidebarFooter contribution "alpha\.widget"/,
    );
  });

  it("rejects competing exclusive replacements and names both owners", () => {
    const competingDialog: FrontendPlugin = {
      id: "other",
      replace: {
        accountDialog: () => null,
      },
    };
    expect(() => validatePlugins([workspacePlugin, competingDialog])).toThrow(
      /replace\.accountDialog has multiple owners: "workspace" and "other"/,
    );

    const competingAccount: FrontendPlugin = {
      id: "other",
      replace: {
        settingsAccount: ({ Original }) => <Original />,
      },
    };
    expect(() => validatePlugins([workspacePlugin, competingAccount])).toThrow(
      /replace\.settingsAccount has multiple owners: "workspace" and "other"/,
    );

    const competingApproval: FrontendPlugin = {
      id: "other",
      replace: {
        deviceApprovalPage: () => null,
      },
    };
    expect(() => validatePlugins([workspacePlugin, competingApproval])).toThrow(
      /replace\.deviceApprovalPage has multiple owners: "workspace" and "other"/,
    );
  });

  it("rejects ambiguous Tools hash segments across tabs and MCP replacements", () => {
    const tabCollision: FrontendPlugin = {
      id: "other",
      contribute: {
        toolsTabs: [
          {
            id: "my-apps",
            label: "Other Apps",
            hashSegment: "apps",
            Component: () => null,
          },
        ],
      },
    };
    expect(() => validatePlugins([workspacePlugin, tabCollision])).toThrow(
      /hash segment "apps" is claimed by both "workspace\.apps" and "other\.my-apps"/,
    );

    const mcpCollision: FrontendPlugin = {
      id: "other",
      contribute: {
        toolsTabs: [
          {
            id: "servers",
            label: "Custom servers",
            hashSegment: "servers",
            Component: () => null,
          },
        ],
      },
    };
    expect(() => validatePlugins([workspacePlugin, mcpCollision])).toThrow(
      /hash segment "servers" is claimed by both "workspace\.replace\.toolsMcpPanel" and "other\.servers"/,
    );
  });
});

describe("menu action namespacing", () => {
  it("namespaces top-level and nested children and parses owner-only actions", () => {
    const raw: ContextMenuItem[] = [
      {
        id: "group",
        label: "Workspaces",
        children: [{ id: "toggle:ws_1", label: "Team A", checked: true }],
      },
    ];
    const workspaceItems = qualifyMenuItems("workspace", raw);
    const linearItems = qualifyMenuItems("linear", raw);

    expect(workspaceItems[0]?.id).toBe("plugin:workspace:group");
    expect(workspaceItems[0]?.children?.[0]?.id).toBe("plugin:workspace:toggle:ws_1");
    expect(linearItems[0]?.children?.[0]?.id).toBe("plugin:linear:toggle:ws_1");

    expect(parseQualifiedMenuAction(workspaceItems[0]!.children![0]!.id)).toEqual({
      pluginId: "workspace",
      localId: "toggle:ws_1",
    });
    expect(parseQualifiedMenuAction(linearItems[0]!.children![0]!.id)).toEqual({
      pluginId: "linear",
      localId: "toggle:ws_1",
    });
    expect(parseQualifiedMenuAction("project-settings")).toBeNull();
  });
});

describe("host composition and isolation", () => {
  it("renders stock host surfaces without side effects when no plugins are registered", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubGlobal("window", { desktopBridge: {} });
    vi.stubGlobal("indexedDB", {
      databases: async () => [{ name: "t3code:connection-runtime", version: 5 }],
    });

    const html = renderToStaticMarkup(
      <PluginProviders plugins={[]}>
        <div data-testid="t3-app">T3 core</div>
        <PluginSidebarFooter plugins={[]} />
        <PluginSettingsAccount
          plugins={[]}
          Original={() => <div data-testid="t3-account">Stock T3 account</div>}
        />
      </PluginProviders>,
    );

    expect(html).toContain("T3 core");
    expect(html).toContain("Stock T3 account");
    expect(fetchSpy).not.toHaveBeenCalled();
    await expect(checkDesktopStorage()).resolves.toBeUndefined();
  });

  it("nests providers in registration order (first outermost)", () => {
    const TraceContext = createContext<readonly string[]>([]);
    const makeProvider =
      (name: string) =>
      ({ children }: { readonly children: ReactNode }) => {
        const parent = use(TraceContext);
        return <TraceContext value={[...parent, name]}>{children}</TraceContext>;
      };
    const pluginA: FrontendPlugin = { id: "alpha", Provider: makeProvider("alpha") };
    const pluginB: FrontendPlugin = { id: "beta", Provider: makeProvider("beta") };

    function Reader() {
      return <span>{use(TraceContext).join(">")}</span>;
    }

    const html = renderToStaticMarkup(
      <PluginProviders plugins={[pluginA, pluginB]}>
        <Reader />
      </PluginProviders>,
    );
    expect(html).toBe("<span>alpha&gt;beta</span>");
  });

  it("passes children through PassthroughErrorBoundary on provider crash", () => {
    const boundary = new PassthroughErrorBoundary({
      children: <div>Broken provider subtree</div>,
      fallbackChildren: <div>Healthy T3 router</div>,
    });
    expect(renderToStaticMarkup(<>{boundary.render()}</>)).toBe(
      "<div>Broken provider subtree</div>",
    );

    const nextState = PassthroughErrorBoundary.getDerivedStateFromError();
    expect(nextState).toEqual({ failed: true });
    boundary.state = nextState;
    expect(renderToStaticMarkup(<>{boundary.render()}</>)).toBe("<div>Healthy T3 router</div>");
  });

  it("renders unavailable device approval page when no plugin handles it", () => {
    const disabledHtml = renderToStaticMarkup(<PluginDeviceApprovalPage plugins={[]} />);
    expect(disabledHtml).toContain("Device approval unavailable");

    const customExt: FrontendPlugin = {
      id: "custom",
      replace: {
        deviceApprovalPage: () => <div>Custom approval UI</div>,
      },
    };
    const enabledHtml = renderToStaticMarkup(<PluginDeviceApprovalPage plugins={[customExt]} />);
    expect(enabledHtml).toContain("Custom approval UI");
  });

  it("renders additive sidebar contributions in registration order", () => {
    const first: FrontendPlugin = {
      id: "first",
      contribute: {
        sidebarFooter: [{ id: "one", value: () => <span>First</span> }],
      },
    };
    const html = renderToStaticMarkup(<PluginSidebarFooter plugins={[first, linearPlugin]} />);
    expect(html.indexOf("First")).toBeGreaterThan(-1);
    expect(html.indexOf("Linear footer")).toBeGreaterThan(html.indexOf("First"));
  });
});

describe("ToolsSettingsView and scope hash resolution", () => {
  it("renders stock ToolsSettingsPanel unchanged with no active plugins", () => {
    const html = renderToStaticMarkup(
      <ToolsSettingsView
        hash=""
        navigateTab={() => {}}
        plugins={[]}
        DefaultMcpPanel={StubMcpPanel}
        ScopeHeader={StubScopeHeader}
      />,
    );
    expect(html).toContain('data-testid="stock-mcp-panel"');
    expect(html).toContain('data-show-scope="true"');
    expect(html).not.toContain('data-testid="t3-scope-sentence"');
  });

  it("composes a second plugin tab alongside stock MCP without duplicate scope headers", () => {
    const mcpHtml = renderToStaticMarkup(
      <ToolsSettingsView
        hash=""
        navigateTab={() => {}}
        plugins={[linearPlugin]}
        DefaultMcpPanel={StubMcpPanel}
        ScopeHeader={StubScopeHeader}
      />,
    );
    expect(mcpHtml).toContain("MCP servers");
    expect(mcpHtml).toContain("Linear");
    expect(mcpHtml).toContain('data-testid="t3-scope-sentence"');
    expect(mcpHtml).toContain('data-testid="stock-mcp-panel"');
    expect(mcpHtml).toContain('data-show-scope="false"');

    const linearHtml = renderToStaticMarkup(
      <ToolsSettingsView
        hash="linear/team-1"
        navigateTab={() => {}}
        plugins={[linearPlugin]}
        DefaultMcpPanel={StubMcpPanel}
        ScopeHeader={StubScopeHeader}
      />,
    );
    expect(linearHtml).toContain("Linear content:linear/team-1");
    expect(linearHtml).not.toContain('data-testid="stock-mcp-panel"');
  });

  it("preserves valid Tools fragments across plugins and clears search targets", () => {
    const combo = [workspacePlugin, linearPlugin];
    expect(resolveToolsScopeHash({ pathname: "/settings/tools", hash: "skills" }, combo)).toBe(
      "skills",
    );
    expect(
      resolveToolsScopeHash({ pathname: "/settings/tools", hash: "skills/my-skill" }, combo),
    ).toBe("skills/my-skill");
    expect(resolveToolsScopeHash({ pathname: "/settings/tools", hash: "apps" }, combo)).toBe(
      "apps",
    );
    expect(resolveToolsScopeHash({ pathname: "/settings/tools", hash: "accounts" }, combo)).toBe(
      "accounts",
    );
    expect(
      resolveToolsScopeHash(
        { pathname: "/settings/tools", hash: "servers/team-1/full/details" },
        combo,
      ),
    ).toBe("servers/team-1/full/details");
    expect(
      resolveToolsScopeHash({ pathname: "/settings/tools", hash: "linear/issues" }, combo),
    ).toBe("linear/issues");
    expect(resolveToolsScopeHash({ pathname: "/settings/tools", hash: "mcp-servers" }, combo)).toBe(
      "",
    );
    expect(resolveToolsScopeHash({ pathname: "/settings/general", hash: "apps" }, combo)).toBe("");
    expect(resolveToolsScopeHash({ pathname: "/settings/tools", hash: "apps" }, [])).toBe("");
  });
});
