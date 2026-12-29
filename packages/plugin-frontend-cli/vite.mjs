import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import themes from "./preview-themes.json" with { type: "json" };

const DEFAULT_OUT_FILE = "com.christopherlally.t3code-plugins/index.js";
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
const GLOBAL_NAME = "__t3PluginFactory";

const REACT_EXPORTS = [
  "Activity",
  "Children",
  "Component",
  "Fragment",
  "Profiler",
  "PureComponent",
  "StrictMode",
  "Suspense",
  "act",
  "cache",
  "cacheSignal",
  "captureOwnerStack",
  "cloneElement",
  "createContext",
  "createElement",
  "createRef",
  "forwardRef",
  "isValidElement",
  "lazy",
  "memo",
  "startTransition",
  "use",
  "useActionState",
  "useCallback",
  "useContext",
  "useDebugValue",
  "useDeferredValue",
  "useEffect",
  "useEffectEvent",
  "useId",
  "useImperativeHandle",
  "useInsertionEffect",
  "useLayoutEffect",
  "useMemo",
  "useOptimistic",
  "useReducer",
  "useRef",
  "useState",
  "useSyncExternalStore",
  "useTransition",
  "version",
];

const JSX_RUNTIME_EXPORTS = ["Fragment", "jsx", "jsxs"];

/** Supported host UI modules and their named exports from apps/web/vite/pluginRuntime.ts. */
export const supportedUiModules = Object.freeze({
  "~/components/ui/alert-dialog": [
    "AlertDialog",
    "AlertDialogClose",
    "AlertDialogDescription",
    "AlertDialogFooter",
    "AlertDialogHeader",
    "AlertDialogPopup",
    "AlertDialogTitle",
  ],
  "~/components/ui/badge": ["Badge"],
  "~/components/ui/button": ["Button", "InlineButton"],
  "~/components/ui/checkbox": ["Checkbox"],
  "~/components/ui/combobox": [
    "Combobox",
    "ComboboxEmpty",
    "ComboboxItem",
    "ComboboxList",
    "ComboboxPopup",
    "ComboboxSearchInput",
    "ComboboxTrigger",
  ],
  "~/components/ui/dialog": [
    "Dialog",
    "DialogClose",
    "DialogDescription",
    "DialogFooter",
    "DialogHeader",
    "DialogPanel",
    "DialogPopup",
    "DialogTitle",
  ],
  "~/components/ui/input": ["Input"],
  "~/components/ui/input-group": ["InputGroup", "InputGroupAddon", "InputGroupInput"],
  "~/components/ui/label": ["Label"],
  "~/components/ui/menu": [
    "Menu",
    "MenuGroup",
    "MenuGroupLabel",
    "MenuItem",
    "MenuPopup",
    "MenuSeparator",
    "MenuSub",
    "MenuSubPopup",
    "MenuTrigger",
  ],
  "~/components/ui/radio-group": ["RadioGroup"],
  "~/components/ui/refresh-icon": ["RefreshIcon"],
  "~/components/ui/select": [
    "Select",
    "SelectButton",
    "SelectContent",
    "SelectItem",
    "SelectPopup",
    "SelectTrigger",
    "SelectValue",
  ],
  "~/components/ui/shared-tooltip": ["SharedTooltipTrigger"],
  "~/components/ui/sidebar": ["SidebarMenu", "SidebarMenuButton", "SidebarMenuItem"],
  "~/components/ui/skeleton": ["Skeleton"],
  "~/components/ui/spinner": ["Spinner"],
  "~/components/ui/switch": ["Switch"],
  "~/components/ui/textarea": ["Textarea"],
  "~/components/ui/toast": ["stackedThreadToast", "toastManager"],
  "~/components/ui/toggle-group": ["Toggle", "ToggleGroup", "ToggleGroupItem"],
  "~/components/ui/tooltip": ["Tooltip", "TooltipPopup", "TooltipTrigger"],
});

const builtInModules = new Map([
  ["react", REACT_EXPORTS],
  ["react/jsx-runtime", JSX_RUNTIME_EXPORTS],
  ...Object.entries(supportedUiModules),
]);

function matchesExtra(id, extraHostModules) {
  if (!extraHostModules) return false;
  if (extraHostModules instanceof RegExp) return extraHostModules.test(id);
  if (Array.isArray(extraHostModules)) {
    return extraHostModules.some((item) => (item instanceof RegExp ? item.test(id) : item === id));
  }
  return Object.prototype.hasOwnProperty.call(extraHostModules, id);
}

function extraNamedExports(id, extraHostModules) {
  if (
    extraHostModules &&
    !(extraHostModules instanceof RegExp) &&
    !Array.isArray(extraHostModules) &&
    Object.prototype.hasOwnProperty.call(extraHostModules, id)
  ) {
    return extraHostModules[id];
  }
  return null;
}

function hostLookupExpression(key) {
  return `globalThis.__t3PluginHost[${JSON.stringify(key)}]`;
}

function renderHostModule(key, namedExports) {
  const lookup = hostLookupExpression(key);
  if (key.endsWith(".png")) {
    return `export default ${lookup}.default;\n`;
  }
  if (namedExports) {
    const lines = [`const __m = ${lookup};`, "export default __m;"];
    for (const name of namedExports) {
      if (name === "default") continue;
      lines.push(`export const ${name} = __m.${name};`);
    }
    return lines.join("\n") + "\n";
  }
  return `module.exports = ${lookup};\n`;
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
 * Rewrites `react`, `react/jsx-runtime` and supported `~/components/ui/*` imports to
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
          formats: ["iife"],
          name: GLOBAL_NAME,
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
      if (builtInModules.has(id) || matchesExtra(id, extraHostModules)) {
        return "\0host:" + id;
      }
    },
    load(id) {
      if (serving) {
        if (id === previewId) return previewModule(rootDir, entry, options.preview);
        return;
      }
      if (!id.startsWith("\0host:")) return;
      const key = id.slice(6);
      const named = builtInModules.get(key) ?? extraNamedExports(key, extraHostModules);
      return renderHostModule(key, named);
    },
    transform(code, id) {
      if (serving || !lazyHostImports) return;
      if (id.includes("/src/") && !id.includes("node_modules")) {
        const replaced = code.replace(
          /import\(["'](~\/[^"']+)["']\)/g,
          'globalThis.__t3PluginHost["$1"]()',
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

        let output = entryChunk.code;
        output += `\nexport default function activate(context) { const fn = typeof ${GLOBAL_NAME} === "function" ? ${GLOBAL_NAME} : ${GLOBAL_NAME}?.default; if (typeof fn !== "function") throw new Error("Plugin entry must export a default activate function"); return fn(context); }\n`;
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
