import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import { compatibilityError } from "../src/plugins/releaseVersion.ts";
import { jsEntry, parsePacks } from "../src/plugins/catalog.ts";
import { managerId, managerVersion } from "../src/plugins/managerIdentity.ts";
import { checkImports } from "../src/plugins/hostImports.ts";
import { pluginMetadata, jsLimit } from "../src/plugins/package.ts";

const [, , inventory, catalog] = process.argv;
const { modules, version } = JSON.parse(NodeFS.readFileSync(inventory, "utf8"));
// Mirror the loader's namespace shape without importing the frontend or executing plugins.
const namespaces = Object.fromEntries(
  Object.entries(modules)
    .filter(([, mod]) => mod.loading === "static")
    .map(([path, mod]) => [path, Object.fromEntries(mod.exports.map((name) => [name, true]))]),
);
function git(...args) {
  return NodeChildProcess.execFileSync("git", args, {
    cwd: catalog,
    encoding: "utf8",
    maxBuffer: jsLimit,
  });
}
const sha = git("rev-parse", "HEAD").trim();
const read = (path) => git("show", sha + ":" + path);
console.log(`Checking static imports for frontend ${version} against catalog ${sha}`);
const { plugins, packs } = JSON.parse(read("marketplace.json"));
if (!Array.isArray(plugins) || !plugins.length) throw Error("Empty plugin catalog");
parsePacks(packs, new Set(plugins.map((p) => p.name)));
const roots = new Map();
for (const { name, source } of plugins) {
  const root = source.replace(/^\.\//, "");
  if (!name || !root || roots.has(root)) throw Error("Invalid catalog entry: " + source);
  roots.set(root, name);
}
// Include plugins under development before they appear in the public listing.
for (const path of git("ls-tree", "-r", "--name-only", sha, "plugins").split("\n")) {
  const root = /^(plugins\/[^/]+)\/plugin\.json$/.exec(path)?.[1];
  if (root && !roots.has(root)) roots.set(root, undefined);
}
roots.set("templates/react-surface", "react-surface");
for (const [root, name] of roots) {
  try {
    const plugin = pluginMetadata(read(root + "/plugin.json"));
    const issue = compatibilityError(plugin.minFrontendVersion, version);
    if (issue) throw Error(issue);
    if (name && plugin.id !== name) throw Error("Manifest name differs from " + name);
    // The manager uses private imports linked by Vite from this same checkout.
    if (root === "plugins/" + managerId) {
      if (name) throw Error("Plugin Manager must stay out of the marketplace.");
      managerVersion({ item: plugin });
      console.log("SKIP plugin-manager (private imports checked by Vite)");
      continue;
    }
    if (plugin.format === "html") {
      console.log(`SKIP ${plugin.id} (HTML)`);
      continue;
    }
    const checked = checkImports(
      plugin,
      read(root + "/" + jsEntry),
      plugin.hostModules ? namespaces : {},
    );
    if (!checked && plugin.hostModules)
      throw Error("Missing static import metadata. Rebuild with the SDK.");
    console.log(checked ? `PASS ${plugin.id}` : `SKIP ${plugin.id} (no host modules)`);
  } catch (error) {
    console.error(`FAIL ${root}: ${error.message}`);
    process.exitCode = 1;
  }
}
