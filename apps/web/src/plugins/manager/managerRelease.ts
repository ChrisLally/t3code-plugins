import { checkImports } from "../hostImports";
import {
  githubSource,
  type GithubBatch,
  inspectSource,
  prepareSnapshot,
  type Prepared,
  type Snapshot,
} from "../installation/installSource";
import { managerId, managerSource, managerVersion } from "./managerIdentity";
import { compatibilityError, versionPattern } from "../releaseVersion";
import { clientStore, type ClientRecord } from "../clientStore";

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
      const source = await githubSource(managerSource, signal, batch);
      const key = JSON.stringify([active.item.revision, source.origin, source.label]);
      if (batch?.unchanged.get(managerId) === key) return;
      const result = await inspectSource(source, signal);
      if (Array.isArray(result)) throw Error("Expected a single Plugin Manager release.");
      const next = await inspectManager(result.snapshot, modules, frontend);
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
