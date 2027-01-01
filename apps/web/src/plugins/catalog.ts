import { versionPattern } from "./releaseVersion.ts";
export interface PluginScreenshot {
  src?: string;
  light?: string;
  dark?: string;
  alt?: string;
}
export interface Installed {
  format?: "html";
  title?: string;
  connect?: string[];
  id: string;
  version?: string;
  description?: string;
  author?: string;
  license?: string;
  repository?: string;
  icon?: PluginIcon;
  screenshots?: PluginScreenshot[];
  revision: string;
  minFrontendVersion: string;
  files: string[];
  source?: string;
  hostModules?: boolean;
  uses?: PluginUse[];
}
export interface Catalog {
  root: string;
  installation: string;
  entries: Installed[];
}
export const pluginNamespace = "com.christopherlally.t3code-plugins";
export const jsEntry = pluginNamespace + "/index.js";
export const htmlEntry = pluginNamespace + "/index.html";
export const pluginIdPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const screenshotPathPattern = /^[\w-][\w.-]*(\/[\w-][\w.-]*)*\.(?:png|jpe?g|webp)$/i;
const maxScreenshots = 6;
const maxScreenshotAltLength = 200;

type Themed = { light: string; dark: string };
export type PluginIcon =
  | string
  | (({ src: string } | Themed | { mask: string }) & {
      background?: string | Themed;
    });

function iconPath(path: unknown) {
  if (typeof path !== "string" || !screenshotPathPattern.test(path))
    throw Error("Expected a relative PNG, JPEG or WebP icon path.");
  return path;
}

function solidColor(value: unknown) {
  if (typeof value !== "string" || !/^#[0-9a-fA-F]{6}$/.test(value))
    throw Error("Use an opaque #RRGGBB icon background.");
  return value;
}

function themed(value: unknown, parse: (v: unknown) => string): Themed {
  if (
    !value ||
    typeof value !== "object" ||
    !("light" in value) ||
    !("dark" in value) ||
    Object.keys(value).length !== 2
  )
    throw Error("Provide both light and dark values for a themed icon or background.");
  return { light: parse(value.light), dark: parse(value.dark) };
}

export function parseIcon(value: unknown): PluginIcon | undefined {
  if (value === undefined) return undefined;
  if (typeof value === "string") return iconPath(value);
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Invalid plugin icon.");
  const { background, ...art } = value as Record<string, unknown>;
  const options =
    background === undefined
      ? {}
      : {
          background:
            typeof background === "string"
              ? solidColor(background)
              : themed(background, solidColor),
        };
  if (Object.keys(art).length === 1) {
    if ("src" in art) return { src: iconPath(art.src), ...options };
    if ("mask" in art) return { mask: iconPath(art.mask), ...options };
  }
  return { ...themed(art, iconPath), ...options };
}

export function iconPaths(icon?: PluginIcon): string[] {
  if (!icon) return [];
  if (typeof icon === "string") return [icon];
  if ("src" in icon) return [icon.src];
  if ("mask" in icon) return [icon.mask];
  return [icon.light, icon.dark];
}

export function presentationImages(item: Pick<Installed, "icon" | "screenshots">) {
  const paths: (string | undefined)[] = iconPaths(parseIcon(item.icon));
  for (const shot of parseScreenshots(item.screenshots) ?? [])
    paths.push(shot.src, shot.light, shot.dark);
  return [...new Set(paths.filter((path): path is string => path !== undefined))];
}

export function parseScreenshots(value: unknown): PluginScreenshot[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > maxScreenshots)
    throw Error(`Expected up to ${maxScreenshots} screenshots in plugin.json.`);
  if (value.length === 0) return undefined;
  const seen = new Set<string>();
  const checkPath = (path: unknown) => {
    if (typeof path !== "string" || !screenshotPathPattern.test(path) || seen.has(path))
      throw Error("Invalid or duplicate screenshot path: " + String(path));
    seen.add(path);
    return path;
  };
  return value.map((item) => {
    if (typeof item === "string") return { src: checkPath(item) };
    if (!item || typeof item !== "object" || Array.isArray(item))
      throw Error(
        "Each screenshot must be a relative image path or an object with src or light/dark paths.",
      );
    const { src, light, dark, alt, ...extra } = item as Record<string, unknown>;
    if (Object.keys(extra).length > 0)
      throw Error("Unexpected field in screenshot entry in plugin.json.");
    const hasSrc = src !== undefined;
    const hasThemed = light !== undefined || dark !== undefined;
    if ((hasSrc && hasThemed) || (!hasSrc && !hasThemed))
      throw Error("Each screenshot must set either src or light/dark image paths.");
    if (
      alt !== undefined &&
      (typeof alt !== "string" || !alt.trim() || alt.trim().length > maxScreenshotAltLength)
    )
      throw Error("Screenshot alt text must be a short non-empty string.");
    const parsed: PluginScreenshot = {
      ...(hasSrc ? { src: checkPath(src) } : {}),
      ...(light !== undefined ? { light: checkPath(light) } : {}),
      ...(dark !== undefined ? { dark: checkPath(dark) } : {}),
      ...(alt !== undefined ? { alt: alt.trim() } : {}),
    };
    return parsed;
  });
}

export function pluginReadmeUrl(value: string) {
  const url = URL.parse(value);
  return url?.protocol === "https:" && !url.username && !url.password ? url.href : undefined;
}

export function parseRepositoryUrl(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw Error("Invalid plugin.json repository URL.");
  const trimmed = value.trim();
  const parsed = URL.parse(trimmed);
  if (!parsed || parsed.protocol !== "https:" || !parsed.hostname)
    throw Error("Expected an https:// URL for repository in plugin.json.");
  return parsed.href;
}

export function pluginSourceWebUrl(
  item: Pick<Installed, "repository" | "source">,
): string | undefined {
  if (item.repository) return item.repository;
  if (!item.source) return undefined;
  const parsed = URL.parse(item.source.trim());
  if (
    parsed &&
    parsed.protocol === "https:" &&
    parsed.hostname.toLowerCase() === "github.com" &&
    parsed.pathname.split("/").filter(Boolean).length >= 2
  )
    return parsed.href;
  return undefined;
}

export function formatSourceUrlLabel(url: string): string {
  const parsed = URL.parse(url);
  if (!parsed) return "Source repository";
  const segments = parsed.pathname.split("/").filter(Boolean);
  if (parsed.hostname.toLowerCase() === "github.com" && segments.length >= 2)
    return `${segments[0]}/${segments[1]}`;
  const path = parsed.pathname.replace(/\/$/, "");
  return path ? `${parsed.hostname}${path}` : parsed.hostname;
}

export function checkOrigins(origins: readonly string[]) {
  if (
    !Array.isArray(origins) ||
    origins.some((origin) => origin !== "https://api.github.com") ||
    origins.length > 1
  )
    throw Error("Unapproved HTML plugin connection origin");
}

export function parseCatalog(value: unknown): Catalog {
  if (
    !value ||
    typeof value !== "object" ||
    !("entries" in value) ||
    !Array.isArray(value.entries) ||
    !("installation" in value) ||
    typeof value.installation !== "string" ||
    !/^[a-f0-9]{32}$/.test(value.installation)
  )
    throw new Error("Invalid plugin registry. Run plugins refresh.");
  const ids = new Set<string>();
  for (const item of value.entries) {
    if (
      !item ||
      typeof item.id !== "string" ||
      !pluginIdPattern.test(item.id) ||
      ids.has(item.id) ||
      (item.version !== undefined && (typeof item.version !== "string" || !item.version.trim())) ||
      (item.title !== undefined && (typeof item.title !== "string" || !item.title.trim())) ||
      (item.author !== undefined && (typeof item.author !== "string" || !item.author.trim())) ||
      (item.license !== undefined && (typeof item.license !== "string" || !item.license.trim())) ||
      (item.description !== undefined &&
        (typeof item.description !== "string" || !item.description.trim())) ||
      typeof item.revision !== "string" ||
      !/^[a-f0-9]{64}$/.test(item.revision) ||
      "optional" in item ||
      (item.hostModules !== undefined && typeof item.hostModules !== "boolean") ||
      typeof item.minFrontendVersion !== "string" ||
      !versionPattern.test(item.minFrontendVersion) ||
      (item.source !== undefined && typeof item.source !== "string") ||
      !Array.isArray(item.files) ||
      (item.format === "html"
        ? item.hostModules !== undefined ||
          item.uses !== undefined ||
          typeof item.title !== "string" ||
          !item.title.trim() ||
          !Array.isArray(item.connect) ||
          item.files[0] !== "plugin.json" ||
          item.files[1] !== "page.txt" ||
          item.files
            .slice(2)
            .some(
              (path: string) => path !== "README.md" && !presentationImages(item).includes(path),
            )
        : item.format !== undefined || !item.files.includes(jsEntry)) ||
      item.files.some(
        (f: unknown) => typeof f !== "string" || !/^[\w-][\w.-]*(\/[\w-][\w.-]*)*$/.test(f),
      )
    )
      throw new Error("Invalid or duplicate plugin entry. Check the generated registry.");
    parseIcon(item.icon);
    parseUses(item.uses);
    parseRepositoryUrl(item.repository);
    if (item.screenshots !== undefined) parseScreenshots(item.screenshots);
    if (item.format === "html") checkOrigins(item.connect);
    ids.add(item.id);
  }
  return {
    root: "root" in value && typeof value.root === "string" ? value.root : "",
    installation: value.installation,
    entries: value.entries,
  };
}

// The website and frontend share this wording. Authors declare the IDs in plugin.json.
const useLabels = {
  "reads-chats": "Reads your conversations",
  "edits-files": "Changes files in connected environments",
  "changes-settings": "Changes T3 Code settings",
  "runs-commands": "Runs commands in connected environments",
  network: "Connects to outside services",
  "saves-on-device": "Saves data on this device, which stays after uninstalling",
};
export type PluginUse = keyof typeof useLabels;
const useIds = Object.keys(useLabels) as PluginUse[];

export function parseUses(value: unknown): PluginUse[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || new Set(value).size !== value.length)
    throw Error("Expected uses in plugin.json to be an array without duplicates.");
  const unknown = value.find((id) => !useIds.includes(id));
  if (unknown !== undefined)
    throw Error(
      `Unknown uses value ${JSON.stringify(unknown)} in plugin.json. Update the plugins frontend or choose from: ${useIds.join(", ")}.`,
    );
  return value;
}

type UsesSource = Pick<Installed, "format" | "connect" | "uses">;

// The HTML sandbox already limits access, so its API origins are the only source.
export function listUses({ format, connect, uses }: UsesSource): PluginUse[] | undefined {
  if (format === "html") return connect?.length ? ["network"] : [];
  return uses;
}

export function describeUses(item: UsesSource) {
  const uses = listUses(item);
  const rows = useIds
    .filter((id) => uses?.includes(id))
    .map((id) => ({ id, label: useLabels[id] }));
  const note =
    item.format === "html"
      ? rows.length
        ? "Limited to the listed API origins. The sandbox blocks access to chats, files, settings and device storage."
        : "The sandbox blocks access to chats, files, settings and device storage."
      : !uses
        ? "The author hasn’t listed what this plugin uses."
        : (rows.length
            ? ""
            : "The author lists no use of chats, files, settings, commands, outside services or device storage. ") +
          "This list comes from the author. T3 Code doesn’t enforce it.";
  return { rows, note };
}

export function pluginDisplayName(row: Pick<Installed, "id" | "title">) {
  if (row.title) return row.title;
  return row.id
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function parseKeywords(value: unknown, source: string): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((term) => typeof term !== "string"))
    throw Error(`Invalid ${source} keywords. Expected an array of strings.`);
  return value;
}

export function catalogSearchText(
  id: string,
  label: string,
  description?: string,
  keywords?: readonly string[],
) {
  return [id, id.replaceAll("-", " "), label, description, ...(keywords ?? [])]
    .join(" ")
    .toLowerCase();
}

export interface PluginPack {
  id: string;
  title: string;
  description: string;
  plugins: string[];
}

export function parsePacks(value: unknown, names: ReadonlySet<string>): PluginPack[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw Error("Expected packs to be an array in marketplace.json.");
  const ids = new Set<string>();
  return value.map((pack, index) => {
    const id = pack?.id;
    if (typeof id !== "string" || !pluginIdPattern.test(id) || ids.has(id))
      throw Error(`Pack #${index + 1} needs a unique lowercase ID with hyphen-separated words.`);
    ids.add(id);
    const { title, description, plugins } = pack;
    if (
      typeof title !== "string" ||
      !title.trim() ||
      typeof description !== "string" ||
      !description.trim()
    )
      throw Error(`Pack "${id}" needs a title and description.`);
    if (!Array.isArray(plugins) || !plugins.length)
      throw Error(`Pack "${id}" needs at least one plugin.`);
    const seen = new Set<string>();
    for (const name of plugins) {
      if (typeof name !== "string" || !pluginIdPattern.test(name) || !names.has(name))
        throw Error(
          `Pack "${id}" must reference local plugin IDs. Unknown member: ${JSON.stringify(name)}.`,
        );
      if (seen.has(name)) throw Error(`Pack "${id}" repeats plugin "${name}".`);
      seen.add(name);
    }
    return { id, title: title.trim(), description: description.trim(), plugins };
  });
}
