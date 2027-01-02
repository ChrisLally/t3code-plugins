import * as React from "react";
import type { FrontendPlugin, PluginActivateContext } from "./types";
import { jsEntry, type Installed } from "./catalog";
import { packageRevision, pluginMetadata } from "./package";
import { checkImports, importsPrefix } from "./hostImports";

export async function read(path: string, signal?: AbortSignal) {
  const response = await fetch(path, { cache: "no-store", signal: signal ?? null });
  if (!response.ok)
    throw new Error(`Cannot read ${path} (${response.status}). Run plugins refresh.`);
  return response;
}
export async function load(item: Installed, signal?: AbortSignal) {
  const root = "/plugins/" + item.id + "/" + item.revision + "/";
  const pages = new Map<string, string>();
  const revision = await packageRevision(item.files, async (name) => {
    const bytes = await (await read(root + name, signal)).arrayBuffer();
    if (
      name === jsEntry ||
      (item.format === "html" && (name === "page.txt" || name === "plugin.json"))
    )
      pages.set(name, new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    return bytes;
  });
  if (revision !== item.revision)
    throw new Error("Files have changed. Refresh the registry and review the new build.");
  if (item.format === "html") {
    const meta = pluginMetadata(pages.get("plugin.json")!);
    const html = pages.get("page.txt");
    if (
      !("format" in meta) ||
      typeof html !== "string" ||
      typeof item.title !== "string" ||
      !item.connect ||
      meta.id !== item.id ||
      meta.title !== item.title ||
      meta.version !== item.version ||
      meta.description !== item.description ||
      meta.author !== item.author ||
      meta.license !== item.license ||
      meta.repository !== item.repository ||
      meta.minFrontendVersion !== item.minFrontendVersion ||
      JSON.stringify(meta.connect) !== JSON.stringify(item.connect)
    )
      throw Error("HTML metadata differs from the approved manifest. Refresh plugins.");
    return {
      id: item.id,
      htmlSurface: { title: item.title, html, connect: item.connect, revision: item.revision },
    };
  }
  const code = pages.get(jsEntry);
  // SDK bundles can run directly from the verified bytes. Older file plugins
  // may use relative imports and need their original module URL.
  if (code?.startsWith(importsPrefix))
    return activateSnapshot(item, code, signal ?? new AbortController().signal);
  if (item.hostModules) await exposeHostModules();
  signal?.throwIfAborted();
  const path = root + jsEntry;
  const { default: activate } = await import(/* @vite-ignore */ path);
  signal?.throwIfAborted();
  return activateFactory(activate, item);
}

async function exposeHostModules() {
  const { default: modules } = await import("virtual:plugin-host");
  Object.assign(globalThis, { __t3PluginHost: modules });
  return modules;
}

export async function activateSnapshot(
  item: Installed,
  code: string,
  signal: AbortSignal,
): Promise<FrontendPlugin> {
  if (item.format === "html" && item.title && item.connect)
    return {
      id: item.id,
      htmlSurface: {
        title: item.title,
        html: code,
        connect: item.connect,
        revision: item.revision,
      },
    };
  const modules = item.hostModules ? await exposeHostModules() : {};
  checkImports(item, code, modules);
  return activateFactory(await readFactory(code, signal), item);
}

export async function readFactory(code: string, signal: AbortSignal) {
  signal.throwIfAborted();
  // ~/lib/utils has a UUID helper, but importing it loads the whole composer into every registry test.
  const event = "plugin-" + crypto.getRandomValues(new Uint32Array(4)).join("-");
  const script = document.createElement("script");
  script.type = "module";
  // Desktop permits inline modules but blocks blob imports. Register the named factory
  // from the exact reviewed source without fetching it a second time.
  script.textContent =
    code + '\ndocument.dispatchEvent(new CustomEvent("' + event + '",{detail:activate}));';
  const controller = new AbortController();
  try {
    const factory = await new Promise<unknown>((resolve, reject) => {
      document.addEventListener(event, (e) => resolve((e as CustomEvent<unknown>).detail), {
        once: true,
        signal: controller.signal,
      });
      signal.addEventListener("abort", () => reject(signal.reason), { signal: controller.signal });
      script.onerror = () => reject(Error("Could not start the plugin module."));
      document.head.append(script);
    });
    signal.throwIfAborted();
    return factory;
  } finally {
    controller.abort();
    script.remove();
  }
}

function activateFactory(activate: unknown, item: Installed) {
  if (typeof activate !== "function") throw new Error("Missing default plugin factory.");
  const plugin: FrontendPlugin = activate({ React } satisfies PluginActivateContext);
  if (plugin?.id !== item.id) throw new Error("Plugin ID does not match its manifest.");
  return plugin;
}
