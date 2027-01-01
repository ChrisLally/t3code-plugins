import { describe, expect, it } from "vite-plus/test";
import {
  formatSourceUrlLabel,
  jsEntry,
  listUses,
  parseCatalog,
  parsePacks,
  parseIcon,
  parseRepositoryUrl,
  pluginSourceWebUrl,
} from "./catalog";
const sample = {
  id: "sample",
  version: "1",
  minFrontendVersion: "0.0.0-20270101.25",
  revision: "a".repeat(64),
  files: [jsEntry, "assets/style.css"],
};
const registry = { installation: "e".repeat(32), entries: [sample] };
describe("on-disk catalog", () => {
  it("keeps unversioned installations", () => {
    const { version: _version, ...entry } = sample;
    const catalog = parseCatalog({ ...registry, entries: [entry] });
    expect(catalog.entries).toEqual([entry]);
  });
  it("rejects duplicate IDs", () =>
    expect(() => parseCatalog({ ...registry, entries: [sample, sample] })).toThrow());
  it.each([
    { optional: true },
    { id: "../escape" },
    { files: [jsEntry, "x/../other"] },
    { files: ["x.js"] },
    { revision: "old" },
    { files: [jsEntry, "https://example.org"] },
    { screenshots: ["../escape.png"] },
    { screenshots: [{ src: "a.png" }, { src: "a.png" }] },
    { screenshots: [{ src: "a.png", dark: "b.png" }] },
    { repository: "javascript:alert(1)" },
    { repository: "http://example.com/repo" },
    { repository: "file:///etc/passwd" },
    { uses: ["network", "network"] },
    { uses: ["unknown"] },
  ])("rejects %j", (bad) =>
    expect(() => parseCatalog({ ...registry, entries: [{ ...sample, ...bad }] })).toThrow(),
  );
});

it("keeps undeclared uses distinct from none and derives HTML access from API origins", () => {
  expect(listUses({})).toBeUndefined();
  expect(listUses({ uses: [] })).toEqual([]);
  expect(listUses({ format: "html", connect: [] })).toEqual([]);
  expect(listUses({ format: "html", connect: ["https://api.github.com"] })).toEqual(["network"]);
});

describe("repository links", () => {
  it("accepts https repository URLs, prefers repository over GitHub source, and formats labels", () => {
    expect(parseRepositoryUrl("https://github.com/ChrisLally/t3code-plugin-catalog")).toBe(
      "https://github.com/ChrisLally/t3code-plugin-catalog",
    );
    expect(parseRepositoryUrl(undefined)).toBeUndefined();
    expect(
      pluginSourceWebUrl({
        repository: "https://github.com/ChrisLally/academy",
        source: "https://github.com/ChrisLally/dist/tree/" + "a".repeat(40),
      }),
    ).toBe("https://github.com/ChrisLally/academy");
    expect(
      pluginSourceWebUrl({
        source: "https://github.com/ChrisLally/t3code-plugin-catalog/tree/" + "a".repeat(40),
      }),
    ).toBe("https://github.com/ChrisLally/t3code-plugin-catalog/tree/" + "a".repeat(40));
    expect(pluginSourceWebUrl({ source: "Local folder · academy" })).toBeUndefined();
    expect(
      formatSourceUrlLabel("https://github.com/ChrisLally/t3code-plugin-catalog/tree/main"),
    ).toBe("ChrisLally/t3code-plugin-catalog");
    expect(formatSourceUrlLabel("https://git.example.com/team/plugin/")).toBe(
      "git.example.com/team/plugin",
    );
  });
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

it("validates local, ordered pack members without requiring exclusive membership", () => {
  const names = new Set(["one", "two"]);
  const pack = {
    id: "starter",
    title: "Starter",
    description: "Choose a plugin",
    plugins: ["two", "one"],
  };
  const both = [pack, { ...pack, id: "second", plugins: ["one"] }];
  expect(parsePacks(undefined, names)).toEqual([]);
  expect(parsePacks(both, names)).toEqual(both);
  for (const invalid of [
    null,
    {},
    [null],
    [pack, pack],
    [{ ...pack, id: "Bad" }],
    [{ ...pack, title: " " }],
    [{ ...pack, description: 0 }],
    ...[[], ["one", "one"], ["unknown"], ["https://example.org"], [{ id: "one" }]].map(
      (plugins) => [{ ...pack, plugins }],
    ),
  ]) {
    expect(() => parsePacks(invalid, names)).toThrow(/pack/i);
  }
});
