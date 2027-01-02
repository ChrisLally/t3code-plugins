import { jsEntry, htmlEntry, pluginNamespace } from "../src/plugins/catalog.ts";
import { writePluginFixture, writeCatalogFixture } from "./pluginFixtures.ts";
import * as NodeChildProcess from "node:child_process";
import * as NodeTest from "node:test";
import * as NodeAssert from "node:assert/strict";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeFS from "node:fs";
import { catalogReleases } from "./catalog-releases.mjs";
import { pluginRoot, inspect, publish, githubSource } from "./plugins.mjs";
NodeTest.test(
  "repository and catalog installs publish only runtime and presentation files",
  async (t) => {
    const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "plugin-root-"));
    t.after(() => NodeFS.rmSync(dir, { recursive: true, force: true }));
    const root = NodePath.join(dir, "repo");
    const reserved = NodePath.join(dir, "reserved");
    writePluginFixture(reserved, "plugin-manager");
    await NodeAssert.rejects(inspect(reserved), /reserved/);
    writePluginFixture(root);

    NodeFS.mkdirSync(NodePath.join(root, ".git"));
    NodeFS.writeFileSync(NodePath.join(root, ".env"), "private");
    NodeFS.writeFileSync(NodePath.join(root, "README.md"), "About this plugin");
    const entry = await inspect(root);
    NodeFS.writeFileSync(
      NodePath.join(dir, "marketplace.json"),
      JSON.stringify({
        plugins: [
          { name: "notes", source: "./repo" },
          { name: "released", source: { source: "git-subdir", path: "repo", sha: "a".repeat(40) } },
          { name: "outside", source: ".." },
        ],
      }),
    );
    NodeAssert.equal(pluginRoot(root), root);
    NodeAssert.equal(pluginRoot(dir, "notes"), root);
    NodeAssert.equal(pluginRoot(dir, "released"), root);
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
      NodeFS.readdirSync(NodePath.join(output, entry.id, entry.revision), {
        recursive: true,
        encoding: "utf8",
      })
        .map((name) => name.split(NodePath.sep).join("/"))
        .sort(),
      ["README.md", pluginNamespace, jsEntry, pluginNamespace + "/mark.png", "plugin.json"],
    );
    const icon = NodePath.join(root, pluginNamespace + "/mark.png");
    NodeFS.writeFileSync(icon, "not an image");
    await NodeAssert.rejects(() => inspect(root), /image format/);
    NodeFS.unlinkSync(NodePath.join(root, jsEntry));
    await NodeAssert.rejects(() => inspect(root), /Missing index.js/);
  },
);

NodeTest.test("local dist builds publish additional chunks", async (t) => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "plugin-build-"));
  t.after(() => NodeFS.rmSync(dir, { recursive: true, force: true }));
  const dist = NodePath.join(dir, "dist");
  writePluginFixture(dist);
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

NodeTest.test("protect the last revision and preserve source on removal", async (t) => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "plugin-"));
  t.after(() => NodeFS.rmSync(dir, { force: true, recursive: true }));
  const source = NodePath.join(dir, "source"),
    output = NodePath.join(dir, "plugins");
  writePluginFixture(source);
  const entry = await inspect(source);
  const state = { installation: "a".repeat(32), items: [{ ...entry, path: "source" }] };
  await publish(dir, state, output);
  const manifest = () =>
    JSON.parse(NodeFS.readFileSync(NodePath.join(output, "registry.json"), "utf8"));
  NodeFS.writeFileSync(NodePath.join(source, jsEntry), "// custom edit");
  await NodeAssert.rejects(() => publish(dir, state, output), /Source changed/);
  NodeAssert.equal(manifest().entries[0].revision, entry.revision);
  await publish(dir, { ...state, items: [] }, output);
  NodeAssert.deepEqual(manifest().entries, []);
  NodeAssert.equal(NodeFS.readFileSync(NodePath.join(source, jsEntry), "utf8"), "// custom edit");
  NodeFS.renameSync(NodePath.join(source, jsEntry), NodePath.join(source, "other.js"));
  NodeFS.symlinkSync(NodePath.join(source, "other.js"), NodePath.join(source, jsEntry));
  await NodeAssert.rejects(() => inspect(source), /regular files/);
});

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
      "src/plugins/releaseVersion.ts",
      "src/plugins/manager/managerIdentity.ts",
    ]) {
      NodeFS.cpSync(new URL("../" + file, import.meta.url), NodePath.join(web, file));
    }
    const source = NodePath.join(web, "sample");
    writePluginFixture(source);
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
        env: { ...process.env, VITE_PLUGINS_RELEASE: "0.0.0-20270101.25" },
        stdio: "pipe",
      });
    run("install", "sample");
    const published = await catalog();
    NodeAssert.equal(published.installation, initial.installation);
    const item = published.entries[0];
    const url =
      "plugins/" + item.id + "/" + item.revision + "/com.christopherlally.t3code-plugins/index.js";
    const response = await get(url);
    NodeAssert.match(response.headers.get("content-type"), /javascript/);
    NodeAssert.deepEqual(
      Buffer.from(await response.arrayBuffer()),
      NodeFS.readFileSync(NodePath.join(source, jsEntry)),
    );
    run("remove", item.id);
    NodeAssert.equal((await get(url)).status, 404);
    const counter = NodePath.join(web, "counter");
    writePluginFixture(counter, "counter", true);
    run("install", counter);
    const html = (await catalog()).entries[0];
    NodeAssert.deepEqual(html.files, [
      "plugin.json",
      "page.txt",
      "README.md",
      pluginNamespace + "/mark.png",
      pluginNamespace + "/screenshots/counter-light.png",
      pluginNamespace + "/screenshots/counter-dark.png",
    ]);
    const base = "plugins/counter/" + html.revision + "/";
    const page = await get(base + "page.txt");
    NodeAssert.match(page.headers.get("content-type"), /^text\/plain/);
    NodeAssert.equal(page.headers.get("x-content-type-options"), "nosniff");
    NodeAssert.equal(
      await page.text(),
      NodeFS.readFileSync(NodePath.join(counter, htmlEntry), "utf8"),
    );
    NodeAssert.equal((await get(base + htmlEntry)).status, 404);
    NodeFS.appendFileSync(NodePath.join(counter, htmlEntry), "<!-- changed -->");
    NodeFS.writeFileSync(
      NodePath.join(web, "marketplace.json"),
      JSON.stringify({ plugins: [{ name: "demo", source: "./counter" }] }),
    );
    run("install", ".", "demo");
    const reinstalled = (await catalog()).entries;
    NodeAssert.equal(reinstalled.length, 1);
    NodeAssert.notEqual(reinstalled[0].revision, html.revision);
    NodeFS.writeFileSync(NodePath.join(counter, jsEntry), "");
    await NodeAssert.rejects(() => inspect(counter), /mixed/);
    NodeFS.unlinkSync(NodePath.join(counter, jsEntry));
    NodeFS.unlinkSync(NodePath.join(counter, htmlEntry));
    NodeFS.symlinkSync("plugin.json", NodePath.join(counter, htmlEntry));
    await NodeAssert.rejects(() => inspect(counter), /regular/);
    run("remove", "counter");
    NodeAssert.deepEqual((await catalog()).entries, []);
  },
);

NodeTest.test(
  "HTML tree and marketplace installs publish the same inert revision as a local install",
  async (t) => {
    const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "html-catalog-"));
    t.after(() => NodeFS.rmSync(dir, { recursive: true, force: true }));
    const checkout = NodePath.join(dir, "repo");
    writeCatalogFixture(checkout);
    const source = "https://github.com/example/plugins";
    const output = NodePath.join(dir, "output");
    for (const name of ["counter", "github-dashboard"]) {
      const tree = githubSource(source + "/tree/main/plugins/" + name);
      const root = pluginRoot(checkout, name);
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
        pluginNamespace,
        "page.txt",
        "plugin.json",
      ]);
      NodeAssert.deepEqual(
        NodeFS.readFileSync(NodePath.join(published, "page.txt")),
        NodeFS.readFileSync(NodePath.join(root, htmlEntry)),
      );
    }
  },
);

NodeTest.test(
  "release GT cache reuses only intact rewrites for the same source and path",
  async (t) => {
    const { cacheGtTransforms } = await import("../vite/gtReleaseCache.ts");
    const { vite } = await import("@generaltranslation/compiler");
    const web = NodePath.resolve(import.meta.dirname, "..");
    const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "gt-cache-"));
    t.after(() => NodeFS.rmSync(dir, { recursive: true, force: true }));
    const id = NodePath.join(web, "src/message.tsx").replaceAll("\\", "/");
    const input = 'import { T } from "gt-react"; export const view = <T>Hello</T>;';
    const config = { command: "build", build: { sourcemap: false } };
    function compiler() {
      const plugin = vite({
        gtConfig: JSON.parse(NodeFS.readFileSync(NodePath.join(web, "gt.config.json"), "utf8")),
      });
      plugin.configResolved(config);
      const calls = t.mock.method(plugin.transform, "handler");
      const cached = cacheGtTransforms(plugin, web, dir);
      return {
        calls: calls.mock,
        run: (code, path = id) => cached.transform.handler.call({}, code, path),
      };
    }
    const cold = compiler();
    const original = await cold.run(input);
    NodeAssert.match(original.code, /_hash/);
    const warm = compiler();
    NodeAssert.deepEqual(await warm.run(input), original);
    NodeAssert.equal(warm.calls.callCount(), 0);
    const [entry] = NodeFS.readdirSync(dir);
    NodeFS.truncateSync(NodePath.join(dir, entry), 80);
    NodeAssert.deepEqual(await warm.run(input), original);
    NodeAssert.notDeepEqual(await warm.run(input.replace("Hello", "Goodbye")), original);
    await warm.run(input, id.replace("message.tsx", "other.tsx"));
    NodeAssert.equal(warm.calls.callCount(), 3);
  },
);

NodeTest.test("frontend releases use only valid catalog commits from main", (t) => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "catalog-releases-"));
  t.after(() => NodeFS.rmSync(root, { recursive: true, force: true }));
  const identity = ["-c", "user.name=Test", "-c", "user.email=test@example.com"];
  const git = (...args) =>
    NodeChildProcess.execFileSync("git", [...identity, "-c", "commit.gpgsign=false", ...args], {
      cwd: root,
      encoding: "utf8",
      stdio: "pipe",
    }).trim();
  const list = (source) => {
    NodeFS.writeFileSync(
      NodePath.join(root, "marketplace.json"),
      JSON.stringify({ plugins: [{ name: "plugin-manager", source }] }),
    );
    git("add", ".");
    git("commit", "--quiet", "--allow-empty", "-m", "Change");
    return git("rev-parse", "HEAD");
  };
  const release = (sha) => ({
    source: "git-subdir",
    url: "https://github.com/ChrisLally/t3code-plugin-catalog.git",
    path: "plugins/plugin-manager",
    sha,
  });
  git("init", "--quiet", "--initial-branch", "main");
  const first = list("./plugins/plugin-manager");
  NodeAssert.equal(catalogReleases(root).manager, first);
  list(release(first));
  NodeAssert.equal(catalogReleases(root).manager, first);
  for (const sha of [undefined, "", "main", "--upload-pack=id"]) {
    list(release(sha));
    NodeAssert.throws(() => catalogReleases(root), /Invalid catalog entry/);
  }
  git("checkout", "--quiet", "--orphan", "fork");
  NodeFS.writeFileSync(NodePath.join(root, "fork.txt"), "Unmerged");
  const fork = list("./plugins/plugin-manager");
  git("checkout", "--quiet", "main");
  list(release(fork));
  NodeAssert.throws(() => catalogReleases(root), /not on the catalog/);
});
