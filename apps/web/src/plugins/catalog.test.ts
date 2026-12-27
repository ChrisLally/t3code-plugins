import { describe, expect, it } from "vite-plus/test";
import { parseCatalog, parseIcon, presentationImages } from "./catalog";
const sample = {
  id: "sample",
  version: "1",
  apiVersion: 1,
  revision: "a".repeat(64),
  files: ["index.js", "assets/style.css"],
};
const registry = { installation: "e".repeat(32), entries: [sample] };
describe("on-disk catalog", () => {
  it("accepts a revision, nested assets, themed screenshots and removed bundled IDs", () => {
    expect(parseCatalog(registry).entries).toEqual([sample]);
    expect(
      parseCatalog({
        ...registry,
        entries: [
          {
            ...sample,
            screenshots: [
              {
                light: "screenshots/demo-light.png",
                dark: "screenshots/demo-dark.png",
                alt: "Preview",
              },
              { dark: "screenshots/only-dark.png" },
            ],
          },
        ],
      }).entries[0]?.screenshots,
    ).toEqual([
      { light: "screenshots/demo-light.png", dark: "screenshots/demo-dark.png", alt: "Preview" },
      { dark: "screenshots/only-dark.png" },
    ]);
    expect(parseCatalog({ ...registry, removed: ["bundled"] }).removed).toEqual(["bundled"]);
  });
  it("rejects duplicate IDs", () =>
    expect(() => parseCatalog({ ...registry, entries: [sample, sample] })).toThrow());
  it("rejects invalid removed plugin IDs", () => {
    expect(() => parseCatalog({ ...registry, removed: "bundled" })).toThrow();
    expect(() => parseCatalog({ ...registry, removed: ["../escape"] })).toThrow();
  });
  it("accepts entries without an optional version", () => {
    const { version: _omitted, ...withoutVersion } = sample;
    expect(parseCatalog({ ...registry, entries: [withoutVersion] }).entries).toEqual([
      withoutVersion,
    ]);
  });
  it.each([
    { id: "../escape" },
    { version: "" },
    { version: 123 },
    { files: ["index.js", "x/../other"] },
    { files: ["x.js"] },
    { revision: "old" },
    { description: 42 },
    { files: ["index.js", "https://example.org"] },
    { screenshots: ["screenshots/icon.svg"] },
    { screenshots: ["../escape.png"] },
    { screenshots: ["https://example.org/pic.png"] },
    { screenshots: [{ src: "a.png" }, { src: "a.png" }] },
    { screenshots: [{ src: "a.png", dark: "b.png" }] },
    { screenshots: [{ light: "a.png", dark: "a.png" }] },
    { screenshots: [{}] },
  ])("rejects %j", (bad) =>
    expect(() => parseCatalog({ ...registry, entries: [{ ...sample, ...bad }] })).toThrow(),
  );
});

describe("plugin icons", () => {
  it("collects only declared artwork, including both theme variants", () => {
    for (const icon of [
      "mark.png",
      { src: "mark.png", background: "#6767Af" },
      { mask: "mark.png" },
    ]) {
      expect(parseIcon(icon)).toEqual(icon);
      expect(presentationImages({ icon })).toEqual(["mark.png"]);
    }
    const icon = {
      light: "a.png",
      dark: "b.webp",
      background: { light: "#FFFFFF", dark: "#18181B" },
    };
    expect(parseIcon(icon)).toEqual(icon);
    expect(presentationImages({ icon })).toEqual(["a.png", "b.webp"]);
  });
  it("rejects incomplete or ambiguous artwork and non-solid backgrounds", () => {
    for (const icon of [
      { light: "a.png" },
      { dark: "a.png" },
      { mask: "x.png", src: "y.png" },
      { src: "a.png", padding: 1 },
      { light: "a.png", dark: "../b.png" },
      { mask: "https://example.org/a.png" },
    ]) {
      expect(() => parseIcon(icon)).toThrow();
    }
    for (const background of [
      "#fff",
      "#ffffff00",
      "transparent",
      "var(--bg)",
      "linear-gradient(red,blue)",
      { light: "#123456" },
      { light: "#ffffff", dark: "black" },
    ]) {
      expect(() => parseIcon({ src: "mark.png", background })).toThrow();
    }
  });
});
