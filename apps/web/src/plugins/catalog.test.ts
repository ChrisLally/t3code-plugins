import { describe, expect, it } from "vite-plus/test";
import { jsEntry, parseCatalog, parseIcon } from "./catalog";
const sample = {
  id: "sample",
  version: "1",
  apiVersion: 1,
  revision: "a".repeat(64),
  files: [jsEntry, "assets/style.css"],
};
const registry = { installation: "e".repeat(32), entries: [sample] };
describe("on-disk catalog", () => {
  it("keeps unversioned installations and removed bundled IDs", () => {
    const { version: _version, ...entry } = sample;
    const catalog = parseCatalog({ ...registry, entries: [entry], removed: ["bundled"] });
    expect(catalog.entries).toEqual([entry]);
    expect(catalog.removed).toEqual(["bundled"]);
  });
  it("rejects duplicate IDs", () =>
    expect(() => parseCatalog({ ...registry, entries: [sample, sample] })).toThrow());
  it("rejects invalid removed plugin IDs", () => {
    expect(() => parseCatalog({ ...registry, removed: "bundled" })).toThrow();
    expect(() => parseCatalog({ ...registry, removed: ["../escape"] })).toThrow();
  });
  it.each([
    { id: "../escape" },
    { files: [jsEntry, "x/../other"] },
    { files: ["x.js"] },
    { revision: "old" },
    { files: [jsEntry, "https://example.org"] },
    { screenshots: ["../escape.png"] },
    { screenshots: [{ src: "a.png" }, { src: "a.png" }] },
    { screenshots: [{ src: "a.png", dark: "b.png" }] },
  ])("rejects %j", (bad) =>
    expect(() => parseCatalog({ ...registry, entries: [{ ...sample, ...bad }] })).toThrow(),
  );
});

describe("plugin icons", () => {
  it("rejects incomplete or ambiguous artwork and non-solid backgrounds", () => {
    for (const icon of [
      { light: "a.png" },
      { mask: "x.png", src: "y.png" },
      { light: "a.png", dark: "../b.png" },
      { mask: "https://example.org/a.png" },
    ]) {
      expect(() => parseIcon(icon)).toThrow();
    }
    for (const background of ["linear-gradient(red,blue)", { light: "#ffffff", dark: "black" }]) {
      expect(() => parseIcon({ src: "mark.png", background })).toThrow();
    }
  });
});
