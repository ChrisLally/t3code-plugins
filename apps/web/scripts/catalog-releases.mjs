import * as NodeChildProcess from "node:child_process";
import { managerId, managerPath } from "../src/plugins/manager/managerIdentity.ts";
import { parseMarketplaceSource } from "../src/plugins/marketplaceSource.ts";

/** Reads a full catalog clone and returns the commit people get for each listed plugin. */
export function catalogReleases(catalog) {
  const git = (...args) =>
    NodeChildProcess.execFileSync("git", args, { cwd: catalog, encoding: "utf8" }).trim();
  const head = git("rev-parse", "HEAD");
  const marketplace = JSON.parse(git("show", head + ":marketplace.json"));
  if (!Array.isArray(marketplace.plugins) || !marketplace.plugins.length)
    throw Error("Empty plugin catalog");
  const releases = new Map();
  for (const { name, source } of marketplace.plugins) {
    const entry = parseMarketplaceSource(source);
    if (typeof name !== "string" || !name || !entry || releases.has(entry.path))
      throw Error("Invalid catalog entry: " + name);
    const sha = entry.release?.sha;
    // GitHub also serves commits that exist only in someone's fork.
    if (sha) {
      try {
        git("merge-base", "--is-ancestor", sha, head);
      } catch {
        throw Error(`The release of ${name} is not on the catalog's main branch: ${sha}`);
      }
    }
    releases.set(entry.path, { name, commit: sha ?? head });
  }
  const manager = releases.get(managerPath);
  if (manager?.name !== managerId) throw Error("Plugin Manager is missing from the catalog");
  return { head, marketplace, releases, manager: manager.commit };
}

if (import.meta.main) console.log(catalogReleases(process.argv[2]).manager);
