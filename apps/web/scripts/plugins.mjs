import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { jsEntry, htmlEntry, parseCatalog, presentationImages } from "../src/plugins/catalog.ts";
import {
  inspectPackage,
  verifyImage,
  pluginMetadata,
  packageFiles,
  limit,
  jsLimit,
  imageLimit,
} from "../src/plugins/package.ts";

const web = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");
const local = NodePath.join(web, ".plugins");
const workspacePluginsDir = process.env.T3_PLUGIN_DIR;

function discoverBundledPlugins() {
  if (!workspacePluginsDir) return [];
  if (!NodePath.isAbsolute(workspacePluginsDir))
    throw Error("T3_PLUGIN_DIR must be an absolute path.");
  const result = [];
  for (const entry of NodeFS.readdirSync(workspacePluginsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = NodePath.join(workspacePluginsDir, entry.name);
    const manifestPath = NodePath.join(dir, "plugin.json");
    const entryPath = NodePath.join(dir, "src/entry.ts");
    if (!NodeFS.existsSync(manifestPath) || !NodeFS.existsSync(entryPath)) continue;
    const manifest = pluginMetadata(NodeFS.readFileSync(manifestPath, "utf8"));
    if (!NodeFS.existsSync(NodePath.join(dir, jsEntry)))
      throw Error("Build the plugin before starting development: " + dir);
    result.push({ id: manifest.id, dir });
  }
  return result.sort((a, b) => a.id.localeCompare(b.id));
}

const settings = NodePath.join(local, "installed.json");
const git = (cwd, ...args) =>
  NodeChildProcess.execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
const hash = (data) => NodeCrypto.createHash("sha256").update(data).digest("hex");
function save(path, value) {
  NodeFS.mkdirSync(NodePath.dirname(path), { recursive: true });
  const temp = path + "." + NodeCrypto.randomBytes(8).toString("hex");
  NodeFS.writeFileSync(temp, JSON.stringify(value, null, 2) + "\n", { flag: "wx" });
  NodeFS.renameSync(temp, path);
}
function inside(root, sub) {
  const path = NodeFS.realpathSync(NodePath.resolve(root, sub));
  const suffix = NodePath.relative(NodeFS.realpathSync(root), path);
  if (suffix.startsWith("..") || NodePath.isAbsolute(suffix))
    throw Error("Source must stay inside the checkout");
  return path;
}
// A source root may also contain a Git checkout, credentials and development files.
// Only dedicated local build directories may publish additional chunks and assets.
export async function inspect(dir, source) {
  const built = !source && NodePath.basename(dir) === "dist";
  return inspectFiles(dir, source, built);
}

function sourceName(html, name) {
  return html && name === "page.txt" ? htmlEntry : name;
}

function inspectFiles(dir, source, built, published = false) {
  const manifestPath = NodePath.join(dir, "plugin.json");
  if (!NodeFS.lstatSync(manifestPath, { throwIfNoEntry: false })?.isFile())
    throw Error("Missing plugin.json or not a regular file");
  const manifest = pluginMetadata(NodeFS.readFileSync(manifestPath, "utf8"));
  const html = manifest.format === "html";
  if (
    NodeFS.lstatSync(NodePath.join(dir, html ? jsEntry : htmlEntry), {
      throwIfNoEntry: false,
    })
  )
    throw Error("Unknown or mixed plugin format");
  const required = packageFiles(
    manifest,
    !!NodeFS.lstatSync(NodePath.join(dir, "README.md"), { throwIfNoEntry: false }),
  );
  const images = new Set(presentationImages(manifest));
  const resolve = (file) => NodePath.join(dir, sourceName(html && !published, file));
  const files =
    (built && !html) || (published && html)
      ? NodeFS.readdirSync(dir, { recursive: true, encoding: "utf8" })
          .map((name) => name.replaceAll("\\", "/"))
          .filter((name) => {
            const stat = NodeFS.lstatSync(NodePath.join(dir, name));
            if (!stat.isDirectory() && !stat.isFile())
              throw Error("Only regular files are supported");
            return stat.isFile();
          })
          .sort()
      : required;
  if (published && html && files.some((name) => !required.includes(name)))
    throw Error("Unexpected HTML package file");
  const orderedFiles = html ? required : files;
  for (const name of required) {
    const stat = NodeFS.lstatSync(resolve(name), { throwIfNoEntry: false });
    if (!stat)
      throw Error(
        "Missing " +
          NodePath.basename(resolve(name)) +
          " in " +
          dir +
          ". Select the plugin root or build it locally first.",
      );
    if (!stat.isFile()) throw Error("Only regular files are supported");
    if (
      NodeFS.realpathSync(resolve(name)) !==
      NodePath.resolve(NodeFS.realpathSync(dir), sourceName(html && !published, name))
    )
      throw Error("Plugin files must stay inside the plugin directory.");
    if (images.has(name) || name === "README.md") {
      if (inside(dir, name) !== NodePath.join(NodeFS.realpathSync(dir), name))
        throw Error("Presentation files must be regular files inside the plugin: " + name);
      if (stat.size > (name === "README.md" ? limit : imageLimit))
        throw Error("Plugin presentation file is too large: " + name);
    }
  }
  return inspectPackage(manifest, source, orderedFiles, (name) => {
    const bytes = NodeFS.readFileSync(resolve(name));
    if (images.has(name)) verifyImage(name, bytes);
    return bytes;
  });
}
export async function publish(dir, state, output) {
  const entries = await Promise.all(
    state.items.map(async (item) => {
      const root = item.checkout
        ? inside(NodePath.resolve(dir, item.checkout), NodePath.resolve(dir, item.path))
        : NodePath.resolve(dir, item.path);
      const entry = await inspect(root, item.source);
      if (entry.id !== item.id || entry.revision !== item.revision)
        throw Error(
          "Source changed for " +
            item.id +
            ". Review the changes and run plugins install on that directory again.",
        );
      return item.optional ? { ...entry, optional: true } : entry;
    }),
  );
  const catalog = parseCatalog({ installation: state.installation, entries });
  for (const [index, entry] of entries.entries()) {
    const target = NodePath.join(output, entry.id, entry.revision);
    if (!NodeFS.existsSync(target)) {
      const temp = target + ".stage-" + NodeCrypto.randomBytes(6).toString("hex");
      NodeFS.mkdirSync(temp, { recursive: true });
      for (const file of entry.files)
        NodeFS.cpSync(
          NodePath.join(dir, state.items[index].path, sourceName(entry.format === "html", file)),
          NodePath.join(temp, file),
        );
      if ((await inspectFiles(temp, undefined, true, true)).revision !== entry.revision)
        throw Error("Source changed during installation");
      NodeFS.renameSync(temp, target);
    }
    if ((await inspectFiles(target, undefined, true, true)).revision !== entry.revision)
      throw Error("Corrupt plugin output: " + target);
  }
  const removed =
    Array.isArray(state.removed) && state.removed.length > 0 ? state.removed : undefined;
  save(NodePath.join(output, "registry.json"), {
    ...catalog,
    ...(removed ? { removed } : {}),
    root: NodePath.resolve(dir, "../.."),
  });
}
export function githubSource(url) {
  const parsed = new URL(url);
  if (
    parsed.origin !== "https://github.com" ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  )
    throw Error("Use a public GitHub URL");
  const [owner, repo, tree, ref, ...parts] = parsed.pathname.replace(/\/$/, "").slice(1).split("/");
  if (
    !owner ||
    !repo ||
    [owner, repo].some((part) => !/^\w[\w.-]*$/.test(part)) ||
    (tree && (tree !== "tree" || !ref || !/^\w[\w.-]*$/.test(ref)))
  )
    throw Error("Expected a repository or tree URL");
  return { remote: "https://github.com/" + owner + "/" + repo, ref, folder: parts.join("/") };
}
export function pluginRoot(root, name) {
  if (!name) return root;
  const marketplace = JSON.parse(NodeFS.readFileSync(inside(root, "marketplace.json"), "utf8"));
  const plugin = marketplace.plugins.find((p) => p.name === name);
  if (typeof plugin?.source !== "string")
    throw Error("Expected a catalog entry with a local source");
  return inside(root, plugin.source);
}

function installSource(source, name) {
  if (!source?.trim())
    throw Error("Expected plugins install <directory or GitHub URL> [catalog entry]");
  if (NodePath.isAbsolute(source) || !/^[a-z][a-z0-9+.-]*:/i.test(source)) {
    const root = NodePath.resolve(web, source);
    if (!NodeFS.statSync(root, { throwIfNoEntry: false })?.isDirectory())
      throw Error("Plugin directory not found: " + root);
    return { dir: pluginRoot(root, name) };
  }
  const { remote, ref, folder } = githubSource(source);
  const checkout = NodePath.join(local, "sources", hash(remote).slice(0, 16));
  if (!NodeFS.existsSync(checkout)) {
    NodeFS.mkdirSync(NodePath.dirname(checkout), { recursive: true });
    git(local, "clone", ...(ref ? ["--branch", ref] : []), "--", remote, checkout);
  }
  if (
    git(checkout, "remote", "get-url", "origin") !== remote ||
    (ref && git(checkout, "branch", "--show-current") !== ref)
  )
    throw Error("Check the existing source checkout and branch");
  const commit = git(checkout, "rev-parse", "HEAD");
  const root = inside(checkout, folder);
  return {
    dir: pluginRoot(root, name),
    origin: {
      source: remote + "@" + commit,
      checkout: NodePath.relative(web, checkout),
      base: commit,
    },
  };
}

function validateClientBuild(dir, entry) {
  if (entry.format !== "html") {
    const allowed = new Set(packageFiles(entry, true));
    if (
      entry.files.some((file) => !allowed.has(file)) ||
      NodeFS.statSync(NodePath.join(dir, jsEntry)).size > jsLimit
    )
      throw Error(
        entry.id + " must ship a single index.js of at most 2 MiB for client installation.",
      );
  }
}

async function main([command, arg, extra]) {
  NodeFS.mkdirSync(local, { recursive: true });
  const replaceHost = command === "refresh" && arg === "--host";
  const bundled = replaceHost ? [] : discoverBundledPlugins();
  const bundledById = new Map(bundled.map((plugin) => [plugin.id, plugin]));
  const state = NodeFS.existsSync(settings)
    ? JSON.parse(NodeFS.readFileSync(settings, "utf8"))
    : { installation: NodeCrypto.randomBytes(16).toString("hex"), items: [] };
  // Browse entries belong to the selected development directory, never the next release.
  state.items = state.items.filter((item) => !item.optional);
  const removedSet = new Set(Array.isArray(state.removed) ? state.removed : []);
  const syncRemoved = () => {
    if (removedSet.size > 0) state.removed = [...removedSet].sort();
    else delete state.removed;
  };
  const put = async (dir, origin = {}) => {
    const entry = await inspect(dir, origin.source);
    if (origin.optional) validateClientBuild(dir, entry);
    const bundledEntry = bundledById.get(entry.id);
    if (bundledEntry && NodePath.resolve(dir) !== bundledEntry.dir)
      throw Error(`The ${entry.id} ID is reserved for the bundled plugin.`);
    if (origin.expected && origin.expected !== entry.id) throw Error("Update changed plugin ID");
    const existing = state.items.find((item) => item.id === entry.id);
    if (existing && NodePath.resolve(web, existing.path) !== NodePath.resolve(dir))
      throw Error("Duplicate plugin ID: " + entry.id);
    const { expected: _expected, ...metadata } = origin;
    const item = {
      ...existing,
      ...metadata,
      id: entry.id,
      path: NodePath.relative(web, dir),
      revision: entry.revision,
    };
    if (existing) Object.assign(existing, item);
    else state.items.push(item);
    return entry;
  };
  if (command === "remove") {
    if (!arg || (!bundledById.has(arg) && !state.items.some((item) => item.id === arg)))
      throw Error("Unknown plugin");
    state.items = state.items.filter((item) => item.id !== arg);
    if (bundledById.has(arg)) {
      removedSet.add(arg);
      syncRemoved();
    }
  } else if (command === "restore") {
    const plugin = arg ? bundledById.get(arg) : undefined;
    if (!plugin) throw Error("Unknown bundled plugin");
    removedSet.delete(plugin.id);
    syncRemoved();
  } else if (command === "install") {
    const { dir, origin } = installSource(arg, extra);
    const entry = await put(dir, origin);
    if (removedSet.delete(entry.id)) syncRemoved();
  } else if (command === "check" || command === "update") {
    const item = state.items.find((item) => item.id === arg);
    if (!item?.checkout) throw Error("Use the source project's Git workflow for this plugin.");
    const cwd = NodePath.resolve(web, item.checkout);
    const remote = git(cwd, "remote", "get-url", "origin");
    if (remote + "@" + item.base !== item.source)
      throw Error("Checkout origin changed. Review the source before updating.");
    git(cwd, "fetch", "origin");
    const head = git(cwd, "rev-parse", "HEAD");
    const upstream = git(cwd, "rev-parse", "@{upstream}");
    const changes = git(cwd, "status", "--porcelain");
    console.log({ head, upstream, changes, base: item.base });
    if (command === "check") return;
    if (
      (await inspect(inside(cwd, NodePath.resolve(web, item.path)), item.source)).revision !==
        item.revision ||
      changes ||
      head !== item.base ||
      state.items.some((other) => other !== item && other.checkout === item.checkout)
    )
      throw Error("Customized or shared checkout. Review and integrate with an agent.");
    git(cwd, "merge", "--ff-only", upstream);
    if (git(cwd, "rev-parse", "HEAD") !== upstream)
      throw Error("Source diverged. Ask an agent to review.");
    await put(inside(cwd, NodePath.resolve(web, item.path)), {
      expected: arg,
      base: upstream,
      source: git(cwd, "remote", "get-url", "origin") + "@" + upstream,
    });
  } else if (command !== "refresh")
    throw Error(
      "Expected install <directory or GitHub URL> [catalog entry], check, update, remove, restore <id> or refresh.",
    );
  for (const plugin of bundled) {
    if (!removedSet.has(plugin.id)) await put(plugin.dir, { optional: true });
  }
  const staging = NodePath.join(local, "host");
  const live = NodePath.join(web, "dist");
  const dist = NodePath.join(replaceHost ? staging : live, "plugins");
  const proof = NodePath.join(dist, "proof.json");
  NodeFS.mkdirSync(dist, { recursive: true });
  if (!NodeFS.existsSync(proof)) save(proof, { installation: state.installation });
  await publish(web, state, dist);
  if (replaceHost) {
    if (!NodeFS.existsSync(NodePath.join(staging, "index.html")))
      throw Error("Missing staged frontend.");
    const backup = NodePath.join(local, "previous-host");
    if (NodeFS.existsSync(backup))
      throw Error("Review the previous-host recovery folder before replacing the build.");
    const previous = NodeFS.existsSync(live);
    if (previous) NodeFS.renameSync(live, backup);
    try {
      NodeFS.renameSync(staging, live);
    } catch (error) {
      if (previous) NodeFS.renameSync(backup, live);
      throw error;
    }
    if (previous) NodeFS.rmSync(backup, { recursive: true });
  }
  save(settings, { ...state, items: state.items.filter((item) => !item.optional) });
  console.log(state.items.map((item) => item.id + " " + item.revision.slice(0, 12)).join("\n"));
}
if (import.meta.main) await main(process.argv.slice(2));
