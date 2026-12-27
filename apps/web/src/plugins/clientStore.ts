import type { Snapshot } from "./installSource";

export interface ClientRecord {
  id: string;
  revision: string;
  snapshot: Snapshot;
}
async function transact<T>(
  installation: string,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open("t3code:plugins:" + installation, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("packages", { keyPath: "id" });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction("packages", mode);
        const request = operation(tx.objectStore("packages"));
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error ?? Error("Plugin storage failed."));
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
  save: (installation: string, record: ClientRecord) =>
    transact(installation, "readwrite", (store) => store.put(record)),
  remove: (installation: string, id: string) =>
    transact(installation, "readwrite", (store) => store.delete(id)),
};
