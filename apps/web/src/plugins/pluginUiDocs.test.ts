// oxlint-disable effecttsgo/node-builtin-import -- Drift test reads repo docs and host declarations from disk.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";
import {
  discoverUiModules,
  hostInventory,
  parseDeclaredHostModules,
} from "../../vite/pluginRuntime";

const repoRoot = NodePath.resolve(import.meta.dirname, "../../../..");
const uiDocs = NodeFS.readFileSync(NodePath.join(repoRoot, "docs/user/plugins-ui.md"), "utf8");
const hostDts = NodeFS.readFileSync(
  NodePath.join(repoRoot, "packages/plugin-sdk/host.d.ts"),
  "utf8",
);
const indexCss = NodeFS.readFileSync(NodePath.join(repoRoot, "apps/web/src/index.css"), "utf8");
const htmlFrameSource = NodeFS.readFileSync(
  NodePath.join(repoRoot, "apps/web/src/plugins/HtmlPluginFrame.tsx"),
  "utf8",
);

function parseDocumentedUiTable(markdown: string): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const line of markdown.split("\n")) {
    const match = line.match(/^\|\s*`(~\/components\/ui\/[^`]+)`\s*\|\s*([^|]+)\|/);
    if (!match) continue;
    const moduleId = match[1]!;
    const exports = Array.from(match[2]!.matchAll(/`([A-Za-z0-9_]+)`/g), (m) => m[1]!).toSorted();
    result[moduleId] = exports;
  }
  return result;
}

describe("Plugin UI documentation", () => {
  it("matches SDK declarations and permits additional experimental exports", () => {
    const documented = parseDocumentedUiTable(uiDocs);
    expect(Object.keys(documented).length).toBeGreaterThan(0);
    expect(parseDeclaredHostModules(hostDts)).toEqual(documented);
    const available = new Map(Object.entries(documented));
    const button = "~/components/ui/button";
    available.set(button, [...documented[button]!, "extra"]);
    expect(hostInventory(available)[button]?.supportedUiExports).not.toContain("extra");
    available.set(button, ["extra"]);
    expect(() => hostInventory(available)).toThrow("Missing supported plugin export");
  });

  it("only documents CSS theme tokens that exist in apps/web/src/index.css", () => {
    const themeSection = uiDocs.split("## Supported UI components")[0] ?? "";
    const documentedVars = Array.from(
      new Set(Array.from(themeSection.matchAll(/`(--[a-z0-9-]+)`/g), (m) => m[1]!)),
    );
    expect(documentedVars.length).toBeGreaterThan(20);
    for (const variable of documentedVars) {
      expect(indexCss, `Missing ${variable} in apps/web/src/index.css`).toContain(`${variable}:`);
    }
  });

  it("matches the sandboxed HTML theme token list in HtmlPluginFrame.tsx", () => {
    const frameMatch = htmlFrameSource.match(/const tokens = \[([\s\S]*?)\];/);
    expect(frameMatch).not.toBeNull();
    const frameTokens = Array.from(frameMatch![1]!.matchAll(/"([a-z0-9-]+)"/g), (m) => `--${m[1]}`);

    const htmlSectionMatch = uiDocs.match(
      /### Sandboxed HTML plugin tokens([\s\S]*?)(?=### |## |$)/,
    );
    expect(htmlSectionMatch).not.toBeNull();
    const documentedHtmlTokens = Array.from(
      htmlSectionMatch![1]!.matchAll(/`(--[a-z0-9-]+)`/g),
      (m) => m[1]!,
    );

    expect(documentedHtmlTokens).toEqual(frameTokens);
  });
});

it("discovers production UI paths once and rejects ambiguous imports", () => {
  expect(
    discoverUiModules([
      "new.tsx",
      "toast.logic.ts",
      "widget.test.ts",
      "widget.browser.test.tsx",
      "types.d.ts",
      "test.fixture.ts",
      "widget.stories.tsx",
      "widget.dev.tsx",
    ]),
  ).toEqual(["~/components/ui/new", "~/components/ui/toast.logic"]);
  expect(() => discoverUiModules(["dup.ts", "dup.tsx"])).toThrow("Ambiguous plugin UI module");
});
