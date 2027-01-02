// oxlint-disable effecttsgo/global-fetch -- The standalone site uses native web APIs without an Effect runtime.
import { micromark } from "micromark";
import { pluginDisplayName, parsePacks, presentationImages } from "../web/src/plugins/catalog.ts";
import { commitPattern } from "../web/src/plugins/marketplaceSource.ts";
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
  if (!response.ok) {
    const reason = (await response.text()).slice(0, 300);
    throw Error(`Catalog request failed (${response.status}): ${url} ${reason}`);
  }
  return response;
}

type Entry = { source: string; sha?: string; manifest: { name: string } };

// Ask the Git endpoint because api.github.com limits anonymous requests by IP address,
// and Workers share theirs. Each line has a four-digit length before the commit.
async function latestCommit() {
  const refs = await read(`https://github.com/${repo}/info/refs?service=git-upload-pack`);
  const match = /^[a-f0-9]{4}([a-f0-9]{40}(?:[a-f0-9]{24})?) refs\/heads\/main$/m.exec(
    await refs.text(),
  );
  if (!match) throw Error("GitHub did not list the catalog’s main branch.");
  return match[1];
}

export async function loadCatalog() {
  const latest = await latestCommit();
  const raw = `https://raw.githubusercontent.com/${repo}`;
  // One generated file holds every manifest, so a refresh costs two requests at any catalog size.
  const { plugins, packs } = (await (await read(`${raw}/${latest}/index.json`)).json()) as {
    plugins: Entry[];
    packs?: unknown;
  };
  const names = new Set(plugins.map(({ manifest }) => manifest.name));
  if (!plugins.length || names.size !== plugins.length)
    throw Error("Empty catalog or duplicate plugin names");

  const groups = parsePacks(packs, names);
  const listing = plugins.map(({ source, sha = latest, manifest }) => {
    if (!/^\.\/[\w-]+(\/[\w-]+)*$/.test(source)) throw Error(`Invalid catalog source: ${source}`);
    if (!commitPattern.test(sha)) throw Error(`Invalid release: ${source}`);
    const meta = pluginMetadata(JSON.stringify(manifest));
    const path = source.slice(2);
    const base = `https://github.com/${repo}/tree`;
    return {
      ...meta,
      folder: `${raw}/${sha}/${path}`,
      sha,
      title: pluginDisplayName(meta),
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
  });
  return { plugins: listing, packs: groups };
}

export type Listing = Awaited<ReturnType<typeof loadCatalog>>;
export type Plugin = Listing["plugins"][number];

export async function loadDetail(plugin: Plugin) {
  const response = await read(plugin.folder + "/README.md", true);
  const readme = response.ok
    ? micromark(checked(await response.text()).replace(/^# .+\r?\n/, ""))
    : undefined;
  return { ...plugin, readme };
}

// Serve only artwork that the current manifest declares.
export async function loadImage({ plugins }: Listing, id: string, file: string) {
  const plugin = plugins.find((item) => item.id === id);
  if (!plugin || !presentationImages(plugin).includes(file)) return undefined;
  const bytes = new Uint8Array(await (await read(plugin.folder + "/" + file)).arrayBuffer());
  return { bytes, type: verifyImage(file, bytes), sha: plugin.sha };
}
