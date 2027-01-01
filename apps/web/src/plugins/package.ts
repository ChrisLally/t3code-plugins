import { versionPattern } from "./releaseVersion.ts";
import {
  checkOrigins,
  jsEntry,
  pluginNamespace,
  pluginIdPattern,
  parseCatalog,
  parseIcon,
  parseKeywords,
  parseRepositoryUrl,
  parseScreenshots,
  parseUses,
  presentationImages,
  type Installed,
} from "./catalog.ts";

export const limit = 1024 * 1024;
export const jsLimit = 2 * limit;
export const imageLimit = 2 * limit;
const encoder = new TextEncoder();

export function checked(text: string, max = limit) {
  if (typeof text !== "string" || encoder.encode(text).length > max)
    throw Error("Plugin file exceeds " + max / limit + " MiB.");
  return text;
}

export type ScreenshotMimeType = "image/png" | "image/jpeg" | "image/webp";

export function expectedMime(path: string): ScreenshotMimeType {
  const lower = path.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  throw Error("Screenshots must be PNG, JPEG or WebP images: " + path);
}

function hasMagicBytes(mime: ScreenshotMimeType, bytes: Uint8Array) {
  if (mime === "image/png")
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  if (mime === "image/jpeg")
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  );
}

export function verifyImage(path: string, bytes: Uint8Array) {
  const mimeType = expectedMime(path);
  if (bytes.byteLength === 0 || bytes.byteLength > imageLimit)
    throw Error(`Screenshot ${path} must be non-empty and at most 2 MiB.`);
  if (!hasMagicBytes(mimeType, bytes))
    throw Error(`Screenshot ${path} does not match its ${mimeType} image format.`);
  return mimeType;
}

export const manifestSchema = "https://agent-plugins.org/schemas/1.1.0/plugin.schema.json";

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

const strings = [
  "version",
  "displayName",
  "description",
  "homepage",
  "repository",
  "license",
  "privacyPolicyUrl",
  "termsOfServiceUrl",
];
const fields = new Set(["$schema", "name", "author", "keywords", "extensions", ...strings]);

export function pluginMetadata(text: string) {
  const data: unknown = JSON.parse(checked(text));
  if (!object(data) || data.$schema !== manifestSchema)
    throw Error("Expected an Agent Plugins 1.1.0 plugin.json. Reinstall from an updated source.");
  for (const key of Object.keys(data)) {
    if (!fields.has(key)) console.warn("Ignoring unknown plugin.json field", key);
  }
  const { name, author, extensions } = data;
  if (typeof name !== "string" || name.length > 64 || !pluginIdPattern.test(name))
    throw Error("Use a lowercase hyphenated plugin name of up to 64 characters for T3 Code.");
  for (const field of strings)
    if (data[field] !== undefined && typeof data[field] !== "string")
      throw Error("Invalid plugin.json field: " + field);
  if (
    author !== undefined &&
    (!object(author) ||
      Object.entries(author).some(
        ([key, value]) => !["name", "email", "url"].includes(key) || typeof value !== "string",
      ))
  )
    throw Error("Invalid plugin.json author.");
  const keywords = parseKeywords(data.keywords, "plugin.json");
  if (
    !object(extensions) ||
    !Object.values(extensions).every(object) ||
    !object(extensions[pluginNamespace])
  )
    throw Error("Expected a " + pluginNamespace + " extension in plugin.json.");
  const ui = extensions[pluginNamespace];
  if (
    typeof ui.minFrontendVersion !== "string" ||
    !versionPattern.test(ui.minFrontendVersion) ||
    Object.keys(ui).some(
      (key) =>
        ![
          "minFrontendVersion",
          "format",
          "hostModules",
          "connect",
          "icon",
          "screenshots",
          "uses",
        ].includes(key),
    )
  )
    throw Error(
      "Update the plugin. Expected minFrontendVersion (0.0.0-YYYYMMDD.N) and supported extension fields.",
    );
  const icon = parseIcon(ui.icon);
  const repository = parseRepositoryUrl(data.repository);
  const screenshots = parseScreenshots(ui.screenshots);
  const meta = {
    id: name,
    ...(keywords ? { keywords } : {}),
    minFrontendVersion: ui.minFrontendVersion,
    ...(typeof data.displayName === "string" ? { title: data.displayName } : {}),
    ...(typeof data.description === "string" ? { description: data.description } : {}),
    ...(typeof data.version === "string" ? { version: data.version } : {}),
    ...(typeof author?.name === "string" ? { author: author.name } : {}),
    ...(typeof data.license === "string" && data.license.trim()
      ? { license: data.license.trim() }
      : {}),
    ...(repository ? { repository } : {}),
    ...(icon ? { icon } : {}),
    ...(screenshots ? { screenshots } : {}),
  };
  if (presentationImages(meta).some((path) => !path.startsWith(pluginNamespace + "/")))
    throw Error("Plugin artwork must be inside " + pluginNamespace + "/.");
  if (ui.format === "html") {
    const { connect = [] } = ui;
    if (ui.uses !== undefined)
      throw Error("HTML plugins declare connect instead of uses in plugin.json.");
    if (ui.hostModules !== undefined || !meta.title?.trim() || !Array.isArray(connect))
      throw Error("Expected an HTML manifest with a displayName and no JavaScript contributions.");
    checkOrigins(connect);
    return { ...meta, format: "html" as const, connect };
  }
  if (
    ui.format !== undefined ||
    (ui.hostModules !== undefined && typeof ui.hostModules !== "boolean") ||
    ui.connect !== undefined
  )
    throw Error("Expected a JavaScript or HTML plugin with a valid manifest.");
  const uses = parseUses(ui.uses);
  return {
    ...meta,
    ...(ui.hostModules ? { hostModules: true } : {}),
    ...(uses ? { uses } : {}),
  };
}

// Preserve published paths and ordering. HTML is served as inert text.
export function packageFiles(meta: ReturnType<typeof pluginMetadata>, hasReadme: boolean) {
  const html = "format" in meta;
  const files = [
    "plugin.json",
    html ? "page.txt" : jsEntry,
    ...(hasReadme ? ["README.md"] : []),
    ...presentationImages(meta),
  ];
  return html ? files : files.sort();
}

type FileBytes = string | ArrayBuffer | Uint8Array<ArrayBuffer>;
type ReadFile = (name: string) => FileBytes | Promise<FileBytes>;

async function digest(data: FileBytes) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    typeof data === "string" ? encoder.encode(data) : data,
  );
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function packageRevision(files: readonly string[], read: ReadFile) {
  const entries = await Promise.all(
    files.map(async (name) => [name, await digest(await read(name))]),
  );
  return digest(JSON.stringify(entries));
}

export async function inspectPackage(
  meta: ReturnType<typeof pluginMetadata>,
  source: string | undefined,
  files: string[],
  read: ReadFile,
): Promise<Installed> {
  const revision = await packageRevision(files, read);
  return parseCatalog({
    installation: "0".repeat(32),
    entries: [{ ...meta, source, files, revision }],
  }).entries[0]!;
}
