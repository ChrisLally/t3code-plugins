import * as NodeAssert from "node:assert/strict";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeTest from "node:test";
import * as NodeVM from "node:vm";
import { build } from "vite-plus";
import { t3Plugin } from "./vite.mjs";

async function compile(t, source, options = {}, files = {}) {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t3-plugin-vite-"));
  t.after(() => NodeFS.rmSync(root, { recursive: true, force: true }));
  NodeFS.mkdirSync(NodePath.join(root, "src"));
  NodeFS.writeFileSync(NodePath.join(root, "src/entry.ts"), source);
  for (const [name, content] of Object.entries(files))
    NodeFS.writeFileSync(NodePath.join(root, "src", name), content);
  NodeFS.writeFileSync(
    NodePath.join(root, "src/bridge.ts"),
    'export { Table as Grid, TableRow } from "~/components/ui/table";',
  );
  NodeFS.writeFileSync(NodePath.join(root, "src/local.ts"), 'export const value = "local";');
  NodeFS.writeFileSync(NodePath.join(root, "LICENSE"), "Plugin license */ demo");
  await build({
    root,
    configFile: false,
    logLevel: "silent",
    resolve: { alias: { "~/local": NodePath.join(root, "src/local.ts") } },
    plugins: [t3Plugin(options)],
  });
  return NodeFS.readFileSync(
    NodePath.join(root, "com.christopherlally.t3code-plugins/index.js"),
    "utf8",
  );
}

function evaluate(code) {
  return import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
}

NodeTest.test(
  "the reviewed entry lists only live static imports and forwards the original bindings",
  async (t) => {
    const code = await compile(
      t,
      `
    import React, { useState as state } from "react";
    import { Grid } from "./bridge";
    import { buttonVariants, type Props, Unused } from "~/components/ui/button";
    import { NewExport } from "~/components/ui/future";
    import type { T } from "~/components/ui/types";
    import * as store from "~/state/store";
    import { value } from "~/local";
    import { dropped } from "~/components/ui/unused";
    const dead = () => [Unused, dropped];
    export default function activate() { return [React, state, Grid, buttonVariants, NewExport, store, value]; }
  `,
      { extraHostModules: [/^~\/state\//] },
    );
    const imports = JSON.parse(code.split("\n")[0].slice("// @t3-plugin-imports ".length));
    NodeAssert.deepEqual(imports, {
      react: ["useState"],
      "~/components/ui/button": ["buttonVariants"],
      "~/components/ui/future": ["NewExport"],
      "~/components/ui/table": ["Table"],
      "~/state/store": [],
    });
    const react = { useState() {} };
    const store = { key: 42 };
    globalThis.__t3PluginHost = {
      react,
      "~/components/ui/button": { buttonVariants: 1 },
      "~/components/ui/table": { Table: 2 },
      "~/components/ui/future": { NewExport: 3 },
      "~/state/store": store,
    };
    t.after(() => {
      delete globalThis.__t3PluginHost;
    });
    const result = (await evaluate(code)).default();
    NodeAssert.deepEqual(result, [react, react.useState, 2, 1, 3, store, "local"]);
    NodeAssert.equal(result[0], react);
    NodeAssert.equal(result[5], store);
    delete globalThis.__t3PluginHost["~/components/ui/table"];
    await NodeAssert.rejects(
      evaluate(code + "\n// older host"),
      /Missing host module ~\/components\/ui\/table/,
    );
  },
);

NodeTest.test("keeps lazy host imports deferred and forwards asset defaults", async (t) => {
  const code = await compile(
    t,
    `
    import icon from "~/assets/example.png";
    export default () => [icon, () => import("~/picker")];
  `,
    { extraHostModules: /^~\//, lazyHostImports: true },
  );
  NodeAssert.equal(
    code.split("\n")[0],
    '// @t3-plugin-imports {"~/assets/example.png":["default"]}',
  );
  let calls = 0;
  globalThis.__t3PluginHost = {
    "~/assets/example.png": { default: "image" },
    "~/picker": async () => {
      calls++;
      return { Picker: true };
    },
  };
  t.after(() => {
    delete globalThis.__t3PluginHost;
  });
  const [icon, load] = (await evaluate(code)).default();
  NodeAssert.equal(icon, "image");
  NodeAssert.equal(calls, 0);
  NodeAssert.deepEqual(await load(), { Picker: true });
  delete globalThis.__t3PluginHost["~/picker"];
  await NodeAssert.rejects(load(), /Missing lazy host module ~\/picker/);
});

NodeTest.test(
  "entries without host imports keep license notices and enforce size limits",
  async (t) => {
    const source = 'export default function activate() { return { id: "demo" }; }';
    const code = await compile(t, source, { licenseFile: "LICENSE" });
    NodeAssert.match(code, /Plugin license \* \/ demo/);
    NodeAssert.doesNotMatch(code, /@t3-plugin-imports/);
    NodeAssert.equal((await evaluate(code)).default().id, "demo");
    await NodeAssert.rejects(compile(t, source, { maxBytes: 10 }), /exceeding the/);
    NodeAssert.throws(
      () =>
        t3Plugin().generateBundle.handler(
          {},
          {
            "index.js": { type: "chunk", code: source },
            "style.css": { type: "asset", source: "body{}" },
          },
        ),
      /import CSS with \?inline/,
    );
  },
);

NodeTest.test("preview entry and fixture data stay out of the installable plugin", () => {
  const options = {
    entry: "src/real.tsx",
    preview: { entry: "src/demo.tsx", context: { projectName: "Sample course" } },
    extraHostModules: ["~/state/session"],
    lazyHostImports: true,
  };
  const dev = t3Plugin(options);
  NodeAssert.equal(dev.config({}, { command: "serve" }), undefined);
  dev.configResolved({ root: import.meta.dirname });
  dev.configureServer({});
  const id = dev.resolveId("/__t3_surface.js");
  const source = dev.load(id);
  NodeAssert.match(source, /import activate from "\.\/src\/demo\.tsx"/);
  NodeAssert.match(source, /Sample course/);
  NodeAssert.match(source, /__t3_tab_title/);
  NodeAssert.match(source, /contribute\?\.views/);
  NodeAssert.doesNotMatch(source, /__t3PluginHost|real\.tsx/);
  for (const name of ["react", "react/jsx-runtime", "~/state/session"]) {
    NodeAssert.equal(dev.resolveId(name), undefined);
  }
  NodeAssert.equal(dev.transform('import("~/state/session")', "/src/entry.tsx"), undefined);
  const prod = t3Plugin(options);
  NodeAssert.equal(prod.config({}, { command: "build" }).build.lib.entry, "src/real.tsx");
  NodeAssert.equal(prod.resolveId("/__t3_surface.js"), undefined);
  NodeAssert.equal(prod.resolveId("react").external, true);
});

function preview(contribute, context) {
  const dev = t3Plugin({ preview: { context } });
  dev.config({}, { command: "serve" });
  dev.configResolved({ root: import.meta.dirname });
  dev.configureServer({});
  const source = dev.load(dev.resolveId("/__t3_surface.js"));
  const labels = [];
  const picker = {
    setAttribute() {},
    selectedIndex: 0,
    style: {},
    add: (option) => labels.push(option.label),
  };
  let rendered;
  // Run the generated entry with a minimal picker and inspect the elements passed to React.
  NodeVM.runInNewContext(
    source.slice(source.indexOf("const plugin ="), source.indexOf("if (import.meta.hot)")),
    {
      activate: () => ({ contribute }),
      document: { getElementById: () => ({ before() {} }), createElement: () => picker },
      Option: function Option(label) {
        return { label };
      },
      React: { createElement: (type, props, ...children) => ({ type, props, children }) },
      createRoot: () => ({
        render(element) {
          rendered = element;
        },
      }),
    },
  );
  return {
    labels,
    get rendered() {
      return rendered;
    },
    select(index) {
      picker.selectedIndex = index;
      picker.onchange();
      return rendered;
    },
  };
}

NodeTest.test(
  "Thread details previews only compact views, and like panels needs a chat even for a global view",
  () => {
    const views = [
      { id: "first", title: "First", places: ["panel"], Component: "full" },
      { id: "second", title: "Second", places: ["dialog"], ThreadDetails: "compact" },
      { id: "third", title: "Third", Component: "full" },
    ];
    const chat = { environmentId: "local", threadId: "thread", workspaceRoot: "/work" };
    const page = preview({ views }, chat);
    NodeAssert.deepEqual(page.labels, [
      "First · panel",
      "Second · dialog",
      "Second · Thread details",
      "Third · panel",
      "Third · dialog",
    ]);
    NodeAssert.equal(page.rendered.type, "full");
    const card = page.select(2);
    NodeAssert.equal(card.type, "section");
    NodeAssert.equal(card.children[0].children[0], "Second");
    NodeAssert.equal(card.children[1].type, "compact");
    NodeAssert.deepEqual({ ...card.children[1].props }, chat);
    const withoutChat = preview({ views }, null);
    for (const index of [2, 3])
      NodeAssert.equal(withoutChat.select(index), "This view requires a preview chat.");
  },
);

NodeTest.test(
  "composer controls can preview alone or alongside views, with or without a chat",
  () => {
    const composerActions = [{ id: "add", value: "action" }];
    const composerBanners = [{ id: "hint", value: "banner" }];
    const page = preview({ composerActions });
    NodeAssert.deepEqual(page.labels, ["Composer · Chat", "Composer · Draft"]);
    NodeAssert.equal(page.rendered.props.draft, false);
    NodeAssert.equal(page.select(1).props.draft, true);
    const draft = preview({ composerBanners }, null);
    NodeAssert.deepEqual(draft.labels, ["Composer · Draft"]);
    NodeAssert.equal(draft.rendered.props.draft, true);
    const views = [{ id: "first", title: "First", places: ["panel"], Component: "full" }];
    const mixed = preview({ views, composerActions, composerBanners });
    NodeAssert.deepEqual(mixed.labels, ["First · panel", "Composer · Chat", "Composer · Draft"]);
    NodeAssert.equal(mixed.rendered.type, "full");
    NodeAssert.throws(
      () => preview({}),
      /requires a React view, composer action or composer banner/,
    );
  },
);

NodeTest.test("image imports for view icons stay inside index.js", async (t) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M1 1h${"1".repeat(6000)}"/></svg>`;
  const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(8000, 1)]);
  const code = await compile(
    t,
    `import mark from "./mark.svg"; import photo from "./photo.png";
     export default () => [{ mask: mark }, { src: photo }];`,
    {},
    { "mark.svg": svg, "photo.png": png },
  );
  const [{ mask }, { src }] = (await evaluate(code)).default();
  NodeAssert.match(mask, /^data:image\/svg\+xml[;,]/);
  NodeAssert.equal(src, "data:image/png;base64," + png.toString("base64"));
});
