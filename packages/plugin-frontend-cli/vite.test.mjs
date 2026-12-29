import * as NodeAssert from "node:assert/strict";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeTest from "node:test";
import { supportedUiModules, t3Plugin } from "./vite.mjs";

NodeTest.test("t3Plugin resolves React and supported UI modules to portable ESM host shims", () => {
  const plugin = t3Plugin();

  NodeAssert.equal(plugin.resolveId("react"), "\0host:react");
  NodeAssert.equal(plugin.resolveId("react/jsx-runtime"), "\0host:react/jsx-runtime");
  NodeAssert.equal(plugin.resolveId("~/components/ui/button"), "\0host:~/components/ui/button");
  NodeAssert.equal(plugin.resolveId("~/state/entities"), undefined);

  const buttonModule = plugin.load("\0host:~/components/ui/button");
  NodeAssert.match(buttonModule, /globalThis\.__t3PluginHost\["~\/components\/ui\/button"\]/);
  NodeAssert.match(buttonModule, /export const Button = __m\.Button;/);
  NodeAssert.match(buttonModule, /export const InlineButton = __m\.InlineButton;/);
  NodeAssert.doesNotMatch(buttonModule, /module\.exports/);

  const reactModule = plugin.load("\0host:react");
  NodeAssert.match(reactModule, /export default __m;/);
  NodeAssert.match(reactModule, /export const useState = __m\.useState;/);
  NodeAssert.doesNotMatch(reactModule, /module\.exports/);
});

NodeTest.test("t3Plugin supports extra host modules and lazy host imports", () => {
  const plugin = t3Plugin({
    extraHostModules: {
      "~/state/entities": ["useProjects"],
    },
    lazyHostImports: true,
  });

  NodeAssert.equal(plugin.resolveId("~/state/entities"), "\0host:~/state/entities");
  const mod = plugin.load("\0host:~/state/entities");
  NodeAssert.match(mod, /export const useProjects = __m\.useProjects;/);

  const transformed = plugin.transform(
    'const load = () => import("~/components/settings/ProjectIconPickerDialog");',
    "/repo/src/dialog.tsx",
  );
  NodeAssert.equal(
    transformed,
    'const load = () => globalThis.__t3PluginHost["~/components/settings/ProjectIconPickerDialog"]();',
  );
  NodeAssert.equal(
    plugin.transform('import("~/components/foo")', "/repo/node_modules/pkg/index.js"),
    undefined,
  );
});

NodeTest.test(
  "t3Plugin supports RegExp extraHostModules for Rolldown builds and PNG assets",
  () => {
    const plugin = t3Plugin({
      extraHostModules: /^(?:@clerk\/react$|~\/components\/mcp\/logos\/)/,
    });

    NodeAssert.equal(plugin.resolveId("@clerk/react"), "\0host:@clerk/react");
    NodeAssert.equal(
      plugin.load("\0host:@clerk/react"),
      'module.exports = globalThis.__t3PluginHost["@clerk/react"];\n',
    );
    NodeAssert.equal(
      plugin.load("\0host:~/components/mcp/logos/claude.png"),
      'export default globalThis.__t3PluginHost["~/components/mcp/logos/claude.png"].default;\n',
    );
  },
);

NodeTest.test(
  "t3Plugin writes wrapped activate export, optional license banner, and enforces size and asset checks",
  () => {
    const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t3-plugin-vite-"));
    try {
      NodeFS.writeFileSync(NodePath.join(dir, "LICENSE"), "MIT License\n");
      const plugin = t3Plugin({ licenseFile: "LICENSE" });
      plugin.configResolved({ root: dir });

      plugin.generateBundle.handler(
        {},
        {
          "index.js": {
            type: "chunk",
            code: "var __t3PluginFactory = function(ctx) { return { id: 'demo' }; };",
          },
          "licenses.md": { type: "asset", source: "Notice text */ trailing  \n" },
        },
      );

      const out = NodeFS.readFileSync(
        NodePath.join(dir, "com.christopherlally.t3code-plugins/index.js"),
        "utf8",
      );
      NodeAssert.match(out, /export default function activate\(context\)/);
      NodeAssert.match(out, /MIT License/);
      NodeAssert.match(out, /Notice text \* \/ trailing/);

      NodeAssert.throws(
        () =>
          plugin.generateBundle.handler(
            {},
            {
              "index.js": { type: "chunk", code: "x" },
              "licenses.md": { type: "asset", source: "" },
              "style.css": { type: "asset", source: "body{}" },
            },
          ),
        /import CSS with \?inline/,
      );

      const smallLimit = t3Plugin({ maxBytes: 10 });
      smallLimit.configResolved({ root: dir });
      NodeAssert.throws(
        () =>
          smallLimit.generateBundle.handler(
            {},
            { "index.js": { type: "chunk", code: "0123456789abcdef" } },
          ),
        /exceeding the/,
      );
    } finally {
      NodeFS.rmSync(dir, { recursive: true, force: true });
    }
  },
);

NodeTest.test("supportedUiModules exposes the button and badge primitives", () => {
  NodeAssert.deepEqual(supportedUiModules["~/components/ui/button"], ["Button", "InlineButton"]);
  NodeAssert.deepEqual(supportedUiModules["~/components/ui/badge"], ["Badge"]);
});
