import {
  htmlMetadata,
  pluginIdPattern,
  parseCatalog,
  parseIcon,
  parseScreenshots,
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

export function pluginMetadata(text: string) {
  const manifest = JSON.parse(checked(text));
  if (
    !manifest ||
    manifest.apiVersion !== 1 ||
    typeof manifest.id !== "string" ||
    !pluginIdPattern.test(manifest.id)
  )
    throw Error("Expected a plugin.json with an ID and apiVersion 1.");
  if (manifest.format === "html") return htmlMetadata(manifest);
  if (
    manifest.format !== undefined ||
    (manifest.hostModules !== undefined && typeof manifest.hostModules !== "boolean") ||
    manifest.connect !== undefined
  )
    throw Error("Expected a JavaScript or HTML plugin with a valid manifest.");
  const { id, title, icon, version, description, author, screenshots } = manifest;
  const parsedIcon = parseIcon(icon);
  const parsedScreenshots = parseScreenshots(screenshots);
  return {
    id,
    ...(manifest.hostModules ? { hostModules: true } : {}),
    ...(title !== undefined ? { title } : {}),
    ...(parsedIcon ? { icon: parsedIcon } : {}),
    ...(version !== undefined ? { version } : {}),
    description,
    author,
    ...(parsedScreenshots ? { screenshots: parsedScreenshots } : {}),
    apiVersion: 1,
  };
}

// Preserve published paths and ordering. HTML is served as inert text.
export function packageFiles(meta: ReturnType<typeof pluginMetadata>, hasReadme: boolean) {
  const html = "format" in meta;
  const files = [
    "plugin.json",
    html ? "page.txt" : "index.js",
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
