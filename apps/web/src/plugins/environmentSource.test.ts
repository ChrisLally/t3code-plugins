import { jsEntry } from "./catalog";
import { fixtureManifest } from "../../scripts/pluginFixtures";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { expect, it } from "vite-plus/test";
import { completePluginFile, environmentSource } from "./environmentSource";
import { inspectSource, prepareSnapshot, environmentDirectory } from "./installSource";

const origin = {
  kind: "environment",
  environmentId: EnvironmentId.make("remote"),
  label: "Ubuntu",
  path: "/home/chris/catalog",
} as const;
const signal = new AbortController().signal;

it("keeps the environment and catalog directory with the offline copy", async () => {
  const files = new Map([
    ["marketplace.json", JSON.stringify({ plugins: [{ name: "demo", source: "./plugins/demo" }] })],
    [
      "plugins/demo/plugin.json",
      JSON.stringify(fixtureManifest({ id: "demo", apiVersion: 1, format: "html", title: "Demo" })),
    ],
    ["plugins/demo/com.christopherlally.t3code-plugins/index.html", "<p>old</p>"],
  ]);
  const entries = await inspectSource({
    label: "Ubuntu",
    origin,
    read: async (path) => files.get(path),
  });
  if (!Array.isArray(entries)) throw Error("Expected catalog");
  const installed = await inspectSource(entries[0]!.source);
  if (Array.isArray(installed)) throw Error("Expected plugin");
  const saved = installed.snapshot.origin;
  if (saved?.kind !== "environment") throw Error("Missing origin");
  expect(saved).toEqual({ ...origin, entry: "plugins/demo" });
  expect(environmentDirectory(saved)).toBe("/home/chris/catalog/plugins/demo");
  files.clear();
  expect((await prepareSnapshot(installed.snapshot)).snapshot.code).toBe("<p>old</p>");
  await expect(
    prepareSnapshot({ ...installed.snapshot, origin: { ...saved, entry: "../outside" } }),
  ).rejects.toThrow("Invalid environment");
  await expect(environmentSource(saved, signal).read("../other")).rejects.toThrow("Invalid plugin");
});

const file = {
  relativePath: jsEntry,
  contents: btoa("abc"),
  byteLength: 3,
  truncated: false,
};
it("rejects outside links and oversized files before requesting a download", async () => {
  const unexpected = async () => {
    throw Error("Unexpected download");
  };
  await expect(completePluginFile({ ...file, readOnly: true }, 4, unexpected)).rejects.toThrow(
    "inside",
  );
  await expect(
    completePluginFile({ ...file, truncated: true, byteLength: 5 }, 4, unexpected),
  ).rejects.toThrow("size limit");
  expect(await completePluginFile(file, 4, unexpected)).toEqual(new TextEncoder().encode("abc"));
});
it("checks the length and prefix of files beyond the RPC read limit", async () => {
  const truncated = { ...file, byteLength: 4, truncated: true };
  const read = (text: string) =>
    completePluginFile(truncated, 4, async () => new TextEncoder().encode(text));
  expect(await read("abcd")).toEqual(new TextEncoder().encode("abcd"));
  await expect(read("abc")).rejects.toThrow("changed");
  await expect(read("xyzd")).rejects.toThrow("changed");
});
