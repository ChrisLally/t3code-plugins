import * as registry from "./registry";
import counter from "../../examples/counter/index.html?raw";
import githubPage from "../../examples/github-dashboard/index.html?raw";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vite-plus/test";
import { HtmlPluginFrame } from "./HtmlPluginFrame";
import HtmlSurface from "./HtmlSurface";
import { pluginSurfaceActions, type PluginSurfaceId } from "./surfaces";
import { htmlPluginPolicy } from "./htmlPluginDocument";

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

it("keeps duplicate plugin titles distinct from the built-in Browser action", () => {
  const htmlSurface = { title: "Browser", html: counter, revision: "1", connect: [] };
  const actions = pluginSurfaceActions(
    [
      { id: "first", htmlSurface },
      { id: "second", htmlSurface },
    ],
    vi.fn(),
  );
  expect(actions.map(({ label, pluginTitle }) => [label, pluginTitle])).toEqual([
    ["plugin:first", "Browser"],
    ["plugin:second", "Browser"],
  ]);
});

it("opens each HTML surface from its launcher action", () => {
  const ids: PluginSurfaceId[] = [];
  const plugins = [
    { id: "counter", htmlSurface: { title: "Counter", html: counter, revision: "1", connect: [] } },
    {
      id: "github-dashboard",
      htmlSurface: {
        title: "GitHub",
        html: githubPage,
        revision: "2",
        connect: ["https://api.github.com"],
      },
    },
  ];
  const mock = vi.spyOn(registry, "usePlugins").mockReturnValue(plugins);
  const actions = pluginSurfaceActions(plugins, (id) => ids.push(id));
  for (const action of actions) action.onClick();
  expect(ids).toEqual(["plugin:counter", "plugin:github-dashboard"]);
  expect(pluginSurfaceActions(plugins)).toEqual([]);
  const render = (id: PluginSurfaceId, active = true) =>
    renderToStaticMarkup(<HtmlSurface id={id} active={active} />);
  expect(render("plugin:github-dashboard", false)).toBe("");
  const active = render("plugin:counter");
  expect(active).toContain('title="Counter"');
  expect(active).toContain("Data URL fetch");
  expect(active).not.toContain("api.github.com");
  const github = render("plugin:github-dashboard");
  expect(github).toContain("connect-src https://api.github.com");
  expect(github).toContain("Open pull requests");
  expect(github).not.toContain("Data URL fetch");
  mock.mockRestore();
});

it("grants only reviewed HTTPS origins to the dashboard and keeps the counter offline", () => {
  expect(htmlPluginPolicy()).toContain("connect-src 'none'");
  expect(htmlPluginPolicy(["https://api.github.com"])).toContain(
    "connect-src https://api.github.com",
  );
  for (const origin of [
    "https://user@api.github.com",
    "https://api.github.com/",
    "https://api.github.com#x",
    "https://api.github.com?x",
    "https://*.github.com",
    "https://api.github.com; script-src *",
    "http://api.github.com",
    "https://localhost",
    "https://127.0.0.1",
    "https://[::1]",
    "https://example.org",
  ]) {
    expect(() => htmlPluginPolicy([origin])).toThrow(/Unapproved/);
  }
});
