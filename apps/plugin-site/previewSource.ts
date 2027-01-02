// oxlint-disable effecttsgo/global-fetch -- The standalone site uses native web APIs without an Effect runtime.
import { pluginDisplayName, parsePacks } from "../web/src/plugins/catalog.ts";
import { managerId } from "../web/src/plugins/manager/managerIdentity.ts";
import { limit, pluginMetadata } from "../web/src/plugins/package.ts";
import { githubUrl } from "./githubUrl";

async function read(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
  });
  if (response.status === 404) return null;
  if (response.status === 403 || response.status === 429)
    throw Error("GitHub limited access. Try again later.");
  if (!response.ok || !response.body) throw Error(`GitHub request failed (${response.status}).`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw Error("GitHub response exceeds the 1 MiB preview limit.");
    }
    text += decoder.decode(value, { stream: true });
  }
}

export async function previewSource(input: string, signal: AbortSignal) {
  const { repo, ref, suffix, url } = githubUrl(input);
  const revision = await read(`https://api.github.com/repos/${repo}/commits/${ref}`, signal);
  if (!revision)
    throw Error("Check the repository and branch. Only public repositories are supported.");
  const { sha } = JSON.parse(revision);
  if (typeof sha !== "string" || !/^[a-f0-9]{40}([a-f0-9]{24})?$/.test(sha))
    throw Error("Invalid GitHub revision.");
  const raw = `https://raw.githubusercontent.com/${repo}/${sha}${suffix}`;
  const source = `https://github.com/${repo}/tree/${sha}${suffix}`;
  const text = await read(raw + "/plugin.json", signal);
  if (text === null) {
    const market = await read(raw + "/marketplace.json", signal);
    if (!market)
      throw Error("No plugin.json found. Enter the GitHub folder that contains the built plugin.");
    const { plugins, packs } = JSON.parse(market);
    if (!Array.isArray(plugins) || !plugins.length || plugins.length > 1000)
      throw Error("Invalid marketplace.json.");
    type Listed = { name: string; source: string | { path: string } };
    const choices = plugins.map((plugin: Listed) => {
      const { name } = plugin;
      const source = typeof plugin.source === "object" ? plugin.source?.path : plugin.source;
      if (
        typeof name !== "string" ||
        typeof source !== "string" ||
        !/^(\.\/)?[\w-][\w.-]*(\/[\w-][\w.-]*)*$/.test(source)
      )
        throw Error("Invalid plugin entry in marketplace.json.");
      return {
        name,
        url: `https://github.com/${repo}/tree/${ref}${suffix}/${source.replace(/^\.\//, "")}`,
      };
    });
    parsePacks(packs, new Set(choices.map((choice) => choice.name)));
    return { choices: choices.filter(({ name }) => name !== managerId), repo, source };
  }
  const meta = pluginMetadata(text);
  return { meta, title: pluginDisplayName(meta), repo, raw, source, url };
}
