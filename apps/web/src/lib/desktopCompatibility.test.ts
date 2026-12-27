// oxlint-disable effecttsgo/node-builtin-import -- inspect upstream schemas without opening any desktop databases.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { checkDesktopStorage, databaseVersions } from "./desktopCompatibility";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("leaves web clients independent of desktop storage", async () => {
  vi.stubGlobal("window", { location: { protocol: "https:" } });
  await checkDesktopStorage();
});

it.each(["t3code:", "t3code-dev:"])("requires the bridge on %s origins", async (protocol) => {
  vi.stubGlobal("window", { location: { protocol } });
  await expect(checkDesktopStorage()).rejects.toThrow("desktop bridge");
});

it("accepts a new nightly with compatible storage without querying update state", async () => {
  const getUpdateState = vi.fn(async () => ({ currentVersion: "0.1.18-nightly.20261225.6774" }));
  vi.stubGlobal("window", { desktopBridge: { getUpdateState } });
  const databases = vi.fn(async () => [
    { name: "t3code:connection-runtime", version: 5 },
    { name: "other", version: 99 },
  ]);
  vi.stubGlobal("indexedDB", { databases });
  await checkDesktopStorage();
  expect(databases).toHaveBeenCalledTimes(1);
  expect(getUpdateState).not.toHaveBeenCalled();
});

it("accepts fresh profiles without an update API", async () => {
  vi.stubGlobal("window", { desktopBridge: {} });
  vi.stubGlobal("indexedDB", { databases: async () => [] });
  await checkDesktopStorage();
});

it("reports missing storage inspection support", async () => {
  vi.stubGlobal("window", { desktopBridge: {} });
  vi.stubGlobal("indexedDB", {});
  await expect(checkDesktopStorage()).rejects.toThrow("cannot inspect desktop storage");
});

it.each([4, 6])("rejects connection database version %i", async (version) => {
  vi.stubGlobal("window", { desktopBridge: {} });
  vi.stubGlobal("indexedDB", {
    databases: async () => [{ name: "t3code:connection-runtime", version }],
  });
  await expect(checkDesktopStorage()).rejects.toThrow(
    "expected t3code:connection-runtime version 5",
  );
});

it("guards every upstream IndexedDB open at the version used by this build", () => {
  const root = NodePath.resolve(import.meta.dirname, "..");
  const found = new Map<string, number>();
  for (const path of NodeFS.readdirSync(root, { recursive: true, encoding: "utf8" })) {
    if (!/\.tsx?$/.test(path) || path.includes(".test.") || path === "plugins/clientStore.ts")
      continue;
    const source = NodeFS.readFileSync(NodePath.join(root, path), "utf8");
    // Upstream uses local constants or literals. Require review if the schema moves elsewhere.
    const literal = (token: string) => {
      if (!/^\w+$/.test(token)) return token;
      return source.match(new RegExp("const " + token + "\\s*=\\s*([^;]+);"))?.[1] ?? token;
    };
    for (const match of source.matchAll(/indexedDB\.open\(([^)]*)\)/g)) {
      const [key, version] = match[1]!.split(",").map((part) => part.trim());
      const name = literal(key!).match(/^["']([^"']+)["']$/)?.[1];
      const expected = version ? Number(literal(version)) : 1;
      expect(name, path).toBeDefined();
      expect(databaseVersions.get(name!), path).toBe(expected);
      found.set(name!, expected);
    }
  }
  expect(found).toEqual(databaseVersions);
});
