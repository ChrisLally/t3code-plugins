import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useRightPanelStore } from "~/rightPanelStore";
import type { PluginSurfaceProps } from "./types";
import * as registry from "./registry";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vite-plus/test";
import { HtmlPluginFrame } from "./HtmlPluginFrame";
import PluginSurface from "./PluginSurface";
import { type PluginSurfaceId } from "./surfaces";
import { htmlPluginPolicy } from "./htmlPluginDocument";

import { validatePlugins } from "./validate";

const workspace = {
  environmentId: EnvironmentId.make("remote"),
  threadId: ThreadId.make("thread"),
  projectId: "p",
  projectName: "Test",
  workspaceRoot: "/worktree",
};

it("opens a React surface with the thread checkout only when visited", () => {
  const Component = vi.fn((_props: PluginSurfaceProps) => <section>Workspace</section>);
  const plugin = { id: "editor", contribute: { surface: { title: "Editor", Component } } };
  validatePlugins([plugin]);
  expect(() =>
    validatePlugins([
      { ...plugin, htmlSurface: { title: "Other", html: "", revision: "1", connect: [] } },
    ]),
  ).toThrow(/conflicting/);
  const mock = vi.spyOn(registry, "usePlugins").mockReturnValue([plugin]);
  try {
    const render = (active: boolean) =>
      renderToStaticMarkup(<PluginSurface {...workspace} id="plugin:editor" active={active} />);
    expect(render(false)).toBe("");
    expect(Component).not.toHaveBeenCalled();
    render(true);
    const props = Component.mock.calls[0]![0];
    expect(props).toMatchObject({ ...workspace, active: true });
    const open = vi.spyOn(useRightPanelStore.getState(), "openFile").mockImplementation(() => {});
    try {
      for (const path of [
        "/etc/config",
        "~/file",
        "src/../private",
        "C:/file",
        "..\\file",
        "./file",
        "",
      ]) {
        expect(() => props.openWorkspaceFile!(path)).toThrow(/workspace-relative/);
      }
      expect(open).not.toHaveBeenCalled();
      props.openWorkspaceFile!("src/app.ts");
      expect(open).toHaveBeenCalledWith(
        { environmentId: workspace.environmentId, threadId: workspace.threadId },
        "src/app.ts",
      );
      renderToStaticMarkup(
        <PluginSurface {...workspace} workspaceRoot={undefined} id="plugin:editor" active />,
      );
      expect(Component.mock.calls.at(-1)?.[0].openWorkspaceFile).toBeUndefined();
    } finally {
      open.mockRestore();
    }
  } finally {
    mock.mockRestore();
  }
});

function decodeAttribute(text: string) {
  return text
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

it("contains the page in two opaque frames and applies the offline policy before the inner frame", () => {
  const page = '<script>const test = "</iframe>&quot;"</script><p title="hello">Test</p>';
  const markup = renderToStaticMarkup(<HtmlPluginFrame title="Test" html={page} />);
  expect(markup).toContain('sandbox="allow-scripts"');
  expect(markup).toContain('referrerPolicy="no-referrer"');
  for (const feature of [
    "camera",
    "microphone",
    "clipboard-read",
    "clipboard-write",
    "geolocation",
  ]) {
    expect(decodeAttribute(markup)).toContain(feature + " 'none'");
  }
  const wrapper = decodeAttribute(markup.match(/srcDoc="([^"]+)"/i)?.[1] ?? "");
  expect(wrapper).toMatch(
    /Content-Security-Policy.*default-src 'none'.*<iframe sandbox="allow-scripts"/,
  );
  expect(wrapper).toContain("form-action 'none'");
  expect(wrapper).toContain("base-uri 'none'");
  expect(wrapper).not.toContain("<script>");
  expect(decodeAttribute(wrapper.match(/srcdoc="([^"]+)"/)?.[1] ?? "")).toContain(page);
});

it("isolates page contents and network grants across HTML surfaces", () => {
  const plugins = [
    {
      id: "counter",
      htmlSurface: { title: "Counter", html: "<p>Offline test</p>", revision: "1", connect: [] },
    },
    {
      id: "github-dashboard",
      htmlSurface: {
        title: "GitHub",
        html: "<p>Online test</p>",
        revision: "2",
        connect: ["https://api.github.com"],
      },
    },
  ];
  const mock = vi.spyOn(registry, "usePlugins").mockReturnValue(plugins);
  const render = (id: PluginSurfaceId, active = true) =>
    renderToStaticMarkup(<PluginSurface {...workspace} id={id} active={active} />);
  expect(render("plugin:github-dashboard", false)).toBe("");
  const active = render("plugin:counter");

  expect(active).toContain("Offline test");
  expect(active).not.toContain("api.github.com");
  const github = render("plugin:github-dashboard");
  expect(github).toContain("connect-src https://api.github.com");
  expect(github).toContain("Online test");
  expect(github).not.toContain("Offline test");
  mock.mockRestore();
});

it("grants only reviewed HTTPS origins to the dashboard and keeps the counter offline", () => {
  expect(htmlPluginPolicy()).toContain("connect-src 'none'");
  expect(htmlPluginPolicy(["https://api.github.com"])).toContain(
    "connect-src https://api.github.com",
  );
  for (const origin of [
    "https://user@api.github.com",
    "https://*.github.com",
    "https://api.github.com; script-src *",
    "http://api.github.com",
    "https://example.org",
  ]) {
    expect(() => htmlPluginPolicy([origin])).toThrow(/Unapproved/);
  }
});
