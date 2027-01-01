// oxlint-disable effecttsgo/global-fetch -- The standalone site uses native web APIs without an Effect runtime.
import { micromark } from "micromark";
import {
  iconPaths,
  pluginDisplayName,
  pluginIdPattern,
  parsePacks,
  presentationImages,
} from "../web/src/plugins/catalog.ts";
import { checked, pluginMetadata, verifyImage } from "../web/src/plugins/package.ts";

const repo = "ChrisLally/t3code-plugin-catalog";
export const ttl = 300;

async function read(url: string, optional = false) {
  const request = () =>
    fetch(url, {
      headers: { "User-Agent": "t3code-plugins-site" },
      signal: AbortSignal.timeout(15000),
      redirect: "error",
    });
  let response = await request();
  if (response.status >= 500) {
    await response.body?.cancel();
    response = await request();
  }
  if (optional && response.status === 404) return response;
  if (!response.ok) throw Error(`Catalog request failed (${response.status}): ${url}`);
  return response;
}

async function image(folder: string, file: string) {
  const bytes = new Uint8Array(await (await read(folder + "/" + file)).arrayBuffer());
  const mime = verifyImage(file, bytes);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `data:${mime};base64,${btoa(binary)}`;
}

type Entry = { name: string; description?: string; source: string };
export async function loadCatalog() {
  const commit = await read(`https://api.github.com/repos/${repo}/commits/main`);
  const { sha } = (await commit.json()) as { sha: string };
  if (!/^[a-f0-9]{40}([a-f0-9]{24})?$/.test(sha)) throw Error("Invalid catalog commit");
  const raw = `https://raw.githubusercontent.com/${repo}/${sha}`;
  const { plugins, packs } = (await (await read(`${raw}/marketplace.json`)).json()) as {
    plugins: Entry[];
    packs?: unknown;
  };
  if (!plugins.length || new Set(plugins.map((p) => p.name)).size !== plugins.length)
    throw Error("Empty catalog or duplicate plugin names");

  const groups = parsePacks(packs, new Set(plugins.map((p) => p.name)));
  const listing = await Promise.all(
    plugins.map(async ({ name, source, description }) => {
      if (!pluginIdPattern.test(name) || !/^\.\/[\w-]+(\/[\w-]+)*$/.test(source))
        throw Error(`Invalid catalog entry: ${name}`);
      const path = source.slice(2);
      const folder = `${raw}/${path}`;
      const meta = pluginMetadata(await (await read(`${folder}/plugin.json`)).text());
      if (meta.id !== name) throw Error(`Manifest name does not match ${name}`);
      const images: Record<string, string> = {};
      await Promise.all(
        iconPaths(meta.icon).map(async (file) => {
          images[file] = await image(folder, file);
        }),
      );
      const base = `https://github.com/${repo}/tree`;
      return {
        ...meta,
        images,
        folder,
        sha,
        title: pluginDisplayName(meta),
        description: description || meta.description,
        kind: "format" in meta ? "HTML" : "JavaScript",
        access:
          "format" in meta
            ? "Runs in a sandboxed HTML frame. " +
              (meta.connect.length
                ? "Allowed API origins: " + meta.connect.join(", ")
                : "No API origins requested.")
            : "Runs JavaScript in your client. It can read conversations, access connected environments and run commands.",
        installUrl: `${base}/main/${path}`,
        sourceUrl: `${base}/${sha}/${path}`,
      };
    }),
  );
  return { plugins: listing, packs: groups };
}

export type Listing = Awaited<ReturnType<typeof loadCatalog>>;
export type Plugin = Listing["plugins"][number];

export async function loadDetail(plugin: Plugin) {
  const images = { ...plugin.images };
  const response = await read(plugin.folder + "/README.md", true);
  const readme = response.ok
    ? micromark(checked(await response.text()).replace(/^# .+\r?\n/, ""))
    : undefined;
  await Promise.all(
    presentationImages(plugin)
      .filter((file) => !images[file])
      .map(async (file) => {
        images[file] = await image(plugin.folder, file);
      }),
  );
  return { ...plugin, images, readme };
}
