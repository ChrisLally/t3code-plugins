import { jsEntry, htmlEntry, pluginNamespace } from "./catalog";
import { fixtureManifest, temporaryCatalog } from "../../scripts/pluginFixtures";
import { preparedToPackage } from "./inspectablePackage";
import { activateSnapshot } from "./loader";
import { expect, it, vi, afterEach, onTestFinished } from "vite-plus/test";
import {
  bundledChoice,
  checkPluginUpdate,
  pluginCatalogUrl,
  folderSource,
  githubSource,
  inspectSource,
  readCatalogLogo,
  prepareSnapshot,
  prepareLocalEdit,
  presentationChanged,
  pluginSourceDirectory,
} from "./installSource";
import { clientStore, type ClientRecord } from "./clientStore";
import {
  pluginSnapshot,
  pluginManagement,
  getRegisteredPlugins,
  setDevSourceDiscoveryForTest,
} from "./registry";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setDevSourceDiscoveryForTest();
});

function testCatalog() {
  const { remove, pluginDir, read } = temporaryCatalog();
  onTestFinished(remove);
  const sha = "a".repeat(40);
  const prefix = "https://raw.githubusercontent.com/ChrisLally/t3code-plugin-catalog/" + sha + "/";
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "https://api.github.com/repos/ChrisLally/t3code-plugin-catalog/commits/HEAD")
      return new Response(sha);
    if (!url.startsWith(prefix)) throw Error("Unexpected URL: " + url);
    const bytes = read(url.slice(prefix.length));
    return bytes ? new Response(bytes) : new Response(null, { status: 404 });
  });
  return { pluginDir, source: githubSource(pluginCatalogUrl, new AbortController().signal) };
}

it("keeps existing reviewed copies without switching their update source to GitHub", async () => {
  const snapshot = {
    source: "Bundled examples/counter",
    manifest: JSON.stringify(
      fixtureManifest({ id: "counter", apiVersion: 1, format: "html", title: "Counter" }),
    ),
    code: "<p>Existing copy</p>",
  };
  const saved = JSON.parse(
    JSON.stringify({ ...snapshot, origin: { kind: "example", path: "counter" } }),
  );
  const prepared = await prepareSnapshot(saved);
  expect(prepared.snapshot).toEqual(snapshot);
  expect(prepared.item.revision).toBe((await prepareSnapshot(snapshot)).item.revision);
});

it("stages the GitHub marketplace without activating anything", async () => {
  const choices = await inspectSource(await testCatalog().source);
  if (!Array.isArray(choices)) throw Error("Expected examples");
  const packages = await Promise.all(choices.map((choice) => inspectSource(choice.source)));
  expect(packages.map((p) => !Array.isArray(p) && p.item.id)).toEqual([
    "counter",
    "github-dashboard",
    "project-notes",
  ]);
  for (const choice of choices) {
    const read = vi.fn(choice.source.read);
    const readBytes = vi.fn(choice.source.readBytes!);
    const logo = await readCatalogLogo({ ...choice.source, read, readBytes });
    expect(logo?.src).toMatch(/^data:image\/png;base64,/);
    expect(read.mock.calls.map(([path]) => path)).toEqual(["plugin.json"]);
    expect(readBytes.mock.calls.map(([path]) => path)).toEqual([pluginNamespace + "/mark.png"]);
  }
  const counter = packages[0];
  if (!counter || Array.isArray(counter)) throw Error("Expected counter");
  expect(counter.snapshot.readme).toContain("# Counter");
  expect(counter.snapshot.screenshots).toHaveLength(1);
  expect(counter.snapshot.screenshots?.[0]?.light?.path).toBe(
    pluginNamespace + "/screenshots/counter-light.png",
  );
  expect(counter.snapshot.screenshots?.[0]?.dark?.path).toBe(
    pluginNamespace + "/screenshots/counter-dark.png",
  );
  expect(
    counter.snapshot.screenshots?.[0]?.dark?.dataUrl.startsWith("data:image/png;base64,"),
  ).toBe(true);
  expect(getRegisteredPlugins()).toHaveLength(0);
});

it("matches checkout revisions for the same HTML and JavaScript packages", async () => {
  const { inspect } = await vi.importActual<{
    inspect: (dir: string) => Promise<{ revision: string; files: string[] }>;
  }>("../../scripts/plugins.mjs");
  const { pluginDir, source } = testCatalog();
  const choices = await inspectSource(await source);
  if (!Array.isArray(choices)) throw Error("Expected a catalog");
  for (const choice of choices) {
    const client = await inspectSource(choice.source);
    if (Array.isArray(client)) throw Error("Expected a plugin");
    const checkout = await inspect(pluginDir(choice.name));
    expect(client.item.files).toEqual(checkout.files);
    expect(client.item.revision).toBe(checkout.revision);
  }
});

it("requires a new revision for README, icon and screenshot changes alone", async () => {
  const choices = await inspectSource(await testCatalog().source);
  if (!Array.isArray(choices)) throw Error("Expected a catalog");
  const source = choices.find((entry) => entry.name === "counter")!.source;
  const current = await inspectSource(source);
  if (Array.isArray(current)) throw Error("Expected a plugin");
  for (const changed of [
    "README.md",
    pluginNamespace + "/mark.png",
    pluginNamespace + "/screenshots/counter-dark.png",
  ]) {
    const updated = await inspectSource({
      ...source,
      read: async (path) => (path === changed ? "# New readme" : source.read(path)),
      readBytes: async (path) => {
        const bytes = await source.readBytes!(path);
        return bytes && path === changed ? new Uint8Array([...bytes, 1]) : bytes;
      },
    });
    if (Array.isArray(updated)) throw Error("Expected a plugin");
    expect(updated.item.revision).not.toBe(current.item.revision);
    const check = await checkPluginUpdate(
      updated.item,
      updated.snapshot,
      new AbortController().signal,
    );
    expect(check.status).toBe("available");
  }
  const { screenshots: _removed, ...incomplete } = current.snapshot;
  await expect(prepareSnapshot(incomplete)).rejects.toThrow(/screenshots/);
});

it("reviews the exact local files and rejects unsupported formats", async () => {
  const file = (name: string, text: string) =>
    Object.assign(new File([text], name), { webkitRelativePath: "my folder/" + name });
  const manifest = JSON.stringify(
    fixtureManifest({ id: "local", version: "1", apiVersion: 1, author: "Ada" }),
  );
  const prepared = await inspectSource(
    folderSource([
      file("plugin.json", manifest),
      file(jsEntry, "export default function activate(){throw Error('review must not execute')}"),
    ]),
  );
  expect(prepared).toMatchObject({
    item: { id: "local", author: "Ada", source: "Local folder · my folder" },
  });
  await expect(inspectSource(folderSource([file("plugin.json", manifest)]))).rejects.toThrow(
    /Missing .*index.js/,
  );
  await expect(
    prepareSnapshot({ source: "test", manifest, code: "export default 3" }),
  ).rejects.toThrow(/activate/);
});

it.each([40, 64])(
  "pins a GitHub tree to a %i-character commit before reading the files",
  async (length) => {
    const sha = "a".repeat(length);
    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(sha))
      .mockResolvedValueOnce(
        Response.json(
          fixtureManifest({
            id: "counter",
            version: "1",
            apiVersion: 1,
            format: "html",
            title: "Counter",
            screenshots: [
              {
                src: pluginNamespace + "/screenshots/preview.png",
                alt: "Preview",
              },
            ],
          }),
        ),
      )
      .mockResolvedValueOnce(new Response("<h1>Hello</h1>"))
      .mockResolvedValueOnce(new Response("# Counter"))
      .mockResolvedValueOnce(new Response(pngHeader));
    vi.stubGlobal("fetch", fetch);
    const signal = new AbortController().signal;
    for (const url of [
      "https://github.com.evil.example/o/r",
      "https://github.com/o/r/tree/main/../bad",
      "https://github.com/o/r?token=no",
    ])
      await expect(githubSource(url, signal)).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
    const root = await githubSource(
      "https://github.com/acme/demo/tree/main/examples/counter",
      signal,
    );
    const result = await inspectSource(root);
    if (Array.isArray(result)) throw Error("Expected prepared plugin");
    expect(result.snapshot.readme).toBe("# Counter");
    expect(result.snapshot.screenshots?.[0]?.src?.path).toBe(
      pluginNamespace + "/screenshots/preview.png",
    );
    expect(fetch.mock.calls.map((call) => call[0])).toEqual([
      "https://api.github.com/repos/acme/demo/commits/main",
      ...["plugin.json", htmlEntry, "README.md", pluginNamespace + "/screenshots/preview.png"].map(
        (file) =>
          "https://raw.githubusercontent.com/acme/demo/" + sha + "/examples/counter/" + file,
      ),
    ]);
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({
      credentials: "omit",
      redirect: "error",
      signal,
    });
  },
);

it("rejects unsafe marketplace paths before reading an entry", async () => {
  for (const source of [
    "../other",
    "/tmp/other",
    "folder/../other",
    "https://other.example",
    "bad\\file",
  ]) {
    const read = vi.fn(async (name: string) =>
      name === "marketplace.json"
        ? JSON.stringify({ plugins: [{ name: "item", source }] })
        : undefined,
    );
    await expect(inspectSource({ label: "test", read })).rejects.toThrow(/Invalid/);
    expect(read).toHaveBeenCalledTimes(2);
  }
});

it("binds stored pages to approvals, rejects changes and never overwrites checkout packages", async () => {
  const records = new Map<string, ClientRecord>();
  const choices = new Map<string, string>();
  vi.spyOn(clientStore, "list").mockImplementation(async () => [...records.values()]);
  vi.spyOn(clientStore, "save").mockImplementation(async (_, r) => {
    records.set(r.id, structuredClone(r));
    return r.id;
  });
  vi.spyOn(clientStore, "remove").mockImplementation(async (_, id) => {
    records.delete(id);
  });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => choices.get(key) ?? null,
    setItem: (key: string, v: string) => choices.set(key, v),
    removeItem: (key: string) => choices.delete(key),
  });
  vi.stubGlobal("fetch", async () =>
    Response.json({ entries: [], installation: "e".repeat(32), removed: ["demo"] }),
  );
  setDevSourceDiscoveryForTest(async () => []);
  await pluginManagement.refresh();
  const entry = await prepareSnapshot({
    source: "folder",
    manifest: JSON.stringify(
      fixtureManifest({
        id: "sample",
        version: "1",
        apiVersion: 1,
        format: "html",
        title: "Sample",
      }),
    ),
    code: "<p>first</p>",
  });
  await expect(
    pluginManagement.install({ ...entry, item: { ...entry.item, id: "demo" } }),
  ).rejects.toThrow(/checkout/);
  await pluginManagement.install(entry);
  expect(getRegisteredPlugins()[0]?.htmlSurface?.html).toBe(entry.snapshot.code);
  await pluginManagement.toggle(pluginSnapshot().rows[0]!);
  expect(getRegisteredPlugins()).toHaveLength(0);
  await pluginManagement.toggle(pluginSnapshot().rows[0]!);
  expect(pluginSnapshot().rows.map((row) => row.id)).toEqual(["sample"]);
  const changed = await pluginManagement.proposeEdit(
    "sample",
    entry.item.revision,
    htmlEntry,
    "<p>updated</p>",
  );
  expect((await pluginManagement.read("sample"))?.files[0]).toMatchObject({
    contents: entry.snapshot.code,
  });
  expect(records.get("sample")?.snapshot.code).toBe(entry.snapshot.code);
  await pluginManagement.install(changed, entry.item.revision);
  await expect(
    pluginManagement.proposeEdit("sample", entry.item.revision, htmlEntry, "old"),
  ).rejects.toThrow(/changed/);
  await expect(pluginManagement.install(entry, entry.item.revision)).rejects.toThrow(/changed/);
  expect(records.get("sample")?.snapshot.code).toBe(changed.snapshot.code);
  await expect(pluginManagement.remove("demo")).rejects.toThrow(/installed on this client/);
  expect(getRegisteredPlugins()[0]?.htmlSurface?.html).toBe(changed.snapshot.code);
  records.get("sample")!.snapshot.readme = "unreviewed";
  await pluginManagement.refresh();
  expect(pluginSnapshot().rejected).toEqual(["sample"]);
  expect(getRegisteredPlugins()).toHaveLength(0);
  delete records.get("sample")!.snapshot.readme;
  records.get("sample")!.snapshot.code = "tampered";
  await pluginManagement.refresh();
  expect(pluginSnapshot().rejected).toEqual(["sample"]);
  expect(getRegisteredPlugins()).toHaveLength(0);
  await pluginManagement.remove("sample");
  expect(choices.size).toBe(0);
  expect(records.size).toBe(0);
});

it("activates the reviewed JavaScript factory only when requested and cleans up the module", async () => {
  const entries = await inspectSource(await testCatalog().source);
  if (!Array.isArray(entries)) throw Error("Expected a catalog");
  const notes = await inspectSource(
    entries.find((entry) => entry.name === "project-notes")!.source,
  );
  if (Array.isArray(notes)) throw Error("Expected a plugin");
  expect(notes.item.files).toEqual([
    "README.md",
    jsEntry,
    pluginNamespace + "/mark.png",
    "plugin.json",
  ]);
  const remove = vi.fn();
  const append = vi.fn((script: { textContent: string; onerror: () => void }) => {
    void import(
      /* @vite-ignore */ "data:text/javascript," + encodeURIComponent(script.textContent)
    ).catch(script.onerror);
  });
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal(
    "document",
    Object.assign(new EventTarget(), { head: { append }, createElement: () => ({ remove }) }),
  );
  const plugin = await activateSnapshot(
    notes.item,
    notes.snapshot.code,
    new AbortController().signal,
  );
  expect(plugin.contribute?.toolsTabs?.[0]?.label).toBe("Notes");
  expect(append).toHaveBeenCalledOnce();
  expect(remove).toHaveBeenCalledOnce();
});

it("cancels a public repository check before it stages a plugin", async () => {
  const control = new AbortController();
  control.abort();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      init.signal?.throwIfAborted();
      return new Response("unexpected");
    }),
  );
  await expect(githubSource("https://github.com/owner/repo", control.signal)).rejects.toMatchObject(
    { name: "AbortError" },
  );
});

it("validates screenshot magic bytes, rejects spoofed or missing images, and loads README.md", async () => {
  const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const fakeBytes = new TextEncoder().encode("<svg onload=alert(1)>");
  const manifest = JSON.stringify(
    fixtureManifest({
      id: "visual",
      version: "1.0.0",
      apiVersion: 1,
      format: "html",
      title: "Visual",
      screenshots: [
        {
          light: pluginNamespace + "/screenshots/light.png",
          dark: pluginNamespace + "/screenshots/dark.png",
          alt: "Main view",
        },
      ],
    }),
  );
  const file = (name: string, content: BlobPart) =>
    Object.assign(new File([content], name), { webkitRelativePath: "visual/" + name });

  const prepared = await inspectSource(
    folderSource([
      file("plugin.json", manifest),
      file(htmlEntry, "<h1>Hi</h1>"),
      file("README.md", "# Visual\nShows a preview."),
      file(pluginNamespace + "/screenshots/light.png", pngHeader),
      file(pluginNamespace + "/screenshots/dark.png", pngHeader),
    ]),
  );
  if (Array.isArray(prepared)) throw Error("Expected prepared plugin");
  expect(prepared.snapshot.readme).toContain("Shows a preview.");
  expect(prepared.snapshot.screenshots).toHaveLength(1);
  expect(
    preparedToPackage(prepared)
      .files.filter((file) => "image" in file)
      .map((file) => file.path),
  ).toEqual([
    pluginNamespace + "/screenshots/light.png",
    pluginNamespace + "/screenshots/dark.png",
  ]);
  expect(prepared.snapshot.screenshots?.[0]).toMatchObject({
    alt: "Main view",
    light: {
      path: pluginNamespace + "/screenshots/light.png",
      mimeType: "image/png",
    },
    dark: {
      path: pluginNamespace + "/screenshots/dark.png",
      mimeType: "image/png",
    },
  });

  // Rejects missing declared screenshot
  await expect(
    inspectSource(
      folderSource([
        file("plugin.json", manifest),
        file(htmlEntry, "<h1>Hi</h1>"),
        file(pluginNamespace + "/screenshots/light.png", pngHeader),
      ]),
    ),
  ).rejects.toThrow(/Missing screenshot/);

  // Rejects spoofed PNG magic bytes
  await expect(
    inspectSource(
      folderSource([
        file("plugin.json", manifest),
        file(htmlEntry, "<h1>Hi</h1>"),
        file(pluginNamespace + "/screenshots/light.png", pngHeader),
        file(pluginNamespace + "/screenshots/dark.png", fakeBytes),
      ]),
    ),
  ).rejects.toThrow(/image\/png/);

  // Rejects tampered cached screenshot data URL
  await expect(
    prepareSnapshot({
      ...prepared.snapshot,
      screenshots: [
        {
          light: prepared.snapshot.screenshots![0]!.light!,
          dark: {
            path: pluginNamespace + "/screenshots/dark.png",
            mimeType: "image/png",
            dataUrl: "data:image/png;base64," + btoa("not a png"),
          },
        },
      ],
    }),
  ).rejects.toThrow(/image format/);
});

it("records origin metadata and checks catalog and direct GitHub sources for updates", async () => {
  const choices = await inspectSource(await testCatalog().source);
  if (!Array.isArray(choices)) throw Error("Expected catalog");
  const counterChoice = choices.find((entry) => entry.name === "counter")!;
  const counter = await inspectSource(counterChoice.source);
  if (Array.isArray(counter)) throw Error("Expected counter");
  expect(counter.snapshot.origin).toEqual({
    kind: "github",
    url: pluginCatalogUrl,
    entry: "plugins/counter",
  });

  const signal = new AbortController().signal;
  await expect(checkPluginUpdate(counter.item, counter.snapshot, signal)).resolves.toEqual({
    status: "up-to-date",
  });
  const stale = await prepareSnapshot({ ...counter.snapshot, code: "<h1>Old counter</h1>" });
  const available = await checkPluginUpdate(stale.item, stale.snapshot, signal);
  expect(available.status).toBe("available");
  if (available.status === "available") {
    expect(available.prepared.item.revision).toBe(counter.item.revision);
  }
  await expect(
    checkPluginUpdate({ ...stale.item, id: "other-id" }, stale.snapshot, signal),
  ).rejects.toThrow(/instead of "other-id"/);

  // GitHub tracking URL survives commit pinning and checks the branch for newer commits
  const sha1 = "1".repeat(40);
  const sha2 = "2".repeat(40);
  const manifest = JSON.stringify(
    fixtureManifest({
      id: "demo",
      version: "1.0.0",
      apiVersion: 1,
      format: "html",
      title: "Demo",
    }),
  );
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response(sha1))
    .mockResolvedValueOnce(new Response(manifest))
    .mockResolvedValueOnce(new Response("<p>v1</p>"))
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(sha2))
    .mockResolvedValueOnce(new Response(manifest))
    .mockResolvedValueOnce(new Response("<p>v2</p>"))
    .mockResolvedValueOnce(new Response(null, { status: 404 }));
  vi.stubGlobal("fetch", fetchMock);

  const initialSource = await githubSource(
    "https://github.com/acme/tools/tree/main/plugins/demo",
    signal,
  );
  const installed = await inspectSource(initialSource);
  if (Array.isArray(installed)) throw Error("Expected prepared plugin");
  expect(installed.snapshot.origin).toEqual({
    kind: "github",
    url: "https://github.com/acme/tools/tree/main/plugins/demo",
  });

  const ghUpdate = await checkPluginUpdate(installed.item, installed.snapshot, signal);
  expect(ghUpdate.status).toBe("available");
  if (ghUpdate.status === "available") {
    expect(ghUpdate.prepared.snapshot.code).toBe("<p>v2</p>");
    expect(ghUpdate.prepared.snapshot.source).toContain(sha2);
  }
});

it("preserves a declared local icon through review and rejects substituted or external icons", async () => {
  const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const source = (icon: unknown) => ({
    label: "sample",
    read: async (path: string) =>
      path === "plugin.json"
        ? JSON.stringify(fixtureManifest({ id: "sample", title: "Sample UI", icon, apiVersion: 1 }))
        : path === jsEntry
          ? "export default function activate() {}"
          : undefined,
    readBytes: vi.fn(async () => bytes),
  });
  expect(
    await readCatalogLogo(
      source({
        light: pluginNamespace + "/day.png",
        dark: pluginNamespace + "/night.png",
      }),
    ),
  ).toMatchObject({
    src: expect.any(String),
    darkSrc: expect.any(String),
  });
  const themed = await inspectSource(
    source({
      light: pluginNamespace + "/day.png",
      dark: pluginNamespace + "/night.png",
    }),
  );
  if (Array.isArray(themed)) throw Error("Expected plugin");
  expect(preparedToPackage(themed).files.map((file) => file.path)).toEqual(
    expect.arrayContaining([pluginNamespace + "/day.png", pluginNamespace + "/night.png"]),
  );
  const { darkIcon, ...missing } = themed.snapshot;
  await expect(prepareSnapshot(missing)).rejects.toThrow(/does not match/);
  if (!darkIcon) throw Error("Missing dark icon");
  expect(
    presentationChanged(themed.snapshot, {
      ...missing,
      darkIcon: { ...darkIcon, dataUrl: darkIcon.dataUrl + "changed" },
    }),
  ).toBe(true);
  const prepared = await inspectSource(source(pluginNamespace + "/icon.png"));
  if (Array.isArray(prepared)) throw Error("Expected plugin");
  expect(prepared.item.title).toBe("Sample UI");
  expect(prepared.snapshot.icon?.dataUrl).toMatch(/^data:image\/png;base64,/);
  await expect(
    prepareSnapshot({
      ...prepared.snapshot,
      icon: { path: "other.png", mimeType: "image/png", dataUrl: "" },
    }),
  ).rejects.toThrow(/does not match/);
  for (const path of ["../icon.png", "https://example.com/icon.png", "icon.svg"]) {
    const invalid = source(path);
    await expect(inspectSource(invalid)).rejects.toThrow(/icon path/);
    expect(invalid.readBytes).not.toHaveBeenCalled();
  }
});

it("stages edits to an installed copy without changing its identity or update origin", async () => {
  const current = {
    manifest: JSON.stringify(fixtureManifest({ id: "notes", apiVersion: 1 })),
    code: "export default function activate(){return {id:'notes'}}",
    source: "GitHub",
    origin: { kind: "github" as const, url: "https://github.com/example/notes" },
  };
  const before = await prepareSnapshot(current);
  const next = await prepareLocalEdit(current, jsEntry, current.code + " // local");
  expect(next.item.revision).not.toBe(before.item.revision);
  expect(next.snapshot.origin).toEqual(current.origin);
  expect(next.snapshot.source).toBe("Edited on this client");
  expect(current.code).toBe(before.snapshot.code);
  expect((await prepareLocalEdit(current, "README.md", "New docs")).snapshot.readme).toBe(
    "New docs",
  );
  await expect(
    prepareLocalEdit(current, "plugin.json", current.manifest.replace("notes", "other")),
  ).rejects.toThrow(/ID and format/);
  await expect(prepareLocalEdit(current, jsEntry, "")).rejects.toThrow(/empty/);
  await expect(prepareLocalEdit(current, "../index.js", "other")).rejects.toThrow(/text files/);
});

it("matches plugin origins only to corresponding project directories", () => {
  const github = {
    kind: "github" as const,
    url: "https://github.com/ChrisLally/t3code-plugin-catalog/tree/main/plugins/interface-extras",
  };
  expect(pluginSourceDirectory(github, "/Desktop/chrislally-t3code-plugin-catalog")).toBe(
    "plugins/interface-extras/",
  );
  expect(pluginSourceDirectory(github, "/Desktop/demo-t3code-plugins")).toBeUndefined();
  expect(
    pluginSourceDirectory({ ...github, entry: "../other" }, "/t3code-plugin-catalog"),
  ).toBeUndefined();
  expect(pluginSourceDirectory({ kind: "folder", name: "notes" }, "C:\\work\\notes")).toBe("");
});

it("offers a host-module package without installing it and checks its reviewed copy for updates", async () => {
  const files = new Map([
    [
      "plugin.json",
      JSON.stringify(fixtureManifest({ id: "demo", apiVersion: 1, hostModules: true })),
    ],
    [jsEntry, "export default function activate(){return {id:'demo'}}" + " ".repeat(1024 * 1024)],
  ]);
  const item = {
    id: "demo",
    apiVersion: 1,
    hostModules: true,
    optional: true,
    files: [...files.keys()],
    revision: "b".repeat(64),
  };
  const records = new Map<string, ClientRecord>();
  vi.spyOn(clientStore, "list").mockImplementation(async () => [...records.values()]);
  vi.spyOn(clientStore, "save").mockImplementation(async (_, record) => {
    records.set(record.id, record);
    return record.id;
  });
  vi.spyOn(clientStore, "remove").mockImplementation(async (_, id) => {
    records.delete(id);
  });
  const choices = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => choices.get(key) ?? null,
    setItem: (key: string, v: string) => choices.set(key, v),
    removeItem: (key: string) => choices.delete(key),
  });
  const fetch = vi.fn(async (url: string) => {
    if (url === "/plugins/registry.json")
      return Response.json({ entries: [item], installation: "e".repeat(32) });
    const text = files.get(url.slice(("/plugins/" + item.id + "/" + item.revision + "/").length));
    if (!text) throw Error("Unexpected package fetch");
    return new Response(text);
  });
  vi.stubGlobal("fetch", fetch);
  const live = vi.fn(async () => ({ id: "demo" }));
  const discover = async () => [{ manifest: { id: "demo", apiVersion: 1 }, activate: live }];
  setDevSourceDiscoveryForTest(discover);
  await pluginManagement.refresh();
  expect(pluginSnapshot().rows).toEqual([]);
  expect(fetch).toHaveBeenCalledTimes(1);
  const choice = bundledChoice(pluginSnapshot().available![0]!);
  const prepared = await inspectSource(choice.source);
  if (Array.isArray(prepared)) throw Error("Expected package");
  expect(prepared.item.hostModules).toBe(true);
  expect(records.size).toBe(0);
  expect(live).not.toHaveBeenCalled();
  setDevSourceDiscoveryForTest(async () => []);
  await pluginManagement.refresh();
  const activate = vi
    .spyOn(await import("./loader"), "activateSnapshot")
    .mockResolvedValue({ id: "demo" });
  await pluginManagement.install(prepared);
  expect(activate).toHaveBeenCalledWith(
    expect.objectContaining({ hostModules: true }),
    files.get(jsEntry),
    expect.any(AbortSignal),
  );
  expect(records.get("demo")?.snapshot.code).toBe(files.get(jsEntry));
  const check = () =>
    checkPluginUpdate(prepared.item, prepared.snapshot, new AbortController().signal, [item]);
  expect((await check()).status).toBe("up-to-date");
  files.set(jsEntry, files.get(jsEntry) + " // changed");
  expect((await check()).status).toBe("available");
  await pluginManagement.remove("demo");
  expect(pluginSnapshot().rows).toEqual([]);
  expect(pluginSnapshot().available?.[0]?.id).toBe("demo");
  expect(records.size).toBe(0);

  setDevSourceDiscoveryForTest(discover);
  await pluginManagement.refresh();
  expect(pluginSnapshot().rows).toEqual([]);
  expect(live).not.toHaveBeenCalled();
  const other = await prepareSnapshot({
    ...prepared.snapshot,
    source: "Local folder",
    origin: { kind: "folder", name: "demo" },
  });
  await pluginManagement.install(other);
  expect(pluginSnapshot().rows[0]?.development).toBeUndefined();
  expect(live).not.toHaveBeenCalled();
  await pluginManagement.remove("demo");
});

it("reads only the T3 namespace and reports unsupported top-level fields", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const pkg = fixtureManifest({ id: "sample", title: "Sample", author: "Author", apiVersion: 1 });
  const result = await prepareSnapshot({
    source: "folder",
    manifest: JSON.stringify({
      ...pkg,
      hostModules: true,
      extensions: { ...pkg.extensions, "org.example.other": { hostModules: true } },
    }),
    code: "export default function activate() {}",
  });
  expect(result.item).toMatchObject({ id: "sample", title: "Sample", author: "Author" });
  expect(result.item.hostModules).toBeUndefined();
  expect(warn).toHaveBeenCalledWith("Ignoring unknown plugin.json field", "hostModules");
});

it.each([
  { $schema: "https://example.com/unknown" },
  { author: "wrong type" },
  { extensions: { "org.example.other": { apiVersion: 1 } } },
  { extensions: { [pluginNamespace]: { apiVersion: 2 } } },
  { extensions: { [pluginNamespace]: { apiVersion: 1, icon: "outside.png" } } },
])("rejects unsupported packages before fetching code %j", async (invalid) => {
  const read = vi.fn(async () =>
    JSON.stringify({ ...fixtureManifest({ id: "demo", apiVersion: 1 }), ...invalid }),
  );
  await expect(inspectSource({ label: "test", read })).rejects.toThrow();
  expect(read).toHaveBeenCalledTimes(1);
});
