import * as NodeChildProcess from "node:child_process";
import * as NodeEvents from "node:events";
import lockfile from "proper-lockfile";
import * as NodeModule from "node:module";
import * as NodeAssert from "node:assert/strict";
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeTest from "node:test";
import JSZip from "jszip";
import { copyPath, selectedFrontend } from "./activation.mjs";
import { install as runInstaller } from "./installer.mjs";

const install = (root, options) => runInstaller(root, { confirm: async () => true, ...options });

const first = "0.0.0-20261228.9";
const second = "0.0.0-20261228.10";
async function setup(t) {
  const root = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "frontend test "));
  t.after(() => NodeFSP.rm(root, { recursive: true, force: true }));
  const path = (name) => NodePath.join(root, name);
  const version = (name = "current") => NodeFSP.readFile(path(name + "/VERSION.txt"), "utf8");
  async function update(release, edit = () => {}) {
    return install(root, {
      getLatest: async () => ({ version: release, size: 123 }),
      getArchive: async (_, file) => {
        const zip = new JSZip();
        const dir = zip.folder("t3code-plugins");
        dir.file("VERSION.txt", release);
        dir.file("index.html", '<script type="module" src="/assets/entry.js"></script>');
        dir.file("assets/entry.js", "export {}");
        dir.file("third-party-licenses.json", '{"entries":[{}]}');
        dir.file(
          "plugins/registry.json",
          '{"installation":"42d30981c4e34beb9a059d59c145a073","entries":[]}',
        );
        edit(zip, dir);
        await NodeFSP.writeFile(
          file,
          await zip.generateAsync({ type: "nodebuffer", platform: "UNIX" }),
        );
      },
    });
  }
  return { root, path, version, update };
}

NodeTest.test(
  "install, update by numeric run, skip duplicates and downgrades, roll back offline",
  async (t) => {
    const { root, version, update } = await setup(t);
    await update(first);
    await NodeAssert.rejects(install(root, { rollback: true }), /No previous/);
    await update(second);
    NodeAssert.equal(await version(), second);
    NodeAssert.equal(await version("previous"), first);
    for (const v of [first, second]) await update(v, () => NodeAssert.fail("unexpected download"));
    await install(root, { rollback: true });
    NodeAssert.equal(await version(), first);
    NodeAssert.equal(await version("previous"), second);
    NodeAssert.deepEqual((await NodeFSP.readdir(root)).sort(), ["current", "previous"]);
  },
);

NodeTest.test("refuses unmanaged and linked destinations", async (t) => {
  const { path, update } = await setup(t);
  await NodeFSP.mkdir(path("current"));
  await NodeAssert.rejects(update(first), /unmanaged/);
  await NodeFSP.rename(path("current"), path("other"));
  await NodeFSP.symlink(path("other"), path("current"), "junction");
  await NodeAssert.rejects(update(first), /real directory/);
  NodeAssert.deepEqual(await NodeFSP.readdir(path("other")), []);
});

NodeTest.test(
  "recovers either side of an interrupted swap and rejects concurrent runs",
  async (t) => {
    const { root, path, version, update } = await setup(t);
    await update(first);
    await NodeFSP.rename(path("current"), path("outgoing"));
    await update(first);
    NodeAssert.equal(await version(), first);
    await update(second);
    await NodeFSP.rename(path("current"), path("outgoing"));
    await NodeFSP.rename(path("previous"), path("current"));
    await install(root, {
      getLatest: async () => {
        await NodeAssert.rejects(update(second), /locked/);
        return { version: first, size: 123 };
      },
    });
    NodeAssert.equal(await version(), first);
    NodeAssert.equal(await version("previous"), second);
  },
);

NodeTest.test("rejects invalid releases before changing the live directory", async (t) => {
  const { root, version, update } = await setup(t);
  await update(first);
  for (const edit of [
    (zip) => zip.file("outside", "wrong root"),
    (zip) => zip.file("t3code-plugins/../outside", "escape"),
    (_, dir) => dir.file("link", "target", { unixPermissions: 0o120777 }),
    (_, dir) => dir.file("plugins/registry.json", "{}"),
    (_, dir) => dir.file("VERSION.txt", first),
    (_, dir) => dir.remove("assets/entry.js"),
  ]) {
    await NodeAssert.rejects(update(second, edit));
    NodeAssert.equal(await version(), first);
    NodeAssert.deepEqual(await NodeFSP.readdir(root), ["current"]);
  }
});

NodeTest.test("pins both assets and rejects a bad checksum or interrupted download", async (t) => {
  const { root, update, version } = await setup(t);
  await update(first);
  const url =
    "https://github.com/ChrisLally/t3code-plugins/releases/download/frontend-v" +
    second +
    "/t3code-plugins.zip";
  let interrupted = false;
  t.mock.method(globalThis, "fetch", async (input) => {
    if (input.endsWith("/releases/latest"))
      return Response.json({
        tag_name: "frontend-v" + second,
        assets: [{ name: "t3code-plugins.zip", size: 4 }],
      });
    if (input === url + ".sha256")
      return new Response(
        NodeCrypto.createHash("sha256").update("good").digest("hex") + "  t3code-plugins.zip\n",
      );
    NodeAssert.equal(input, url);
    if (interrupted) throw Error("interrupted");
    return new Response("bad");
  });
  const cancelled = await install(root, {
    confirm: async ({ current, version, size, live }) => {
      NodeAssert.equal(current, first);
      NodeAssert.equal(version, second);
      NodeAssert.equal(size, 4);
      NodeAssert.equal(live, NodePath.join(root, "current"));
      return false;
    },
  });
  NodeAssert.equal(cancelled.status, "cancelled");
  NodeAssert.equal(globalThis.fetch.mock.callCount(), 1);
  NodeAssert.equal(await version(), first);
  await NodeAssert.rejects(install(root), /checksum mismatch/);
  interrupted = true;
  await NodeAssert.rejects(install(root), /interrupted/);
  NodeAssert.equal(await version(), first);
  NodeAssert.deepEqual(await NodeFSP.readdir(root), ["current"]);
});

NodeTest.test("rejects an oversized declared entry before extracting it", async (t) => {
  const { root } = await setup(t);
  await NodeAssert.rejects(
    install(root, {
      getLatest: async () => ({ version: first, size: 123 }),
      getArchive: async (_, file) => {
        const zip = new JSZip();
        zip.file("t3code-plugins/large", "x", { createFolders: false, compression: "DEFLATE" });
        const bytes = await zip.generateAsync({ type: "nodebuffer" });
        const directory = bytes.indexOf(Buffer.from([80, 75, 1, 2]));
        bytes.writeUInt32LE(513 * 1024 * 1024, directory + 24);
        await NodeFSP.writeFile(file, bytes);
      },
    }),
    /too large/,
  );
  NodeAssert.deepEqual(await NodeFSP.readdir(root), []);
});

NodeTest.test("restores the live build when the staged rename fails", async (t) => {
  const { path, update, version, root } = await setup(t);
  await update(first);
  const rename = NodeFSP.rename;
  const mock = t.mock.method(NodeFSP.default, "rename", async (from, to) => {
    if (NodePath.basename(from) === "build" && to === path("current"))
      throw Error("destination locked");
    return rename(from, to);
  });
  NodeModule.syncBuiltinESMExports();
  try {
    await NodeAssert.rejects(update(second), /destination locked/);
    NodeAssert.equal(await version(), first);
    NodeAssert.deepEqual(await NodeFSP.readdir(root), ["current"]);
  } finally {
    mock.mock.restore();
    NodeModule.syncBuiltinESMExports();
  }
});

NodeTest.test("reclaims an abandoned lock after a forced exit", async (t) => {
  const { root, path, update, version } = await setup(t);
  await update(first);
  const child = NodeChildProcess.spawn(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `
    import {install} from "./installer.mjs";
    await install(process.argv[1], {getLatest: async () => {
      process.send("locked");
      return new Promise(() => setInterval(() => {}, 60000));
    }});
  `,
      root,
    ],
    { cwd: new URL(".", import.meta.url), stdio: ["ignore", "ignore", "inherit", "ipc"] },
  );
  const exited = NodeEvents.once(child, "exit");
  try {
    await NodeEvents.once(child, "message", { signal: AbortSignal.timeout(10000) });
    await NodeAssert.rejects(update(second), /locked/);
  } finally {
    child.kill("SIGKILL");
    await exited;
  }
  await NodeAssert.rejects(update(second), /locked/);
  const stale = new Date("2020-01-01T00:00:00Z");
  await NodeFSP.utimes(path("install.lock"), stale, stale);
  await update(second);
  NodeAssert.equal(await version(), second);
  NodeAssert.equal(await version("previous"), first);
});

NodeTest.test(
  "lost ownership cancels the update without releasing the new owner's lock",
  async (t) => {
    const { root, update, version } = await setup(t);
    await update(first);
    let compromise;
    const release = t.mock.fn();
    t.mock.method(lockfile, "lock", async (_, options) => {
      compromise = options.onCompromised;
      return release;
    });
    await NodeAssert.rejects(
      install(root, {
        getLatest: async (signal) => {
          compromise(Error("lock replaced"));
          NodeAssert.ok(signal.aborted);
          return { version: second, size: 123 };
        },
      }),
      /lost its lock/,
    );
    NodeAssert.equal(release.mock.callCount(), 0);
    NodeAssert.equal(await version(), first);
  },
);

NodeTest.test(
  "activation follows the exact Desktop selection and leaves settings untouched",
  async (t) => {
    const { root, path, update } = await setup(t);
    await update(first);
    const directory = path("current");
    const real = await NodeFSP.realpath(directory);
    NodeAssert.equal(await selectedFrontend(directory, root, {}), false);
    for (const [folder, env] of [
      [".t3/userdata", {}],
      [".t3/dev", { VITE_DEV_SERVER_URL: "https://dev.example" }],
      ["custom/userdata", { T3CODE_HOME: "~/custom" }],
      ["profile/userdata", { T3CODE_HOME: path("profile") }],
    ]) {
      await NodeFSP.mkdir(path(folder), { recursive: true });
      const file = path(folder + "/desktop-settings.json");
      for (const customFrontend of [
        null,
        { server: "https://dev.example" },
        { directory: path("other") },
        { directory: real },
      ]) {
        const data = JSON.stringify({ customFrontend });
        await NodeFSP.writeFile(file, data);
        NodeAssert.equal(
          await selectedFrontend(directory, root, env),
          customFrontend?.directory === real,
        );
        NodeAssert.equal(await NodeFSP.readFile(file, "utf8"), data);
      }
      await NodeFSP.writeFile(file, "{");
      NodeAssert.equal(await selectedFrontend(directory, root, env), undefined);
    }
  },
);

NodeTest.test("clipboard tools receive the literal path on stdin and report failures", () => {
  const directory = "Chris's folder $(example) 日本語";
  for (const [platform, env, command] of [
    ["darwin", {}, "/usr/bin/pbcopy"],
    ["win32", { SystemRoot: "C:\\Windows" }, "C:\\Windows\\System32\\clip.exe"],
    ["linux", { WAYLAND_DISPLAY: "wayland-0" }, "wl-copy"],
    ["linux", { DISPLAY: ":0" }, "xclip"],
  ]) {
    NodeAssert.equal(
      copyPath(directory, platform, env, (exe, args, options) => {
        NodeAssert.equal(exe, command);
        NodeAssert.deepEqual(args, command === "xclip" ? ["-selection", "clipboard"] : []);
        NodeAssert.equal(
          options.input.toString(platform === "win32" ? "utf16le" : "utf8"),
          directory,
        );
        return { status: 0 };
      }),
      true,
    );
  }
  NodeAssert.equal(copyPath(directory, "linux", {}, NodeAssert.fail), false);
  NodeAssert.equal(
    copyPath(directory, "darwin", {}, () => ({ status: 1 })),
    false,
  );
});

for (const allowNewer of [false, true])
  NodeTest.test(
    allowNewer
      ? "background mode pins the newest frontend above the approved minimum"
      : "exact approvals still require the selected release",
    async (t) => {
      const { path, update } = await setup(t);
      const installed = "0.0.0-20261228.8";
      await update(installed);
      const home = path("home");
      const managed = NodePath.join(home, ".t3", "frontends", "t3code-plugins");
      const current = NodePath.join(managed, "current");
      await NodeFSP.mkdir(managed, { recursive: true });
      await NodeFSP.rename(path("current"), current);
      await update(second);
      const zip = new JSZip();
      for (const file of [
        "index.html",
        "assets/entry.js",
        "third-party-licenses.json",
        "VERSION.txt",
        "plugins/registry.json",
      ]) {
        zip.file("t3code-plugins/" + file, await NodeFSP.readFile(path("current/" + file)));
      }
      const bytes = await zip.generateAsync({ type: "nodebuffer" });
      const digest = NodeCrypto.createHash("sha256").update(bytes).digest("hex");
      await NodeFSP.writeFile(
        path("mock.mjs"),
        `
    const bytes=Buffer.from("${bytes.toString("base64")}","base64");
    globalThis.fetch=async url=>url.endsWith("/latest")?
      Response.json({tag_name:"v${second}",assets:[{name:"t3code-plugins.zip",size:bytes.length}]}):
      url.endsWith(".sha256")?new Response("${digest}  t3code-plugins.zip"):new Response(bytes);
  `,
      );
      const run = (to) =>
        NodeChildProcess.spawnSync(
          process.execPath,
          [
            "--import",
            path("mock.mjs"),
            NodePath.join(import.meta.dirname, "cli.mjs"),
            "--yes",
            "--json",
          ],
          {
            encoding: "utf8",
            env: {
              ...process.env,
              HOME: home,
              USERPROFILE: home,
              T3CODE_HOME: "",
              VITE_DEV_SERVER_URL: "",
              T3_PLUGINS_FROM: installed,
              T3_PLUGINS_TO: allowNewer ? undefined : to,
              T3_PLUGINS_MINIMUM: allowNewer ? to : undefined,
            },
          },
        );
      NodeAssert.equal(run(second).status, 1);
      const state = NodePath.join(home, ".t3", "userdata");
      await NodeFSP.mkdir(state);
      await NodeFSP.writeFile(
        NodePath.join(state, "desktop-settings.json"),
        JSON.stringify({ customFrontend: { directory: await NodeFSP.realpath(current) } }),
      );
      NodeAssert.equal(run("0.0.0-20261228.11").status, 1);
      if (!allowNewer) NodeAssert.equal(run(first).status, 1);
      NodeAssert.equal(
        await NodeFSP.readFile(NodePath.join(current, "VERSION.txt"), "utf8"),
        installed,
      );
      const result = run(allowNewer ? first : second);
      NodeAssert.equal(result.status, 0, result.stderr);
      NodeAssert.deepEqual(
        result.stdout
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line).frontendUpdate),
        [
          "checking",
          ...(allowNewer ? ["selected"] : []),
          "downloading",
          "verifying",
          "installing",
          "ready",
        ],
      );
      for (const line of result.stdout.trim().split("\n").slice(1))
        NodeAssert.equal(JSON.parse(line).version, second);
      NodeAssert.equal(
        await NodeFSP.readFile(NodePath.join(current, "VERSION.txt"), "utf8"),
        second,
      );
      NodeAssert.equal(
        await NodeFSP.readFile(NodePath.join(managed, "previous", "VERSION.txt"), "utf8"),
        installed,
      );
    },
  );
