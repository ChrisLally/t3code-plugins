import { checkImports } from "../hostImports";
import {
  catalogRelease,
  fromPluginCatalog,
  githubSource,
  pluginCatalogOrigin,
  type GithubBatch,
  inspectSource,
  prepareSnapshot,
  type Prepared,
  type Snapshot,
} from "../installation/installSource";
import { followsLatest, readLibraries } from "../installation/savedSources";
import { managerId, managerPath, managerSource, managerVersion } from "./managerIdentity";
import { compatibilityError, versionPattern } from "../releaseVersion";
import { clientStore, type ClientRecord } from "../clientStore";
import { developmentScope } from "../registry";

async function inspectManager(
  snapshot: Snapshot,
  modules: Record<string, unknown>,
  frontend: string | undefined,
) {
  const prepared = await prepareSnapshot(snapshot);
  managerVersion(prepared);
  const origin = prepared.snapshot.origin;
  const commit = /\/tree\/([a-f0-9]{40}(?:[a-f0-9]{24})?)\//i.exec(snapshot.source)?.[1];
  if (
    origin?.kind !== "github" ||
    !fromPluginCatalog(origin) ||
    origin.url !== managerSource ||
    origin.entry ||
    !commit ||
    snapshot.source.toLowerCase() !==
      managerSource.replace("/tree/main/", "/tree/" + commit + "/").toLowerCase()
  )
    throw Error("Expected the official Plugin Manager release source.");
  const issue = compatibilityError(prepared.item.minFrontendVersion, frontend);
  if (issue) {
    if (frontend && versionPattern.test(frontend)) return { notice: issue };
    throw Error(issue);
  }
  if (!checkImports(prepared.item, snapshot.code, modules))
    throw Error("Missing Plugin Manager import metadata.");
  return prepared;
}

export async function verifyManager(
  snapshot: Snapshot,
  modules: Record<string, unknown>,
  frontend: string | undefined,
) {
  const result = await inspectManager(snapshot, modules, frontend);
  if ("notice" in result) throw Error(result.notice);
  return result;
}

export function managerReleases(
  installation: string,
  bundle: Prepared,
  modules: Record<string, unknown>,
  frontend: string | undefined,
) {
  // A separate store keeps ordinary package discovery and approvals independent.
  const storage = "manager:" + installation;
  const verify = (snapshot: Snapshot) => verifyManager(snapshot, modules, frontend);
  return {
    async read() {
      const records = await clientStore.list(storage);
      return records.find((record) => record.id === managerId);
    },
    async select(record: ClientRecord) {
      const prepared = await prepareSnapshot(record.snapshot);
      if (record.revision !== prepared.item.revision)
        throw Error("Stored Plugin Manager files changed.");
      if (managerVersion(prepared) <= managerVersion(bundle)) return bundle;
      if (record.failed) throw Error(record.failed);
      return verify(record.snapshot);
    },
    async check(active: Prepared, signal: AbortSignal, batch?: GithubBatch) {
      const readLatest = () => followsLatest(readLibraries(installation), pluginCatalogOrigin);
      const latest = readLatest();
      const official = { ...pluginCatalogOrigin, url: managerSource };
      let source = await githubSource(official, signal, batch);
      if (!latest) {
        const catalog = await githubSource(pluginCatalogOrigin, signal, batch);
        const { sha } = await catalogRelease(catalog, managerPath, batch);
        if (sha) source = source.github.at(sha);
      }
      const key = JSON.stringify([active.item.revision, source.origin, source.label]);
      if (batch?.unchanged.get(managerId) === key) return;
      const result = await inspectSource(source, signal);
      if (Array.isArray(result)) throw Error("Expected a single Plugin Manager release.");
      const next = await inspectManager(result.snapshot, modules, frontend);
      if (latest !== readLatest())
        throw Error("The catalog’s Updates setting changed. Check for updates again.");
      if ("notice" in next) return next;
      if (managerVersion(next) <= managerVersion(active)) {
        batch?.unchanged.set(managerId, key);
        return;
      }
      return next;
    },
    async approve(review: Prepared, expected: ClientRecord | undefined) {
      const next = await verify(review.snapshot);
      const current = expected ? await this.select(expected) : bundle;
      if (
        next.item.revision !== review.item.revision ||
        managerVersion(next) <= managerVersion(current)
      )
        throw Error("The Plugin Manager changed. Check for updates again.");
      const record = { id: managerId, revision: next.item.revision, snapshot: next.snapshot };
      await clientStore.save(storage, record, expected);
      return record;
    },
    quarantine(record: ClientRecord, failed: string) {
      return clientStore.save(storage, { ...record, failed }, record);
    },
    restore(record: ClientRecord) {
      return clientStore.remove(storage, managerId, record);
    },
  };
}

/** A development build skips the release source and version rules, never the package checks. */
export async function verifyDevelopmentManager(
  snapshot: Snapshot,
  modules: Record<string, unknown>,
  frontend: string | undefined,
) {
  const prepared = await prepareSnapshot(snapshot);
  managerVersion(prepared);
  if (!developmentScope(prepared)) throw Error("Choose a Plugin Manager folder on an environment.");
  const issue = compatibilityError(prepared.item.minFrontendVersion, frontend);
  if (issue) throw Error(issue);
  let declared: boolean;
  try {
    declared = checkImports(prepared.item, snapshot.code, modules);
  } catch (error) {
    throw Error(
      (error instanceof Error ? error.message : String(error)) +
        " Plugin Manager can only use imports the built-in version already uses. Adding one needs a frontend release.",
      { cause: error },
    );
  }
  if (!declared) throw Error("Missing Plugin Manager import metadata.");
  return prepared;
}

const interrupted =
  "The page closed or stopped responding while starting this build. Change the build to try again.";

export function managerDevelopments(
  installation: string,
  modules: Record<string, unknown>,
  frontend: string | undefined,
) {
  const storage = "manager-development:" + installation;
  const closedKey = "t3code:plugins:" + storage + ":closed";
  const verify = (snapshot: Snapshot) => verifyDevelopmentManager(snapshot, modules, frontend);
  async function read() {
    const records = await clientStore.list(storage);
    return records.find((record) => record.id === managerId);
  }
  const same = (a: ClientRecord | undefined, b: ClientRecord | undefined) =>
    a?.revision === b?.revision &&
    JSON.stringify(a?.snapshot.origin) === JSON.stringify(b?.snapshot.origin);
  // Another window may have replaced or stopped this build. Its choice wins.
  async function setOutcome(build: ClientRecord, failed?: string) {
    const current = await read();
    if (!current || !same(current, build)) return;
    if (!failed && current.failed !== interrupted) return;
    const { failed: _, ...rest } = current;
    await clientStore.save(storage, failed ? { ...rest, failed } : rest, current);
  }
  return {
    read,
    same,
    verify,
    fail: (build: ClientRecord, reason: string) => setOutcome(build, reason),
    async select(record: ClientRecord) {
      // Reloading or closing the window mid-start is not a failure. A hung page cannot report it.
      const closed =
        record.failed === interrupted && localStorage.getItem(closedKey) === record.revision;
      if (record.failed && !closed) throw Error(record.failed);
      const prepared = await verify(record.snapshot);
      if (record.revision !== prepared.item.revision)
        throw Error("Stored Plugin Manager files changed.");
      return prepared;
    },
    /** Saved as failed before it runs, so a build that hangs the page is skipped next time. */
    async attempt(record: ClientRecord, start: () => Promise<void>) {
      await clientStore.save(storage, { ...record, failed: interrupted }, record);
      localStorage.removeItem(closedKey);
      const closing = () => localStorage.setItem(closedKey, record.revision);
      window.addEventListener("pagehide", closing);
      try {
        await start();
        await setOutcome(record);
      } finally {
        window.removeEventListener("pagehide", closing);
      }
    },
    async save(review: Prepared, expected: ClientRecord | undefined) {
      const next = await verify(review.snapshot);
      const current = await read();
      if (current && !expected)
        throw Error("Development mode was turned on in another window. Reload the frontend.");
      if (next.item.revision !== review.item.revision || !same(current, expected))
        throw Error("The Plugin Manager development build changed. Review it again.");
      await clientStore.save(
        storage,
        { id: managerId, revision: next.item.revision, snapshot: next.snapshot },
        current,
      );
    },
    async stop(expected: ClientRecord) {
      // Startup can change the failure marker without changing the build.
      const current = await read();
      if (!current || !same(current, expected))
        throw Error("Plugin Manager development changed in another window. Reload the frontend.");
      await clientStore.remove(storage, managerId, current);
    },
  };
}
