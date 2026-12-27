import * as NodeChildProcess from "node:child_process";
import * as NodeTest from "node:test";
import * as NodeAssert from "node:assert/strict";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { pluginRoot, inspect, publish, githubSource } from "./plugins.mjs";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

NodeTest.test(
  "repository and catalog installs publish only runtime and presentation files",
  async (t) => {
    const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "plugin-root-"));
    t.after(() => NodeFS.rmSync(dir, { recursive: true, force: true }));
    const root = NodePath.join(dir, "repo");
    NodeFS.cpSync(new URL("../examples/project-notes", import.meta.url), root, { recursive: true });

    NodeFS.mkdirSync(NodePath.join(root, ".git"));
    NodeFS.writeFileSync(NodePath.join(root, ".env"), "private");
    NodeFS.writeFileSync(NodePath.join(root, "README.md"), "About this plugin");
    const entry = await inspect(root);
    NodeFS.writeFileSync(
      NodePath.join(dir, "marketplace.json"),
      JSON.stringify({
        plugins: [
          { name: "notes", source: "./repo" },
          { name: "outside", source: ".." },
        ],
      }),
    );
    NodeAssert.equal(pluginRoot(root), root);
    NodeAssert.equal(pluginRoot(dir, "notes"), root);
    NodeAssert.throws(() => pluginRoot(dir, "outside"), /inside the checkout/);
    NodeAssert.throws(() => pluginRoot(dir, "unknown"), /catalog entry/);
    const output = NodePath.join(dir, "output");
    await publish(
      dir,
      {
        installation: "b".repeat(32),
        items: [{ ...entry, path: "repo", checkout: "repo", source: "github" }],
      },
      output,
    );
    NodeAssert.deepEqual(
      NodeFS.readdirSync(NodePath.join(output, entry.id, entry.revision)).sort(),
      ["README.md", "index.js", "mark.png", "plugin.json"],
    );
    const icon = NodePath.join(root, "mark.png");
    NodeFS.writeFileSync(icon, "not an image");
    await NodeAssert.rejects(() => inspect(root), /image format/);
    NodeFS.unlinkSync(NodePath.join(root, "index.js"));
    await NodeAssert.rejects(() => inspect(root), /Missing index.js/);
  },
);

NodeTest.test("local dist builds publish additional chunks", async (t) => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "plugin-build-"));
  t.after(() => NodeFS.rmSync(dir, { recursive: true, force: true }));
  const dist = NodePath.join(dir, "dist");
  NodeFS.cpSync(new URL("../examples/project-notes", import.meta.url), dist, { recursive: true });
  NodeFS.writeFileSync(NodePath.join(dist, "chunk.js"), "export default 1");
  const entry = await inspect(dist);
  const output = NodePath.join(dir, "output");
  await publish(dir, { installation: "a".repeat(32), items: [{ ...entry, path: "dist" }] }, output);
  NodeAssert.equal(
    NodeFS.readFileSync(NodePath.join(output, entry.id, entry.revision, "chunk.js"), "utf8"),
    "export default 1",
  );
});

NodeTest.test("public GitHub repository or tree URL", () => {
  NodeAssert.deepEqual(githubSource("https://github.com/acme/tools/tree/main/packages/calendar"), {
    remote: "https://github.com/acme/tools",
    ref: "main",
    folder: "packages/calendar",
  });
  for (const value of [
    "https://example.com/a/b",
    "https://github.com/owner/repo/issues",
    "https://github.com/a/b?token=x",
  ])
    NodeAssert.throws(() => githubSource(value));
});

NodeTest.test(
  "publish a working React tab, protect the last revision and preserve source on removal",
  async (t) => {
    const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "plugin-"));
    t.after(() => NodeFS.rmSync(dir, { force: true, recursive: true }));
    const source = NodePath.join(dir, "source"),
      output = NodePath.join(dir, "plugins");
    NodeFS.cpSync(new URL("../examples/project-notes", import.meta.url), source, {
      recursive: true,
    });
    const entry = await inspect(source);
    const state = { installation: "a".repeat(32), items: [{ ...entry, path: "source" }] };
    await publish(dir, state, output);
    const manifest = () =>
      JSON.parse(NodeFS.readFileSync(NodePath.join(output, "registry.json"), "utf8"));
    const url = NodeURL.pathToFileURL(NodePath.join(output, entry.id, entry.revision, "index.js"));
    const { default: activate } = await import(url.href);
    const tab = activate({ React }).contribute.toolsTabs[0];
    NodeAssert.match(renderToStaticMarkup(React.createElement(tab.Component)), /Temporary notes/);
    NodeFS.writeFileSync(NodePath.join(source, "index.js"), "// custom edit");
    await NodeAssert.rejects(() => publish(dir, state, output), /Source changed/);
    NodeAssert.equal(manifest().entries[0].revision, entry.revision);
    await publish(dir, { ...state, items: [] }, output);
    NodeAssert.deepEqual(manifest().entries, []);
    NodeAssert.equal(
      NodeFS.readFileSync(NodePath.join(source, "index.js"), "utf8"),
      "// custom edit",
    );
    NodeFS.renameSync(NodePath.join(source, "index.js"), NodePath.join(source, "other.js"));
    NodeFS.symlinkSync(NodePath.join(source, "other.js"), NodePath.join(source, "index.js"));
    await NodeAssert.rejects(() => inspect(source), /regular files/);
  },
);

NodeTest.test(
  "live Vite serves published bytes and tracks registry changes without rebuilding",
  async (t) => {
    const { createServer } = await import("vite");
    const { devPlugins } = await import("../vite/devPlugins.ts");
    const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "live-plugins-"));
    t.after(() => NodeFS.rmSync(root, { recursive: true, force: true }));
    const web = NodePath.join(root, "apps/web");
    for (const file of [
      "scripts/plugins.mjs",
      "src/plugins/catalog.ts",
      "src/plugins/package.ts",
    ]) {
      NodeFS.cpSync(new URL("../" + file, import.meta.url), NodePath.join(web, file));
    }
    const bundledSrc = NodePath.join(root, "plugins/bundled/src");
    NodeFS.mkdirSync(bundledSrc, { recursive: true });
    NodeFS.writeFileSync(
      NodePath.join(root, "plugins/bundled/plugin.json"),
      JSON.stringify({ id: "bundled", version: "1.0.0", apiVersion: 1 }),
    );
    NodeFS.writeFileSync(
      NodePath.join(bundledSrc, "entry.ts"),
      'export default function activate() { return { id: "bundled" }; }\n',
    );
    const source = NodePath.join(web, "sample");
    NodeFS.cpSync(new URL("../examples/project-notes", import.meta.url), source, {
      recursive: true,
    });
    const server = await createServer({
      configFile: false,
      root: web,
      plugins: [devPlugins()],
      server: { host: "127.0.0.1", port: 0, hmr: false },
      optimizeDeps: { noDiscovery: true },
      logLevel: "silent",
    });
    t.after(() => server.close());
    await server.listen();
    const get = (path) => fetch(new URL(path, server.resolvedUrls.local[0]));
    const catalog = async () => (await get("plugins/registry.json")).json();
    const registryFile = NodePath.join(web, "dist/plugins/registry.json");
    const saved = JSON.parse(NodeFS.readFileSync(registryFile, "utf8"));
    NodeFS.writeFileSync(registryFile, JSON.stringify({ ...saved, root: "old-location" }));
    const initial = await catalog();
    NodeAssert.equal(initial.root, root);
    NodeAssert.deepEqual(initial.entries, []);
    NodeAssert.equal(
      (await (await get("plugins/proof.json")).json()).installation,
      initial.installation,
    );
    NodeAssert.equal((await get(".plugins/installed.json")).status, 403);
    const run = (...args) =>
      NodeChildProcess.execFileSync(process.execPath, ["scripts/plugins.mjs", ...args], {
        cwd: web,
        stdio: "pipe",
      });
    run("install", "sample");
    const published = await catalog();
    NodeAssert.equal(published.installation, initial.installation);
    const item = published.entries[0];
    const url = "plugins/" + item.id + "/" + item.revision + "/index.js";
    const response = await get(url);
    NodeAssert.match(response.headers.get("content-type"), /javascript/);
    NodeAssert.deepEqual(
      Buffer.from(await response.arrayBuffer()),
      NodeFS.readFileSync(NodePath.join(source, "index.js")),
    );
    run("remove", item.id);
    NodeAssert.equal((await get(url)).status, 404);
    const counter = NodePath.join(web, "counter");
    NodeFS.cpSync(new URL("../examples/counter", import.meta.url), counter, { recursive: true });
    run("install", counter);
    const html = (await catalog()).entries[0];
    NodeAssert.deepEqual(html.files, [
      "plugin.json",
      "page.txt",
      "README.md",
      "mark.png",
      "screenshots/counter-light.png",
      "screenshots/counter-dark.png",
    ]);
    const base = "plugins/counter/" + html.revision + "/";
    const page = await get(base + "page.txt");
    NodeAssert.match(page.headers.get("content-type"), /^text\/plain/);
    NodeAssert.equal(page.headers.get("x-content-type-options"), "nosniff");
    NodeAssert.equal(
      await page.text(),
      NodeFS.readFileSync(NodePath.join(counter, "index.html"), "utf8"),
    );
    NodeAssert.equal((await get(base + "index.html")).status, 404);
    NodeFS.appendFileSync(NodePath.join(counter, "index.html"), "<!-- changed -->");
    NodeFS.writeFileSync(
      NodePath.join(web, "marketplace.json"),
      JSON.stringify({ plugins: [{ name: "demo", source: "./counter" }] }),
    );
    run("install", ".", "demo");
    const reinstalled = (await catalog()).entries;
    NodeAssert.equal(reinstalled.length, 1);
    NodeAssert.notEqual(reinstalled[0].revision, html.revision);
    NodeFS.writeFileSync(NodePath.join(counter, "index.js"), "");
    await NodeAssert.rejects(() => inspect(counter), /mixed/);
    NodeFS.unlinkSync(NodePath.join(counter, "index.js"));
    NodeFS.unlinkSync(NodePath.join(counter, "index.html"));
    NodeFS.symlinkSync("plugin.json", NodePath.join(counter, "index.html"));
    await NodeAssert.rejects(() => inspect(counter), /regular/);
    run("remove", "counter");
    NodeFS.copyFileSync(
      NodePath.join(bundledSrc, "entry.ts"),
      NodePath.join(root, "plugins/bundled/index.js"),
    );
    const develop = (...args) =>
      NodeChildProcess.execFileSync(process.execPath, ["scripts/plugins.mjs", ...args], {
        cwd: web,
        env: { ...process.env, T3_PLUGIN_DIR: NodePath.join(root, "plugins") },
      });
    develop("refresh");
    NodeAssert.equal(
      (await catalog()).entries.find((entry) => entry.id === "bundled").optional,
      true,
    );
    develop("remove", "bundled");
    NodeAssert.deepEqual((await catalog()).removed, ["bundled"]);
    develop("restore", "bundled");
    NodeAssert.equal((await catalog()).removed, undefined);
    run("refresh");
    NodeAssert.equal(
      (await catalog()).entries.some((entry) => entry.id === "bundled"),
      false,
    );
  },
);

NodeTest.test(
  "HTML tree and marketplace installs publish the same inert revision as a local install",
  async (t) => {
    const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "html-catalog-"));
    t.after(() => NodeFS.rmSync(dir, { recursive: true, force: true }));
    const checkout = NodePath.join(dir, "repo");
    const examples = NodePath.join(checkout, "apps/web/examples");
    NodeFS.cpSync(new URL("../examples", import.meta.url), examples, { recursive: true });
    const source = "https://github.com/example/plugins";
    const output = NodePath.join(dir, "output");
    for (const name of ["counter", "github-dashboard"]) {
      const tree = githubSource(source + "/tree/main/apps/web/examples/" + name);
      const root = pluginRoot(examples, name);
      NodeAssert.equal(root, NodePath.join(checkout, tree.folder));
      const local = await inspect(root);
      const item = await inspect(root, tree.remote);
      NodeAssert.equal(item.revision, local.revision);
      NodeAssert.equal(item.id, name);
      await publish(
        dir,
        {
          installation: "a".repeat(32),
          items: [{ ...item, path: NodePath.relative(dir, root), checkout: "repo" }],
        },
        output,
      );
      const published = NodePath.join(output, name, item.revision);
      NodeAssert.deepEqual(NodeFS.readdirSync(published).sort(), [
        "README.md",
        "mark.png",
        "page.txt",
        "plugin.json",
        "screenshots",
      ]);
      NodeAssert.deepEqual(
        NodeFS.readFileSync(NodePath.join(published, "page.txt")),
        NodeFS.readFileSync(NodePath.join(root, "index.html")),
      );
    }
  },
);
