import type { Snapshot } from "./installation/installSource";

export interface ClientRecord {
  id: string;
  revision: string;
  snapshot: Snapshot;
  /** Set once the person chooses. Otherwise only our own catalog is included. */
  includeInUpdates?: boolean;
  failed?: string;
}
async function transact<T>(
  installation: string,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
  expected?: ClientRecord,
) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open("t3code:plugins:" + installation, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("packages", { keyPath: "id" });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction("packages", mode);
        const store = tx.objectStore("packages");
        let request: IDBRequest<T>;
        if (expected) {
          // Compare inside the write transaction so another window's edit or opt-out wins.
          const read = store.get(expected.id);
          read.onsuccess = () => {
            const current: ClientRecord | undefined = read.result;
            if (
              !current ||
              current.revision !== expected.revision ||
              current.failed !== expected.failed ||
              current.includeInUpdates !== expected.includeInUpdates ||
              current.snapshot?.source !== expected.snapshot?.source ||
              JSON.stringify(current.snapshot?.origin) !== JSON.stringify(expected.snapshot?.origin)
            ) {
              reject(Error("Plugin changed. Refresh plugins and try again."));
              tx.abort();
              return;
            }
            request = operation(store);
          };
        } else request = operation(store);
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () =>
          reject(
            // Another window added this record first.
            tx.error?.name === "ConstraintError"
              ? Error("Plugin changed. Refresh plugins and try again.")
              : (tx.error ?? Error("Plugin storage failed.")),
          );
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}
export const clientStore = {
  list: (installation: string): Promise<ClientRecord[]> =>
    transact(installation, "readonly", (store) => store.getAll()),
  save: (installation: string, record: ClientRecord, expected?: ClientRecord) =>
    transact(
      installation,
      "readwrite",
      (store) => (expected ? store.put(record) : store.add(record)),
      expected,
    ),
  remove: (installation: string, id: string, expected?: ClientRecord) =>
    transact(installation, "readwrite", (store) => store.delete(id), expected),
};
