import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import themes from "./preview-themes.json" with { type: "json" };

const DEFAULT_OUT_FILE = "com.christopherlally.t3code-plugins/index.js";
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
const uiModule = /^~\/components\/ui\/[^/]+$/;

function matchesExtra(id, extra) {
  if (!extra) return false;
  if (extra instanceof RegExp) {
    extra.lastIndex = 0;
    return extra.test(id);
  }
  if (Array.isArray(extra))
    return extra.some((item) => (item instanceof RegExp ? matchesExtra(id, item) : item === id));
  return Object.hasOwn(extra, id);
}

// Read final ESM bindings after tree shaking, so aliases, re-exports and erased
// TypeScript imports require no source scanner or list of known UI exports.
function wrapEntry(code, body, isHostModule) {
  const required = new Map();
  const parameters = [];
  const args = [];
  let factory;
  let source = "";
  let cursor = 0;
  for (const node of body) {
    if (node.type === "ImportDeclaration") {
      const id = node.source.value;
      if (!isHostModule(id)) throw Error("Unexpected external plugin dependency: " + id);
      if (!required.has(id)) required.set(id, new Set());
      const names = required.get(id);
      const fields = [];
      for (const specifier of node.specifiers) {
        const local = specifier.local.name;
        if (
          specifier.type === "ImportNamespaceSpecifier" ||
          (specifier.type === "ImportDefaultSpecifier" && id === "react")
        ) {
          parameters.push(local);
          args.push(`__host(${JSON.stringify(id)})`);
        } else {
          const name = specifier.imported?.name ?? specifier.imported?.value ?? "default";
          names.add(name);
          fields.push(JSON.stringify(name) + ":" + local);
        }
      }
      if (fields.length || !node.specifiers.length) {
        parameters.push("{" + fields.join(",") + "}");
        args.push(`__host(${JSON.stringify(id)})`);
      }
    } else if (node.type === "ExportNamedDeclaration" && !node.source) {
      for (const specifier of node.specifiers) {
        if (specifier.exported.name === "default") factory = specifier.local.name;
      }
    } else {
      continue;
    }
    source += code.slice(cursor, node.start);
    cursor = node.end;
  }
  if (!factory) throw Error("Plugin entry must export a default activate function");
  const imports = Object.fromEntries(
    [...required.keys()].sort().map((id) => [id, [...required.get(id)].sort()]),
  );
  const header = required.size ? `// @t3-plugin-imports ${JSON.stringify(imports)}\n` : "";
  const lookup = required.size
    ? `function __host(id) {
  const mod = globalThis.__t3PluginHost?.[id];
  if (!mod || typeof mod !== "object") throw Error("Missing host module " + id + ". Check hostModules and update the frontend.");
  return mod;
}\n`
    : "";
  return `${header}${lookup}const __t3PluginFactory = ((${parameters.join(",")}) => {
${source}${code.slice(cursor)}
return ${factory};
})(${args.join(",")});
export default function activate(context) { return __t3PluginFactory(context); }
`;
}

function formatLicenseBanner(licenseText, noticesText) {
  const parts = [licenseText, noticesText].filter(
    (part) => typeof part === "string" && part.length > 0,
  );
  if (parts.length === 0) return "";
  const body = parts
    .join("\n")
    .replaceAll("*/", "* /")
    .replace(/[ \t]+$/gm, "");
  return `/*!\n${body}\n*/\n`;
}

function themeCss(mode) {
  const variables = Object.entries(themes[mode])
    .map(([key, value]) => key + ":" + value)
    .join(";");
  return ":root." + mode + "{color-scheme:" + mode + ";" + variables + "}";
}

const previewPage = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Plugin preview</title>
  <style>
    ${themeCss("light")}
    ${themeCss("dark")}
    :root { background: var(--background); color: var(--foreground); font: 14px var(--font-sans); }
    body { margin: 0; }
    #root { height: 100dvh; display: flex; flex-direction: column; overflow: auto; }
  </style>
  <script>
    (() => {
      const mode = new URLSearchParams(location.search).get("theme");
      const system = matchMedia("(prefers-color-scheme: dark)");
      function applyTheme() {
        const root = document.documentElement;
        const dark = mode === "dark" || (mode !== "light" && system.matches);
        root.classList.toggle("dark", dark);
        root.classList.toggle("light", !dark);
        root.dataset.theme = dark ? "dark" : "light";
      }
      applyTheme();
      if (mode !== "dark" && mode !== "light") system.addEventListener("change", applyTheme);
    })();
  </script>
</head>
<body><div id="root"></div><script type="module" src="/__t3_surface.js"></script></body>
</html>`;

function previewModule(root, entry, preview) {
  const relative = NodePath.relative(root, NodePath.resolve(root, preview?.entry ?? entry));
  if (relative.startsWith(".." + NodePath.sep) || NodePath.isAbsolute(relative)) {
    throw new Error("The preview entry must be inside the Vite project root.");
  }
  const context = {
    active: true,
    environmentId: "preview",
    threadId: "preview",
    projectId: "preview",
    projectName: "Preview",
    workspaceRoot: undefined,
    ...preview?.context,
  };
  return `
import * as React from "react";
import { createRoot } from "react-dom/client";
import activate from ${JSON.stringify("./" + relative.split(NodePath.sep).join("/"))};

const plugin = activate({React});
const surface = plugin?.contribute?.surface;
const container = document.getElementById("root");
if (!surface?.Component) {
  container.textContent = "This preview requires a React plugin with contribute.surface.Component.";
  throw new Error(container.textContent);
}
document.title = surface.title + " · Plugin preview";
const root = createRoot(container);
root.render(React.createElement(surface.Component, ${JSON.stringify(context)}));
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
`;
}

/**
 * Vite plugin for compiling a self-contained JavaScript plugin for T3 Code Desktop.
 *
 * Rewrites `react`, `react/jsx-runtime` and `~/components/ui/*` imports to
 * `globalThis.__t3PluginHost`, bundles into a single file with
 * `export default function activate(context)` and checks the 2 MiB install limit.
 */
export function t3Plugin(options = {}) {
  const {
    entry = "src/entry.ts",
    outFile = DEFAULT_OUT_FILE,
    maxBytes = DEFAULT_MAX_BYTES,
    extraHostModules,
    lazyHostImports = false,
    licenseFile,
    noticesFile = "licenses.md",
  } = options;

  function isHostModule(id) {
    return (
      id === "react" ||
      id === "react/jsx-runtime" ||
      uiModule.test(id) ||
      matchesExtra(id, extraHostModules)
    );
  }

  let rootDir = process.cwd();
  let serving = false;
  let previewId;

  return {
    name: "t3code-plugin",
    enforce: "pre",
    config(userConfig, env) {
      serving = env?.command === "serve";
      if (serving) return;
      const existingBuild = userConfig.build ?? {};
      const nextBuild = {
        write: false,
        lib: {
          entry,
          formats: ["es"],
          fileName: () => "index.js",
        },
      };
      if (licenseFile && !existingBuild.license) {
        nextBuild.license = { fileName: noticesFile };
      }
      return {
        publicDir: false,
        define: {
          "process.env.NODE_ENV": '"production"',
        },
        build: nextBuild,
      };
    },
    configResolved(config) {
      rootDir = config.root;
    },
    configureServer(server) {
      // Leave the author's own playground alone. Never write generated files to the project.
      if (options.preview === false || NodeFS.existsSync(NodePath.join(rootDir, "index.html")))
        return;
      previewId = NodePath.resolve(rootDir, "__t3_surface.js").split(NodePath.sep).join("/");
      return () =>
        server.middlewares.use((req, res, next) => {
          const path = req.url?.split("?")[0];
          if (req.method !== "GET" || (path !== "/" && path !== "/index.html")) return next();
          void server
            .transformIndexHtml("/index.html", previewPage)
            .then((html) => {
              res.setHeader("Content-Type", "text/html; charset=utf-8");
              res.setHeader("Cache-Control", "no-store");
              res.end(html);
            })
            .catch(next);
        });
    },
    resolveId(id) {
      if (serving) {
        if (previewId && (id === "/__t3_surface.js" || id === previewId)) return previewId;
        return;
      }
      if (isHostModule(id)) {
        return { id, external: true, moduleSideEffects: false };
      }
    },
    load(id) {
      if (serving && id === previewId) return previewModule(rootDir, entry, options.preview);
    },
    transform(code, id) {
      if (serving || !lazyHostImports) return;
      if (id.includes("/src/") && !id.includes("node_modules")) {
        const replaced = code.replace(
          /import\(["'](~\/[^"']+)["']\)/g,
          (_, path) => `(async () => {
            const load = globalThis.__t3PluginHost?.[${JSON.stringify(path)}];
            if (typeof load !== "function") throw Error(${JSON.stringify("Missing lazy host module " + path + ". Check hostModules and update the frontend.")});
            return load();
          })()`,
        );
        if (replaced !== code) return replaced;
      }
    },
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        if (serving) return;
        const entryChunk = bundle["index.js"];
        if (entryChunk?.type !== "chunk") {
          throw new Error("Expected a bundled index.js entry chunk");
        }
        const noticesAsset = licenseFile ? bundle[noticesFile] : undefined;
        if (licenseFile && noticesAsset?.type !== "asset") {
          throw new Error(`Expected dependency notices asset ${noticesFile} alongside index.js`);
        }
        const allowedKeys = new Set(["index.js", ...(noticesAsset ? [noticesFile] : [])]);
        const unexpected = Object.keys(bundle).filter((key) => !allowedKeys.has(key));
        if (unexpected.length > 0) {
          throw new Error(
            `Unexpected emitted bundle files (${unexpected.join(", ")}). Plugins must be self-contained in index.js; import CSS with ?inline.`,
          );
        }

        const licenseText = licenseFile
          ? NodeFS.readFileSync(NodePath.resolve(rootDir, licenseFile), "utf8")
          : "";
        const noticesText =
          noticesAsset && typeof noticesAsset.source === "string"
            ? noticesAsset.source
            : noticesAsset?.source
              ? Buffer.from(noticesAsset.source).toString("utf8")
              : "";

        let output = wrapEntry(entryChunk.code, this.parse(entryChunk.code).body, isHostModule);
        output += formatLicenseBanner(licenseText, noticesText);

        const size = Buffer.byteLength(output, "utf8");
        if (size > maxBytes) {
          throw new Error(
            `Plugin bundle is ${(size / (1024 * 1024)).toFixed(2)} MiB, exceeding the ${(maxBytes / (1024 * 1024)).toFixed(0)} MiB install limit`,
          );
        }

        const destination = NodePath.resolve(rootDir, outFile);
        NodeFS.mkdirSync(NodePath.dirname(destination), { recursive: true });
        NodeFS.writeFileSync(destination, output, "utf8");
      },
    },
  };
}
