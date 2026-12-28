import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { isAbsolutePath, resolveWorkspaceFilePath } from "@t3tools/shared/path";
import {
  checked,
  expectedMime,
  verifyImage,
  type ScreenshotMimeType,
  imageLimit,
  inspectPackage,
  jsLimit,
  limit,
  packageFiles,
  pluginMetadata,
} from "./package";
import {
  jsEntry,
  htmlEntry,
  iconPaths,
  pluginIdPattern,
  parseScreenshots,
  type PluginIcon,
  type PluginScreenshot,
  type Installed,
} from "./catalog";

export const validPath = /^[\w-][\w.-]*(\/[\w-][\w.-]*)*$/;

export type EnvironmentOrigin = {
  readonly kind: "environment";
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly path: string;
  readonly entry?: string;
};
export function environmentDirectory(origin: EnvironmentOrigin) {
  return origin.entry ? resolveWorkspaceFilePath(origin.entry, origin.path) : origin.path;
}
export type InstallOrigin =
  | EnvironmentOrigin
  | { readonly kind: "bundled"; readonly id: string }
  | { readonly kind: "github"; readonly url: string; readonly entry?: string }
  | { readonly kind: "folder"; readonly name: string };
export interface ScreenshotImage {
  path: string;
  mimeType: ScreenshotMimeType;
  dataUrl: string;
}
export interface SnapshotScreenshot {
  alt?: string;
  src?: ScreenshotImage;
  light?: ScreenshotImage;
  dark?: ScreenshotImage;
}
export interface Snapshot {
  source: string;
  origin?: InstallOrigin;
  manifest: string;
  code: string;
  readme?: string;
  icon?: ScreenshotImage;
  darkIcon?: ScreenshotImage;
  screenshots?: SnapshotScreenshot[];
}
export type Prepared = { item: Installed; snapshot: Snapshot };
export type Source = {
  label: string;
  origin?: InstallOrigin;
  read: (path: string, signal?: AbortSignal) => Promise<string | undefined>;
  readBytes?: (path: string, signal?: AbortSignal) => Promise<Uint8Array | undefined>;
};
export type Choice = { name: string; description?: string; source: Source };

export function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary);
}

export function base64ToBytes(encoded: string) {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function encodeScreenshotImage(path: string, bytes: Uint8Array): ScreenshotImage {
  const mimeType = verifyImage(path, bytes);
  return {
    path,
    mimeType,
    dataUrl: `data:${mimeType};base64,${bytesToBase64(bytes)}`,
  };
}

function verifyStoredImage(
  images: Map<string, Uint8Array<ArrayBuffer>>,
  expectedPath: string,
  image: ScreenshotImage | undefined,
): ScreenshotImage {
  if (!image || image.path !== expectedPath)
    throw Error("Stored screenshot does not match plugin.json: " + expectedPath);
  const mimeType = expectedMime(expectedPath);
  const prefix = `data:${mimeType};base64,`;
  if (image.mimeType !== mimeType || !image.dataUrl.startsWith(prefix))
    throw Error("Stored screenshot has an invalid image encoding: " + expectedPath);
  const bytes = base64ToBytes(image.dataUrl.slice(prefix.length));
  verifyImage(expectedPath, bytes);
  const prior = images.get(expectedPath);
  if (prior && (prior.length !== bytes.length || prior.some((byte, i) => byte !== bytes[i])))
    throw Error("Conflicting image contents for " + expectedPath);
  images.set(expectedPath, bytes);
  return { path: expectedPath, mimeType, dataUrl: image.dataUrl };
}

function verifyStoredScreenshots(
  images: Map<string, Uint8Array<ArrayBuffer>>,
  declared: PluginScreenshot[] | undefined,
  stored: SnapshotScreenshot[] | undefined,
): SnapshotScreenshot[] | undefined {
  if (!declared?.length && !stored?.length) return undefined;
  if (!declared?.length || stored?.length !== declared.length)
    throw Error("Stored screenshots do not match plugin.json.");
  return declared.map((expected, index) => {
    const shot = stored[index];
    if (!shot) throw Error("Stored screenshots do not match plugin.json.");
    const hasUnexpected =
      (!expected.src && shot.src !== undefined) ||
      (!expected.light && shot.light !== undefined) ||
      (!expected.dark && shot.dark !== undefined);
    if (hasUnexpected) throw Error("Stored screenshot variants do not match plugin.json.");
    return {
      ...(expected.alt ? { alt: expected.alt } : {}),
      ...(expected.src ? { src: verifyStoredImage(images, expected.src, shot.src) } : {}),
      ...(expected.light ? { light: verifyStoredImage(images, expected.light, shot.light) } : {}),
      ...(expected.dark ? { dark: verifyStoredImage(images, expected.dark, shot.dark) } : {}),
    };
  });
}

const githubUrlPattern =
  /^https:\/\/github\.com\/([\w-]+\/[\w-][\w.-]*)(?:\/tree\/([\w-][\w.-]*)(?:\/(.+?))?)?\/?$/;

export function verifyOrigin(
  origin: InstallOrigin | { kind: "example"; path: string } | undefined,
): InstallOrigin | undefined {
  if (origin === undefined) return undefined;
  if (!origin || typeof origin !== "object") throw Error("Invalid plugin origin.");
  if (origin.kind === "bundled") {
    if (typeof origin.id !== "string" || !pluginIdPattern.test(origin.id))
      throw Error("Invalid bundled plugin ID.");
    return { kind: "bundled", id: origin.id };
  }
  if (origin.kind === "environment") {
    if (
      typeof origin.environmentId !== "string" ||
      !origin.environmentId.trim() ||
      typeof origin.label !== "string" ||
      !origin.label.trim() ||
      typeof origin.path !== "string" ||
      !isAbsolutePath(origin.path) ||
      origin.path.split(/[\\/]/).includes("..") ||
      (origin.entry !== undefined &&
        (typeof origin.entry !== "string" || !validPath.test(origin.entry))) ||
      origin.path.includes("\0")
    )
      throw Error("Invalid environment plugin source.");
    return origin;
  }
  if (origin.kind === "example") {
    if (typeof origin.path !== "string" || !validPath.test(origin.path))
      throw Error("Invalid bundled example origin.");
    // Preserve reviewed snapshots without assigning a new remote source to old installs.
    return undefined;
  }
  if (origin.kind === "github") {
    if (typeof origin.url !== "string") throw Error("Invalid GitHub origin.");
    const match = githubUrlPattern.exec(origin.url.trim());
    if (!match || (match[3] && !validPath.test(match[3])))
      throw Error("Invalid GitHub origin URL.");
    if (
      origin.entry !== undefined &&
      (typeof origin.entry !== "string" || !validPath.test(origin.entry))
    )
      throw Error("Invalid GitHub catalog entry origin.");
    return {
      kind: "github",
      url: origin.url.trim(),
      ...(origin.entry !== undefined ? { entry: origin.entry } : {}),
    };
  }
  if (origin.kind === "folder") {
    if (typeof origin.name !== "string" || !origin.name.trim())
      throw Error("Invalid local folder origin.");
    return { kind: "folder", name: origin.name.trim() };
  }
  throw Error("Unsupported plugin origin.");
}

function subOrigin(parent: InstallOrigin | undefined, path: string): InstallOrigin | undefined {
  if (!parent) return undefined;
  if (parent.kind === "bundled") throw Error("Expected a plugin, not a catalog.");
  if (parent.kind === "environment" || parent.kind === "github")
    return { ...parent, entry: parent.entry ? parent.entry + "/" + path : path };
  return { kind: "folder", name: parent.name + "/" + path };
}

export async function prepareSnapshot(snapshot: Snapshot): Promise<Prepared> {
  const { source, origin, manifest, code, readme, screenshots } = snapshot;
  const verifiedOrigin = verifyOrigin(origin);
  const meta = pluginMetadata(manifest);
  if (!checked(code, "format" in meta ? limit : jsLimit).trim())
    throw Error("The plugin entry is empty.");
  if (readme !== undefined) checked(readme);
  const images = new Map<string, Uint8Array<ArrayBuffer>>();
  const [primary, dark] = iconPaths(meta.icon);
  const icon = primary ? verifyStoredImage(images, primary, snapshot.icon) : undefined;
  const darkIcon = dark ? verifyStoredImage(images, dark, snapshot.darkIcon) : undefined;
  if ((!primary && snapshot.icon) || (!dark && snapshot.darkIcon))
    throw Error("Unexpected stored plugin icon.");
  const verifiedScreenshots = verifyStoredScreenshots(images, meta.screenshots, screenshots);
  const html = "format" in meta;
  if (!html && !/\bexport\s+default\s+function\s+activate\s*\(/.test(code))
    throw Error(
      "Use a self-contained index.js with export default function activate() or install the build through the CLI.",
    );
  const files = packageFiles(meta, readme !== undefined);
  const item = await inspectPackage(meta, source, files, (path) => {
    if (path === "plugin.json") return manifest;
    if (path === jsEntry || path === "page.txt") return code;
    if (path === "README.md" && readme !== undefined) return readme;
    const image = images.get(path);
    if (!image) throw Error("Missing stored file: " + path);
    return image;
  });
  return {
    snapshot: {
      source,
      ...(verifiedOrigin ? { origin: verifiedOrigin } : {}),
      manifest,
      code,
      ...(readme !== undefined ? { readme } : {}),
      ...(icon ? { icon } : {}),
      ...(darkIcon ? { darkIcon } : {}),
      ...(verifiedScreenshots ? { screenshots: verifiedScreenshots } : {}),
    },
    item,
  };
}

export async function loadPresentationImages(
  meta: Pick<Installed, "icon" | "screenshots">,
  readBytes: Source["readBytes"],
  signal?: AbortSignal,
) {
  let screenshots: SnapshotScreenshot[] | undefined;
  const loadImage = async (path: string) => {
    const bytes = await readBytes?.(path, signal);
    if (!bytes) throw Error("Missing screenshot or icon declared in plugin.json: " + path);
    return encodeScreenshotImage(path, bytes);
  };
  const [icon, darkIcon] = await Promise.all(iconPaths(meta.icon).map(loadImage));
  const shots = parseScreenshots(meta.screenshots);
  if (shots) {
    screenshots = await Promise.all(
      shots.map(async (declared) => {
        const [src, light, dark] = await Promise.all([
          declared.src ? loadImage(declared.src) : undefined,
          declared.light ? loadImage(declared.light) : undefined,
          declared.dark ? loadImage(declared.dark) : undefined,
        ]);
        return {
          ...(declared.alt ? { alt: declared.alt } : {}),
          ...(src ? { src } : {}),
          ...(light ? { light } : {}),
          ...(dark ? { dark } : {}),
        };
      }),
    );
  }
  return {
    ...(icon ? { icon } : {}),
    ...(darkIcon ? { darkIcon } : {}),
    ...(screenshots ? { screenshots } : {}),
  };
}

export type CatalogLogo = { icon: PluginIcon; src: string; darkSrc?: string };

export async function readCatalogLogo(source: Source): Promise<CatalogLogo | undefined> {
  const text = await source.read("plugin.json");
  if (text === undefined) return;
  const { icon } = pluginMetadata(text);
  if (!icon) return;
  const images = await loadPresentationImages({ icon }, source.readBytes);
  if (!images.icon) return;
  return {
    icon,
    src: images.icon.dataUrl,
    ...(images.darkIcon ? { darkSrc: images.darkIcon.dataUrl } : {}),
  };
}

export async function inspectSource(
  source: Source,
  signal?: AbortSignal,
): Promise<Prepared | Choice[]> {
  const manifest = await source.read("plugin.json", signal);
  if (manifest !== undefined) {
    const meta = pluginMetadata(manifest);
    if (source.origin?.kind === "bundled" && source.origin.id !== meta.id)
      throw Error("Bundled plugin ID does not match its manifest.");
    const entry = "format" in meta ? htmlEntry : jsEntry;
    const code = await source.read(entry, signal);
    if (code === undefined) throw Error("Missing " + entry + " next to plugin.json.");
    const readme = await source.read("README.md", signal);
    const images = await loadPresentationImages(meta, source.readBytes, signal);
    return prepareSnapshot({
      source: source.label,
      ...(source.origin ? { origin: source.origin } : {}),
      manifest,
      code,
      ...(readme !== undefined ? { readme } : {}),
      ...images,
    });
  }
  const text = await source.read("marketplace.json", signal);
  if (text === undefined)
    throw Error(
      "No plugin.json or marketplace.json found. Select the plugin folder or catalog root.",
    );
  return marketplaceEntries(source, text);
}

export function marketplaceEntries(source: Source, text: string): Choice[] {
  const { plugins } = JSON.parse(checked(text));
  if (!Array.isArray(plugins) || !plugins.length || plugins.length > 1000)
    throw Error("Expected a catalog with 1–1,000 entries.");
  const names = new Set<string>();
  return plugins.map((plugin) => {
    const path = typeof plugin?.source === "string" ? plugin.source.replace(/^\.\//, "") : "";
    if (
      !validPath.test(path) ||
      typeof plugin.name !== "string" ||
      !plugin.name.trim() ||
      names.has(plugin.name) ||
      (plugin.description !== undefined && typeof plugin.description !== "string")
    )
      throw Error("Invalid or duplicate marketplace entry.");
    names.add(plugin.name);
    return {
      name: plugin.name,
      description: plugin.description,
      source: childSource(source, path),
    };
  });
}

export async function discoverCatalog(source: Source, directories?: () => Promise<string[]>) {
  const text = await source.read("marketplace.json");
  if (text !== undefined)
    return { entries: marketplaceEntries(source, text), errors: [] as string[] };
  if (!directories) throw Error("Choose a GitHub folder containing marketplace.json.");
  if ((await source.read("plugin.json")) !== undefined)
    throw Error(
      "This folder contains one plugin. Choose its parent as the source or install it directly.",
    );
  const errors: string[] = [];
  const folders = (await directories()).filter((path) => {
    if (path === "node_modules" || (path.startsWith(".") && !path.includes("/"))) return false;
    if (validPath.test(path) && !path.includes("/")) return true;
    errors.push(
      "Skipped " +
        path +
        ". Use a folder name with letters, numbers, dots, underscores or hyphens.",
    );
    return false;
  });
  if (folders.length > 100)
    throw Error("Choose a smaller folder or add marketplace.json for more than 100 folders.");
  const entries: Choice[] = [];
  for (let i = 0; i < folders.length; i += 4) {
    const batch = await Promise.allSettled(
      folders.slice(i, i + 4).map(async (path) => {
        const child = childSource(source, path);
        const manifest = await child.read("plugin.json");
        if (manifest === undefined) return;
        const meta = pluginMetadata(manifest);
        if (meta.description !== undefined && typeof meta.description !== "string")
          throw Error("Expected a text description.");
        return {
          name: meta.id,
          ...(meta.description ? { description: meta.description } : {}),
          source: child,
        };
      }),
    );
    for (const [offset, result] of batch.entries()) {
      if (result.status === "rejected") {
        if (result.reason instanceof DOMException && result.reason.name === "AbortError")
          throw result.reason;
        errors.push(folders[i + offset] + ": " + String(result.reason));
      } else if (result.value) entries.push(result.value);
    }
  }
  return { entries, errors };
}

export function folderSource(files: File[]): Source {
  const root = files[0]?.webkitRelativePath.split("/")[0];
  if (!root) throw Error("Select a folder containing plugin.json or marketplace.json.");
  const entries = new Map(files.map((file) => [file.webkitRelativePath, file]));
  return {
    label: "Local folder · " + root,
    origin: { kind: "folder", name: root },
    read: async (path) => {
      const file = entries.get(root + "/" + path);
      if (!file) return undefined;
      if (file.size > (path.endsWith("index.js") ? jsLimit : limit))
        throw Error(path + " exceeds the plugin size limit.");
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        await file.arrayBuffer(),
      );
    },
    readBytes: async (path) => {
      const file = entries.get(root + "/" + path);
      if (!file) return undefined;
      if (file.size > imageLimit) throw Error(path + " exceeds 2 MiB.");
      return new Uint8Array(await file.arrayBuffer());
    },
  };
}

export async function downloadBytes(
  url: string,
  signal: AbortSignal,
  maxBytes: number,
  accept = "*/*",
  service = "GitHub",
): Promise<Uint8Array | undefined> {
  const response = await fetch(url, {
    signal,
    headers: { Accept: accept },
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
  if (response.status === 404) return undefined;
  if (!response.ok || !response.body)
    throw Error(
      service === "GitHub"
        ? "GitHub request failed (" + response.status + "). Check the URL and GitHub rate limits."
        : "Environment download failed (" + response.status + ").",
    );
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes)
        throw Error(`${service} response exceeds ${maxBytes === imageLimit ? "2 MiB" : "1 MiB"}.`);
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  const merged = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

async function download(url: string, signal: AbortSignal, accept = "*/*") {
  const bytes = await downloadBytes(
    url,
    signal,
    url.endsWith("/index.js") ? jsLimit : limit,
    accept,
  );
  if (!bytes) return undefined;
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
}

export async function githubSource(input: string, signal: AbortSignal): Promise<Source> {
  const normalized = input.trim().replace(/\/$/, "");
  const match = githubUrlPattern.exec(normalized);
  if (!match || (match[3] && !validPath.test(match[3])))
    throw Error("Use a public GitHub repository or folder URL.");
  const [, repo, ref = "HEAD", folder] = match;
  const sha = (
    await download(
      "https://api.github.com/repos/" + repo + "/commits/" + ref,
      signal,
      "application/vnd.github.sha",
    )
  )?.trim();
  if (typeof sha !== "string" || !/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(sha))
    throw Error("Cannot resolve the public GitHub repository or revision.");
  const path = repo + "/" + sha + (folder ? "/" + folder : "");
  return {
    label: "https://github.com/" + repo + "/tree/" + sha + (folder ? "/" + folder : ""),
    origin: { kind: "github", url: normalized },
    read: (file, request = signal) =>
      download("https://raw.githubusercontent.com/" + path + "/" + file, request),
    readBytes: (file, request = signal) =>
      downloadBytes("https://raw.githubusercontent.com/" + path + "/" + file, request, imageLimit),
  };
}

export const pluginCatalogUrl = "https://github.com/ChrisLally/t3code-plugin-catalog";

function childSource(
  parent: Source,
  path: string,
  origin = subOrigin(parent.origin, path),
): Source {
  return {
    label: parent.label + "/" + path,
    ...(origin ? { origin } : {}),
    read: (file, signal) => parent.read(path + "/" + file, signal),
    ...(parent.readBytes
      ? { readBytes: (file, signal) => parent.readBytes!(path + "/" + file, signal) }
      : {}),
  };
}

export async function prepareLocalEdit(current: Snapshot, path: string, contents: string) {
  const before = pluginMetadata(current.manifest);
  const html = "format" in before;
  const entry = html ? htmlEntry : jsEntry;
  if (path !== entry && path !== "plugin.json" && path !== "README.md")
    throw Error("Only plugin text files can be edited.");
  const next = await prepareSnapshot({
    ...current,
    source: "Edited on this client",
    ...(path === entry
      ? { code: contents }
      : path === "plugin.json"
        ? { manifest: contents }
        : { readme: contents }),
  });
  if (next.item.id !== before.id || (next.item.format === "html") !== html)
    throw Error("Keep the plugin ID and format unchanged when editing an installed copy.");
  return next;
}

export function presentationChanged(current: Snapshot, candidate: Snapshot) {
  return (
    current.icon?.dataUrl !== candidate.icon?.dataUrl ||
    current.darkIcon?.dataUrl !== candidate.darkIcon?.dataUrl ||
    JSON.stringify(current.screenshots ?? []) !== JSON.stringify(candidate.screenshots ?? [])
  );
}

export type PluginUpdateCheck =
  | { readonly status: "up-to-date" }
  | { readonly status: "available"; readonly prepared: Prepared };

export function bundledChoice(item: Installed): Choice {
  const readFile = async (path: string) => {
    if (item.format === "html" && path === htmlEntry) path = "page.txt";
    if (!item.files.includes(path)) return undefined;
    const response = await fetch("/plugins/" + item.id + "/" + item.revision + "/" + path, {
      cache: "no-store",
    });
    if (!response.ok)
      throw Error("Could not load " + path + " for " + item.id + " (" + response.status + ").");
    return response;
  };
  return {
    name: item.id,
    ...(item.description ? { description: item.description } : {}),
    source: {
      label: "Included with this frontend",
      origin: { kind: "bundled", id: item.id },
      read: async (path) => {
        const file = await readFile(path);
        if (file)
          return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
            await file.arrayBuffer(),
          );
      },
      readBytes: async (path) => {
        const response = await readFile(path);
        return response ? new Uint8Array(await response.arrayBuffer()) : undefined;
      },
    },
  };
}

export async function checkPluginUpdate(
  installed: Pick<Installed, "id" | "revision">,
  current: Snapshot,
  signal: AbortSignal,
  available: readonly Installed[] = [],
): Promise<PluginUpdateCheck> {
  const origin = verifyOrigin(current.origin);
  if (!origin)
    throw Error(
      "This installation has no saved update source. Reinstall it once to enable updates.",
    );
  if (origin.kind === "folder") throw Error("Select the local folder again to check for updates.");
  let source: Source;
  if (origin.kind === "bundled") {
    const item = available.find((entry) => entry.id === origin.id);
    if (!item) throw Error("This frontend no longer includes the plugin.");
    source = bundledChoice(item).source;
  } else if (origin.kind === "environment") {
    const { environmentSource } = await import("./environmentSource");
    source = environmentSource(origin, signal);
  } else {
    const root = await githubSource(origin.url, signal);
    source = origin.entry ? childSource(root, origin.entry, origin) : root;
  }
  const result = await inspectSource(source);
  if (Array.isArray(result))
    throw Error("The saved source now points to a catalog instead of a plugin.");
  if (result.item.id !== installed.id)
    throw Error(
      `Source returned plugin "${result.item.id}" instead of "${installed.id}". Update cancelled.`,
    );
  if (installed.revision === result.item.revision) return { status: "up-to-date" };
  return { status: "available", prepared: result };
}

// A client installation only records its origin, never a trusted filesystem path.
export function pluginSourceDirectory(origin: InstallOrigin, projectRoot: string) {
  if (origin.kind === "bundled" || origin.kind === "environment") return;
  const name = projectRoot.replaceAll("\\", "/").split("/").filter(Boolean).at(-1)?.toLowerCase();
  if (!name) return;
  if (origin.kind === "folder") {
    if (!validPath.test(origin.name)) return;
    const [folder, ...rest] = origin.name.split("/");
    if (name !== folder?.toLowerCase()) return;
    return rest.length ? rest.join("/") + "/" : "";
  }
  const match = githubUrlPattern.exec(origin.url);
  if (!match?.[1]) return;
  const repo = match[1].toLowerCase();
  if (name !== repo.split("/")[1] && name !== repo.replace("/", "-")) return;
  const path = [match[3], origin.entry].filter(Boolean).join("/");
  return path === "" ? "" : validPath.test(path) ? path + "/" : undefined;
}
