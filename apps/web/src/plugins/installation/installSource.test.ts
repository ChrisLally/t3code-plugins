import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { developmentAction } from "../manager/development";
import { jsEntry, htmlEntry, pluginNamespace } from "../catalog";
import { fixtureManifest, temporaryCatalog } from "../../../scripts/pluginFixtures";
import { preparedToPackage } from "../source-browser/inspectablePackage";
import { activateSnapshot } from "../loader";
import { expect, it, vi, afterEach, onTestFinished } from "vite-plus/test";
vi.stubEnv("VITE_PLUGINS_RELEASE", "0.0.0-20270101.25");
import {
  checkPluginUpdate,
  discoverCatalog,
  ownerChange,
  verifyOrigin,
  pluginCatalogUrl,
  folderSource,
  githubSource,
  githubBatch,
  inspectSource,
  readCatalogLogo,
  prepareSnapshot,
  prepareLocalEdit,
  presentationChanged,
  pluginSourceDirectory,
} from "./installSource";
import { clientStore, type ClientRecord } from "../clientStore";
import {
  developmentScope,
  pluginSnapshot,
  pluginManagement,
  getRegisteredPlugins,
} from "../registry";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const identity = { repositoryId: 123, ownerId: 456, ownerLogin: "acme" };
function metadata(name = "acme/tools", id = 123, owner = 456) {
  return Response.json({ id, full_name: name, owner: { id: owner, login: name.split("/")[0] } });
}
function testCatalog() {
  const { remove, pluginDir, read } = temporaryCatalog();
  onTestFinished(remove);
  const sha = "a".repeat(40);
  const prefix = "https://raw.githubusercontent.com/ChrisLally/t3code-plugin-catalog/" + sha + "/";
  vi.stubGlobal("fetch", async (url: string) => {
    if (
      url === "https://api.github.com/repos/ChrisLally/t3code-plugin-catalog" ||
      url === "https://api.github.com/repositories/123"
    )
      return metadata("ChrisLally/t3code-plugin-catalog");
    if (url === "https://api.github.com/repositories/123/commits/HEAD") return new Response(sha);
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
      fixtureManifest({
        id: "counter",
        minFrontendVersion: "0.0.0-20270101.25",
        format: "html",
        title: "Counter",
      }),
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

it("loads a catalog logo without downloading the plugin code or screenshots", async () => {
  const choices = await inspectSource(await testCatalog().source);
  if (!Array.isArray(choices)) throw Error("Expected a catalog");
  const source = choices[0]!.source;
  const read = vi.fn(source.read);
  const readBytes = vi.fn(source.readBytes!);
  expect((await readCatalogLogo({ ...source, read, readBytes }))?.src).toMatch(
    /^data:image\/png;base64,/,
  );
  expect(read.mock.calls.map(([path]) => path)).toEqual(["plugin.json"]);
  expect(readBytes.mock.calls.map(([path]) => path)).toEqual([pluginNamespace + "/mark.png"]);
});

it("matches checkout revisions for the same HTML and JavaScript packages", async () => {
  const { inspect } = await vi.importActual<{
    inspect: (dir: string) => Promise<{ revision: string; files: string[] }>;
  }>("../../../scripts/plugins.mjs");
  const { pluginDir, source } = testCatalog();
  const choices = await inspectSource(await source);
  if (!Array.isArray(choices)) throw Error("Expected a catalog");
  expect(choices.map((choice) => choice.name)).toContain("project-notes");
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
    fixtureManifest({
      id: "local",
      version: "1",
      minFrontendVersion: "0.0.0-20270101.25",
      author: "Ada",
    }),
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
  if (Array.isArray(prepared)) throw Error("Expected a plugin");
  const check = (files?: File[]) =>
    checkPluginUpdate(prepared.item, prepared.snapshot, new AbortController().signal, files);
  await expect(check()).rejects.toThrow(/Select the local folder/);
  const catalog = file(
    "marketplace.json",
    JSON.stringify({ plugins: [{ name: "local", source: "./plugins/local" }] }),
  );
  const updated = file("plugins/local/" + jsEntry, "export default function activate() {}");
  await expect(
    check([catalog, file("plugins/local/plugin.json", manifest), updated]),
  ).resolves.toMatchObject({
    status: "available",
    prepared: { item: { id: "local" } },
  });
  await expect(
    check([
      catalog,
      file("plugins/local/plugin.json", manifest.replace('"local"', '"different"')),
      updated,
    ]),
  ).rejects.toThrow(/different/);
  await expect(inspectSource(folderSource([file("plugin.json", manifest)]))).rejects.toThrow(
    /Missing .*index.js/,
  );
  await expect(
    prepareSnapshot({ source: "test", manifest, code: "export default 3" }),
  ).rejects.toThrow(/activate/);
});

it("pins a GitHub tree to a commit before reading the files", async () => {
  const sha = "a".repeat(40);
  const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(metadata("acme/demo"))
    .mockResolvedValueOnce(new Response(sha))
    .mockResolvedValueOnce(
      Response.json(
        fixtureManifest({
          id: "counter",
          version: "1",
          minFrontendVersion: "0.0.0-20270101.25",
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
    "https://api.github.com/repos/acme/demo",
    "https://api.github.com/repositories/123/commits/main",
    ...["plugin.json", htmlEntry, "README.md", pluginNamespace + "/screenshots/preview.png"].map(
      (file) => "https://raw.githubusercontent.com/acme/demo/" + sha + "/examples/counter/" + file,
    ),
  ]);
  expect(fetch.mock.calls[1]?.[1]).toMatchObject({
    credentials: "omit",
    redirect: "error",
    signal,
  });
});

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

function mockClientStorage() {
  const records = new Map<string, ClientRecord>();
  const choices = new Map<string, string>();
  vi.spyOn(clientStore, "list").mockImplementation(async (storage) =>
    storage.startsWith("development:") ? [] : [...records.values()],
  );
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
  return { records, choices };
}

it("binds stored pages to approvals, rejects changes and never overwrites checkout packages", async () => {
  const { records, choices } = mockClientStorage();
  vi.stubGlobal("fetch", async () =>
    Response.json({
      entries: [
        {
          id: "demo",
          revision: "a".repeat(64),
          minFrontendVersion: "0.0.0-20270101.25",
          files: [jsEntry],
        },
      ],
      installation: "e".repeat(32),
    }),
  );
  await pluginManagement.refresh();
  const entry = await prepareSnapshot({
    source: "folder",
    manifest: JSON.stringify(
      fixtureManifest({
        id: "sample",
        version: "1",
        minFrontendVersion: "0.0.0-20270101.25",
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
  await pluginManagement.toggle(pluginSnapshot().rows[1]!);
  expect(getRegisteredPlugins()).toHaveLength(0);
  await pluginManagement.toggle(pluginSnapshot().rows[1]!);
  expect(pluginSnapshot().rows.map((row) => row.id)).toEqual(["demo", "sample"]);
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
  const future = await prepareSnapshot({
    ...entry.snapshot,
    manifest: entry.snapshot.manifest.replace("20270101.25", "20270101.26"),
  });
  await expect(pluginManagement.install(future, entry.item.revision)).rejects.toThrow(
    /20270101.26.*20270101.25/,
  );
  expect(records.get("sample")?.revision).toBe(entry.item.revision);
  expect(getRegisteredPlugins()[0]?.htmlSurface?.html).toBe(entry.snapshot.code);
  await pluginManagement.install(changed, entry.item.revision);
  await expect(
    pluginManagement.proposeEdit("sample", entry.item.revision, htmlEntry, "old"),
  ).rejects.toThrow(/changed/);
  await expect(pluginManagement.install(entry, entry.item.revision)).rejects.toThrow(/changed/);
  expect(records.get("sample")?.snapshot.code).toBe(changed.snapshot.code);
  await expect(pluginManagement.remove("demo")).rejects.toThrow(/installed on this client/);
  expect(getRegisteredPlugins()[0]?.htmlSurface?.html).toBe(changed.snapshot.code);
  const old = records.get("sample")!;
  old.snapshot.manifest = old.snapshot.manifest.replace(
    '"minFrontendVersion":"0.0.0-20270101.25"',
    '"apiVersion":1',
  );
  await pluginManagement.refresh();
  expect(pluginSnapshot().rejected).toEqual(["sample"]);
  await pluginManagement.install(entry);
  expect(getRegisteredPlugins()[0]?.htmlSurface?.html).toBe(entry.snapshot.code);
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
      minFrontendVersion: "0.0.0-20270101.25",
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

  const light = pluginNamespace + "/screenshots/light.png";
  const dark = pluginNamespace + "/screenshots/dark.png";
  const inspect = (...images: File[]) =>
    inspectSource(
      folderSource([
        file("plugin.json", manifest),
        file(htmlEntry, "<h1>Hi</h1>"),
        file("README.md", "# Visual"),
        file(light, pngHeader),
        ...images,
      ]),
    );
  const prepared = await inspect(file(dark, pngHeader));
  if (Array.isArray(prepared)) throw Error("Expected plugin");
  expect(prepared.snapshot.readme).toBe("# Visual");
  expect(
    preparedToPackage(prepared)
      .files.filter((file) => "image" in file)
      .map((file) => file.path),
  ).toEqual([light, dark]);
  await expect(inspect()).rejects.toThrow(/Missing screenshot/);
  await expect(inspect(file(dark, fakeBytes))).rejects.toThrow(/image\/png/);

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
    ...identity,
    ownerLogin: "ChrisLally",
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
      minFrontendVersion: "0.0.0-20270101.25",
      format: "html",
      title: "Demo",
    }),
  );
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(metadata())
    .mockResolvedValueOnce(new Response(sha1))
    .mockResolvedValueOnce(new Response(manifest))
    .mockResolvedValueOnce(new Response("<p>v1</p>"))
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(metadata("new/tools", 123, 789))
    .mockResolvedValueOnce(new Response(sha1))
    .mockResolvedValueOnce(new Response(manifest))
    .mockResolvedValueOnce(new Response("<p>v1</p>"))
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(metadata("new/tools", 123, 789))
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
    ...identity,
    url: "https://github.com/acme/tools/tree/main/plugins/demo",
  });

  await expect(checkPluginUpdate(installed.item, installed.snapshot, signal)).resolves.toEqual({
    status: "up-to-date",
  });
  expect(installed.snapshot.origin).toEqual(initialSource.origin);
  expect(fetchMock.mock.calls[5]?.[0]).toBe("https://api.github.com/repositories/123");
  expect(fetchMock.mock.calls[7]?.[0]).toContain("/new/tools/" + sha1 + "/plugins/demo/");
  expect(
    ownerChange(initialSource.origin, { ...initialSource.origin, ownerLogin: "renamed" }),
  ).toBeUndefined();
  const ghUpdate = await checkPluginUpdate(installed.item, installed.snapshot, signal);
  expect(ghUpdate.status).toBe("available");
  if (ghUpdate.status === "available") {
    expect(ownerChange(installed.snapshot.origin, ghUpdate.prepared.snapshot.origin)).toContain(
      "@acme (ID 456) to @new (ID 789)",
    );
    expect(ghUpdate.prepared.snapshot.code).toBe("<p>v2</p>");
    expect(ghUpdate.prepared.snapshot.source).toContain("new/tools/tree/" + sha2);
    expect(ghUpdate.prepared.snapshot.origin).toMatchObject({
      ownerId: 789,
      ownerLogin: "new",
      url: initialSource.origin.url,
    });
    expect(installed.snapshot.origin).toMatchObject(identity);
  }
});

it("preserves a declared local icon through review and rejects substituted or external icons", async () => {
  const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const source = (icon: unknown) => ({
    label: "sample",
    read: async (path: string) =>
      path === "plugin.json"
        ? JSON.stringify(
            fixtureManifest({
              id: "sample",
              title: "Sample UI",
              icon,
              minFrontendVersion: "0.0.0-20270101.25",
            }),
          )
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
    manifest: JSON.stringify(
      fixtureManifest({ id: "notes", minFrontendVersion: "0.0.0-20270101.25" }),
    ),
    code: "export default function activate(){return {id:'notes'}}",
    source: "GitHub",
    origin: { kind: "github" as const, ...identity, url: "https://github.com/example/notes" },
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
    ...identity,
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

it("reads only the T3 namespace and reports unsupported top-level fields", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const pkg = fixtureManifest({
    id: "sample",
    title: "Sample",
    author: "Author",
    minFrontendVersion: "0.0.0-20270101.25",
  });
  const result = await prepareSnapshot({
    source: "folder",
    manifest: JSON.stringify({
      ...pkg,
      license: "MIT",
      repository: "https://github.com/ChrisLally/sample-plugin",
      hostModules: true,
      extensions: {
        [pluginNamespace]: { ...pkg.extensions[pluginNamespace], uses: ["saves-on-device"] },
        "org.example.other": { hostModules: true },
      },
    }),
    code: "export default function activate() {}",
  });
  expect(result.item).toMatchObject({
    id: "sample",
    title: "Sample",
    author: "Author",
    license: "MIT",
    repository: "https://github.com/ChrisLally/sample-plugin",
    uses: ["saves-on-device"],
  });
  expect(result.item.hostModules).toBeUndefined();
  expect(warn).toHaveBeenCalledWith("Ignoring unknown plugin.json field", "hostModules");
});

it.each([
  { $schema: "https://example.com/unknown" },
  { author: "wrong type" },
  { repository: "javascript:alert(1)" },
  { repository: "http://example.com/repo" },
  { extensions: { "org.example.other": { minFrontendVersion: "0.0.0-20270101.25" } } },
  { extensions: { [pluginNamespace]: { minFrontendVersion: "bad" } } },
  {
    extensions: {
      [pluginNamespace]: { minFrontendVersion: "0.0.0-20270101.25", icon: "outside.png" },
    },
  },
  {
    extensions: {
      [pluginNamespace]: { minFrontendVersion: "0.0.0-20270101.25", uses: ["unknown"] },
    },
  },
  {
    displayName: "Page",
    extensions: {
      [pluginNamespace]: {
        minFrontendVersion: "0.0.0-20270101.25",
        format: "html",
        uses: ["network"],
      },
    },
  },
])("rejects unsupported packages before fetching code %j", async (invalid) => {
  const read = vi.fn(async () =>
    JSON.stringify({
      ...fixtureManifest({ id: "demo", minFrontendVersion: "0.0.0-20270101.25" }),
      ...invalid,
    }),
  );
  await expect(inspectSource({ label: "test", read })).rejects.toThrow();
  expect(read).toHaveBeenCalledTimes(1);
});

it("limits development updates to the approved folder, format and access", async () => {
  const origin = {
    kind: "environment" as const,
    environmentId: EnvironmentId.make("test"),
    path: "/plugins/demo",
    label: "VM",
  };
  const manifest = (options: Partial<Parameters<typeof fixtureManifest>[0]>) =>
    JSON.stringify(
      fixtureManifest({ id: "demo", minFrontendVersion: "0.0.0-20270101.25", ...options }),
    );
  const html = { format: "html" as const, title: "Demo" };
  const first = await prepareSnapshot({
    source: "VM",
    origin,
    manifest: manifest(html),
    code: "first",
  });
  const row = { ...first.item, enabled: true, development: developmentScope(first)! };
  expect(developmentAction(row, await prepareSnapshot({ ...first.snapshot, code: "second" }))).toBe(
    "apply",
  );
  const js = await prepareSnapshot({
    ...first.snapshot,
    manifest: manifest({}),
    code: "export default function activate() {}",
  });
  const jsRow = { ...js.item, enabled: true, development: developmentScope(js)! };
  expect(developmentAction(jsRow, js)).toBe("reload");
  const wider = await prepareSnapshot({
    ...js.snapshot,
    manifest: manifest({ uses: ["runs-commands"] }),
  });
  expect(developmentAction(jsRow, wider)).toBe("review");
  for (const change of [
    js.snapshot,
    { origin: { ...origin, path: "/different" } },
    { origin: { ...origin, environmentId: EnvironmentId.make("other") } },
    { manifest: manifest({ ...html, connect: ["https://api.github.com"] }) },
  ])
    expect(developmentAction(row, await prepareSnapshot({ ...first.snapshot, ...change }))).toBe(
      "review",
    );
});

it("rejects a different repository before resolving any files and restricts name redirects", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(metadata("other/tools", 999))
    .mockResolvedValueOnce(
      Object.assign(
        { body: metadata().body, ok: true },
        { redirected: true, url: "https://example.com/repositories/123" },
      ),
    )
    .mockResolvedValueOnce(
      Object.assign(
        { body: metadata().body, ok: true },
        {
          redirected: true,
          url: "https://api.github.com/repositories/123",
        },
      ),
    )
    .mockResolvedValueOnce(new Response("a".repeat(40)));
  vi.stubGlobal("fetch", fetch);
  const saved = { kind: "github" as const, url: "https://github.com/acme/old", ...identity };
  const signal = new AbortController().signal;
  expect(() => verifyOrigin({ ...saved, repositoryId: 0 })).toThrow(/reinstall/);
  expect(() => verifyOrigin({ ...saved, ownerId: 1.2 })).toThrow(/reinstall/);
  await expect(githubSource(saved, signal)).rejects.toThrow(/identity/);
  await expect(githubSource(saved.url, signal)).rejects.toThrow(/identity/);
  expect((await githubSource(saved.url, signal)).origin).toEqual(saved);
  expect(fetch).toHaveBeenCalledTimes(4);
});

it("pins one commit per repository and ref for the manager and installed catalog plugins", async () => {
  const sha = "a".repeat(40);
  const fetch = vi.fn(async (url: string) => {
    if (url.endsWith("/repos/team/catalog"))
      return Response.json({
        id: 42,
        full_name: "team/catalog",
        owner: { login: "team", id: 7 },
        default_branch: "main",
      });
    if (url.endsWith("/commits/main")) return new Response(sha);
    if (url.endsWith("/commits/other")) return new Response("b".repeat(40));
    if (url.endsWith("/" + sha + "/marketplace.json"))
      return Response.json({
        plugins: ["one", "two"].map((name) => ({ name, source: "./plugins/" + name })),
      });
    throw Error("Unexpected request " + url);
  });
  vi.stubGlobal("fetch", fetch);
  const batch = githubBatch();
  const signal = new AbortController().signal;
  const url = "https://github.com/team/catalog";
  const manager = await githubSource(url + "/tree/main/plugins/plugin-manager", signal, batch);
  for (const id of ["one", "two"]) {
    const entry = "plugins/" + id;
    const result = await checkPluginUpdate(
      { id, revision: "installed" },
      {
        source: url + "/tree/" + sha + "/" + entry,
        origin: { ...manager.origin, url, entry },
        manifest: "",
        code: "",
      },
      signal,
      undefined,
      batch,
    );
    expect(result.status).toBe("up-to-date");
  }
  // The repository, its commit and its listing are each read once.
  expect(fetch).toHaveBeenCalledTimes(3);
  const other = await githubSource(
    { ...manager.origin, url: url + "/tree/other/plugins/one" },
    signal,
    batch,
  );
  expect(other.label).toContain("b".repeat(40));
  expect(fetch).toHaveBeenCalledTimes(4);
  await githubSource(url + "/tree/main/plugins/one", signal, githubBatch());
  expect(fetch).toHaveBeenCalledTimes(6);
});

it("remembers unchanged package bytes across passes but rechecks the owner and commit", async () => {
  const url = "https://github.com/team/catalog";
  const current = await prepareSnapshot({
    source: url + "/tree/" + "a".repeat(40),
    origin: { kind: "github", url, repositoryId: 42, ownerLogin: "team", ownerId: 7 },
    manifest: JSON.stringify(
      fixtureManifest({
        id: "counter",
        title: "Counter",
        format: "html",
        minFrontendVersion: "0.0.0-20270101.25",
      }),
    ),
    code: "<p>Counter</p>",
  });
  let owner = 7;
  let commit = "b".repeat(40);
  let downloads = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    if (url.endsWith("/repositories/42"))
      return Response.json({
        id: 42,
        full_name: "team/catalog",
        owner: { login: "team", id: owner },
      });
    if (url.endsWith("/commits/HEAD")) return new Response(commit);
    if (url.endsWith("/plugin.json")) {
      downloads++;
      return new Response(current.snapshot.manifest);
    }
    if (url.endsWith("/" + htmlEntry)) return new Response(current.snapshot.code);
    return new Response(null, { status: 404 });
  });
  const unchanged = new Map<string, string>();
  const check = () =>
    checkPluginUpdate(
      current.item,
      current.snapshot,
      new AbortController().signal,
      undefined,
      githubBatch(unchanged),
    );
  expect((await check()).status).toBe("up-to-date");
  await check();
  expect(downloads).toBe(1);
  commit = "c".repeat(40);
  await check();
  expect(downloads).toBe(2);
  owner = 8;
  await check();
  expect(downloads).toBe(3);
});

it("offers catalog plugins only when their release changes, unless the catalog follows its branch", async () => {
  const url = "https://github.com/team/catalog";
  const entry = "plugins/counter";
  // Our catalog uses SHA-256 commits.
  const commit = (letter: string) => letter.repeat(64);
  const manifest = (version: string) =>
    JSON.stringify(
      fixtureManifest({
        id: "counter",
        title: "Counter",
        format: "html",
        version,
        minFrontendVersion: "0.0.0-20270101.25",
      }),
    );
  // Each letter is one commit. "d" is the branch.
  const versions: Record<string, string> = {
    a: "0.0.0-20270102.9",
    b: "0.0.0-20270102.10",
    d: "0.0.0-20270102.11",
    f: "0.0.0-20270102.12",
  };
  let source: unknown = "./" + entry;
  const release = (letter: string, change = {}) => ({
    source: "git-subdir",
    url: url + ".git",
    path: entry,
    sha: commit(letter),
    ...change,
  });
  vi.stubGlobal("fetch", async (input: string) => {
    if (input.endsWith("/repositories/42") || input.endsWith("/repos/team/catalog"))
      return Response.json({
        id: 42,
        full_name: "team/catalog",
        owner: { login: "team", id: 7 },
        default_branch: "main",
      });
    if (input.includes("/commits/")) {
      const ref = input.split("/commits/")[1]!;
      return new Response(/^\w{64}$/.test(ref) ? ref : commit("d"));
    }
    const compared = /\/compare\/(\w)\w+\.\.\.main\?/.exec(input)?.[1];
    // "f" was only ever pushed to a fork.
    if (compared) return Response.json({ status: compared === "f" ? "diverged" : "ahead" });
    const [, letter = "", path] = /catalog\/(\w)\1{63}\/(.+)$/.exec(input) ?? [];
    if (path === "marketplace.json")
      return Response.json({ plugins: [{ name: "counter", source }] });
    const version = versions[letter];
    if (version && path === entry + "/plugin.json") return new Response(manifest(version));
    if (version && path === entry + "/" + htmlEntry) return new Response("<p>" + letter + "</p>");
    return new Response(null, { status: 404 });
  });
  const installed = (letter: string) =>
    prepareSnapshot({
      source: url + "/tree/" + commit(letter) + "/" + entry,
      origin: { kind: "github", url, repositoryId: 42, ownerLogin: "team", ownerId: 7, entry },
      manifest: manifest(versions[letter]!),
      code: "<p>" + letter + "</p>",
    });
  const check = async (letter: string, latest = false) => {
    const { item, snapshot } = await installed(letter);
    const { signal } = new AbortController();
    const result = await checkPluginUpdate(
      item,
      snapshot,
      signal,
      undefined,
      githubBatch(),
      latest,
    );
    return result.status === "available" ? result.prepared.snapshot.source : undefined;
  };
  const at = (letter: string) => url + "/tree/" + commit(letter) + "/" + entry;

  expect(await check("a")).toBe(at("d"));
  source = release("a");
  expect(await check("a")).toBeUndefined();
  expect(await check("a", true)).toBe(at("d"));
  source = release("b");
  expect(await check("a")).toBe(at("b"));
  // Going back to releases offers nothing until one is newer than the installed copy.
  expect(await check("d")).toBeUndefined();

  const root = await githubSource(url, new AbortController().signal);
  const open = async (latest: boolean) => {
    const { entries } = await discoverCatalog({ ...root, latest });
    const opened = await inspectSource(entries[0]!.source);
    return Array.isArray(opened) ? undefined : opened.snapshot;
  };
  expect(await open(false)).toMatchObject({ source: at("b"), origin: { url, entry } });
  expect(await open(true)).toMatchObject({ source: at("d"), origin: { url, entry } });

  source = release("f");
  await expect(check("a")).rejects.toThrow("not on the main branch");
  await expect(open(false)).rejects.toThrow("not on the main branch");
  const { signal } = new AbortController();
  await expect(inspectSource(await githubSource(at("f"), signal))).rejects.toThrow(
    "not on the main branch",
  );
  await expect(inspectSource(await githubSource(at("b"), signal))).resolves.toMatchObject({
    snapshot: { source: at("b") },
  });
  source = release("c");
  await expect(check("a")).rejects.toThrow("Missing plugin.json");
  source = release("b", { url: "https://github.com/other/catalog" });
  await expect(check("a")).rejects.toThrow("own repository");
  source = release("b", { sha: "main" });
  await expect(check("a")).rejects.toThrow("Invalid or duplicate catalog entry");
  source = "./plugins/other";
  await expect(check("a")).rejects.toThrow("no longer listed");
});
