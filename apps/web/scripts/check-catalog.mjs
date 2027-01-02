import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import { catalogReleases } from "./catalog-releases.mjs";
import { compatibilityError } from "../src/plugins/releaseVersion.ts";
import { jsEntry, parsePacks } from "../src/plugins/catalog.ts";
import { managerId, managerVersion } from "../src/plugins/manager/managerIdentity.ts";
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
// People get a released plugin from its pinned commit, so check those files.
const { head, marketplace, releases } = catalogReleases(catalog);
parsePacks(marketplace.packs, new Set(marketplace.plugins.map((p) => p.name)));
const roots = new Map([...releases].map(([root, { name }]) => [root, name]));
// Include plugins under development before they appear in the public listing.
for (const path of git("ls-tree", "-r", "--name-only", head, "plugins").split("\n")) {
  const root = /^(plugins\/[^/]+)\/plugin\.json$/.exec(path)?.[1];
  if (root && !roots.has(root)) roots.set(root, undefined);
}
roots.set("templates/react-surface", "react-surface");
for (const [root, name] of roots) {
  try {
    const commit = releases.get(root)?.commit ?? head;
    const read = (path) => git("show", commit + ":" + root + "/" + path);
    const plugin = pluginMetadata(read("plugin.json"));
    const issue = compatibilityError(plugin.minFrontendVersion, version);
    if (issue) throw Error(issue);
    if (name && plugin.id !== name) throw Error("Manifest name differs from " + name);
    // The manager uses private imports linked by Vite from this same checkout.
    if (root === "plugins/" + managerId) {
      managerVersion({ item: plugin });
      continue;
    }
    if (plugin.format === "html") continue;
    const checked = checkImports(plugin, read(jsEntry), plugin.hostModules ? namespaces : {});
    if (!checked && plugin.hostModules)
      throw Error("Missing static import metadata. Rebuild with the SDK.");
  } catch (error) {
    console.error(`FAIL ${root}: ${error.message}`);
    process.exitCode = 1;
  }
}
if (!process.exitCode) console.log(`✓ ${roots.size} plugins compatible with frontend ${version}`);
