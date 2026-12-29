// oxlint-disable effecttsgo/node-builtin-import -- Drift test reads repo docs and host declarations from disk.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { pluginHostImports } from "../../vite/pluginRuntime";
import { supportedUiModules } from "../../../../packages/plugin-frontend-cli/vite.mjs";

const repoRoot = NodePath.resolve(import.meta.dirname, "../../../..");
const uiDocs = NodeFS.readFileSync(NodePath.join(repoRoot, "docs/user/plugins-ui.md"), "utf8");
const hostDts = NodeFS.readFileSync(
  NodePath.join(repoRoot, "packages/plugin-frontend-cli/host.d.ts"),
  "utf8",
);
const indexCss = NodeFS.readFileSync(NodePath.join(repoRoot, "apps/web/src/index.css"), "utf8");
const htmlFrameSource = NodeFS.readFileSync(
  NodePath.join(repoRoot, "apps/web/src/plugins/HtmlPluginFrame.tsx"),
  "utf8",
);

const hostUiEntries = Object.fromEntries(
  Array.from(pluginHostImports.entries())
    .filter(([id]) => id.startsWith("~/components/ui/"))
    .map(([id, exports]) => [id, [...exports].toSorted()]),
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

function parseDeclaredHostModules(dts: string): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  const modulePattern = /declare module "(~\/components\/ui\/[^"]+)"\s*\{([\s\S]*?)^\}/gm;
  for (const match of dts.matchAll(modulePattern)) {
    const moduleId = match[1]!;
    const body = match[2]!;
    const exports = Array.from(
      body.matchAll(/^\s*export\s+(?:function|const)\s+([A-Za-z0-9_]+)/gm),
      (m) => m[1]!,
    ).toSorted();
    result[moduleId] = exports;
  }
  return result;
}

describe("Plugin UI docs, Vite helper and host.d.ts stay aligned with pluginRuntime", () => {
  it("documents every supported ~/components/ui/* module and export in docs/user/plugins-ui.md", () => {
    expect(parseDocumentedUiTable(uiDocs)).toEqual(hostUiEntries);
  });

  it("exposes the exact supported ~/components/ui/* map in t3code-plugins/vite", () => {
    const normalized = Object.fromEntries(
      Object.entries(supportedUiModules).map(([id, exports]) => [id, [...exports].toSorted()]),
    );
    expect(normalized).toEqual(hostUiEntries);
  });

  it("declares every supported ~/components/ui/* module and export in t3code-plugins/host", () => {
    expect(parseDeclaredHostModules(hostDts)).toEqual(hostUiEntries);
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
