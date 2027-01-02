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
    *, *::before, *::after { box-sizing: border-box; }
    :root {
      --sidebar: var(--muted);
      --sidebar-row-active: var(--accent-surface);
      --toolbar-background: var(--card);
      background: var(--background);
      color: var(--foreground);
      font: 14px var(--font-sans);
    }
    body { margin: 0; height: 100dvh; overflow: hidden; }
    button { font: inherit; color: inherit; background: transparent; }
    #__t3_shell { height: 100dvh; display: flex; }
    #__t3_thread { display: none; }
    #__t3_panel { flex: 1; min-width: 0; height: 100%; display: flex; flex-direction: column; }
    #__t3_tabs { display: none; }
    .__t3_details {
      box-sizing: border-box; width: min(100%, 20rem); margin: 12px auto;
      padding: 10px 18px; font-size: 12px; overflow-wrap: anywhere;
      background: var(--card); border: 1px solid var(--border); border-radius: 12px;
    }
    .__t3_details h3 { margin: 0 0 8px; font-size: 11px; font-weight: 500; color: var(--muted-foreground); }
    #root { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: auto; }
    :root[data-frame="panel"] #__t3_tabs,
    :root[data-frame="sidebar"] #__t3_tabs {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      height: 40px;
      flex-shrink: 0;
      padding: 0 10px;
      background: var(--toolbar-background);
      border-bottom: 1px solid var(--border);
      font-size: 12.5px;
      user-select: none;
    }
    .__t3_tabs_left,
    .__t3_tabs_right {
      display: flex;
      align-items: center;
      gap: 4px;
      min-width: 0;
    }
    .__t3_tab {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 26px;
      padding: 0 9px;
      border-radius: 7px;
      color: var(--muted-foreground);
      font-weight: 500;
    }
    .__t3_tab[data-active] {
      background: var(--accent-surface);
      color: var(--foreground);
      font-weight: 550;
      box-shadow: inset 0 0 0 1px var(--border);
    }
    .__t3_icon_btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      border-radius: 6px;
      color: var(--muted-foreground);
    }
    .__t3_icon_btn[data-active] {
      background: var(--accent-surface);
      color: var(--foreground);
    }
    :root[data-frame="sidebar"] #__t3_thread {
      display: flex;
      flex-direction: column;
      flex: 1 1 0;
      min-width: 220px;
      border-right: 1px solid var(--border);
      background: var(--background);
    }
    :root[data-frame="sidebar"] #__t3_panel {
      flex: 0 0 var(--t3-panel-width, min(740px, 64vw));
      max-width: 100%;
    }
    .__t3_thread_bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      height: 40px;
      flex-shrink: 0;
      padding: 0 12px 0 14px;
      border-bottom: 1px solid var(--border);
      background: var(--toolbar-background);
      font-size: 12.5px;
      color: var(--muted-foreground);
      user-select: none;
    }
    .__t3_crumbs {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
      overflow: hidden;
      white-space: nowrap;
    }
    .__t3_crumb_sep { opacity: 0.45; }
    .__t3_crumb_current {
      color: var(--foreground);
      font-weight: 550;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .__t3_thread_body {
      flex: 1;
      padding: 20px 18px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      overflow: hidden;
    }
    .__t3_msg_user {
      align-self: flex-end;
      width: 68%;
      padding: 10px 12px;
      border-radius: 12px;
      background: var(--accent-surface);
      border: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .__t3_msg_agent {
      display: flex;
      flex-direction: column;
      gap: 8px;
      width: 84%;
    }
    .__t3_line {
      height: 8px;
      border-radius: 999px;
      background: var(--border);
    }
    .__t3_composer_wrap {
      padding: 0 16px 12px;
      display: flex;
      flex-direction: column;
      gap: 7px;
      flex-shrink: 0;
    }
    .__t3_composer {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 12px 12px 10px 14px;
      border-radius: 16px;
      border: 1px solid var(--border);
      background: var(--card);
      box-shadow: 0 1px 3px rgb(0 0 0 / 6%);
    }
    :root.dark .__t3_composer { box-shadow: none; }
    .__t3_draft { width: min(100%, 48rem); margin: auto; padding: 16px; }
    .__t3_notice:not(:empty) {
      margin: 0 16px; padding: 9px 12px; overflow-wrap: anywhere;
      background: var(--card); border: 1px solid var(--border); border-bottom: 0;
      border-radius: 12px 12px 0 0; font-size: 12px;
    }
    .__t3_draft textarea {
      resize: vertical; background: transparent; color: inherit; border: 0;
      min-height: 4rem; font: inherit; line-height: 1.5;
    }
    .__t3_draft .__t3_composer_left { overflow-x: auto; }
    .__t3_draft .__t3_composer_left > * { flex-shrink: 0; }
    .__t3_draft .__t3_composer_chip { max-width: 100%; cursor: pointer; border: none; }
    .__t3_files { display: flex; flex-wrap: wrap; gap: 4px; }
    .__t3_files:empty { display: none; }
    .__t3_file_name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .__t3_composer_input {
      font-size: 13px;
      color: var(--muted-foreground);
      line-height: 1.4;
      min-height: 22px;
    }
    .__t3_composer_bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .__t3_composer_left {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--muted-foreground);
      font-size: 12px;
    }
    .__t3_composer_chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      height: 24px;
      padding: 0 8px;
      border-radius: 999px;
      background: var(--accent-surface);
      color: var(--muted-foreground);
      font-size: 11.5px;
    }
    .__t3_composer_send {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: 999px;
      background: var(--foreground);
      color: var(--background);
      opacity: 0.22;
    }
    .__t3_composer_foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 4px;
      font-size: 11.5px;
      color: var(--muted-foreground);
      opacity: 0.78;
    }
  </style>
  <script>
    (() => {
      const params = new URLSearchParams(location.search);
      const mode = params.get("theme");
      const frame = params.get("frame");
      const width = Number(params.get("width"));
      const root = document.documentElement;
      if (frame === "panel" || frame === "sidebar") root.dataset.frame = frame;
      if (Number.isFinite(width) && width >= 280 && width <= 1200) {
        root.style.setProperty("--t3-panel-width", Math.round(width) + "px");
      }
      const system = matchMedia("(prefers-color-scheme: dark)");
      function applyTheme() {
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
<body>
  <div id="__t3_shell">
    <aside id="__t3_thread" aria-hidden="true">
      <div class="__t3_thread_bar">
        <div class="__t3_crumbs">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;color:var(--foreground);opacity:0.85">
            <rect x="3" y="3" width="18" height="18" rx="4"/>
            <path d="M8 9h8M8 15h5"/>
          </svg>
          <span id="__t3_project_title">atlas</span>
          <span class="__t3_crumb_sep">/</span>
          <span>Workspace</span>
          <span class="__t3_crumb_sep">/</span>
          <span class="__t3_crumb_current">Review project setup</span>
        </div>
        <span class="__t3_icon_btn">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <rect x="4" y="4" width="16" height="16" rx="2.5"/>
            <path d="M8 9h8M8 12h8M8 15h5"/>
          </svg>
        </span>
      </div>
      <div class="__t3_thread_body">
        <div class="__t3_msg_user">
          <span class="__t3_line" style="width: 90%"></span>
          <span class="__t3_line" style="width: 58%"></span>
        </div>
        <div class="__t3_msg_agent">
          <span class="__t3_line" style="width: 96%"></span>
          <span class="__t3_line" style="width: 88%"></span>
          <span class="__t3_line" style="width: 64%"></span>
        </div>
        <div class="__t3_msg_user" style="width: 52%">
          <span class="__t3_line" style="width: 82%"></span>
        </div>
        <div class="__t3_msg_agent">
          <span class="__t3_line" style="width: 92%"></span>
          <span class="__t3_line" style="width: 74%"></span>
        </div>
      </div>
      <div class="__t3_composer_wrap">
        <div class="__t3_composer">
          <div class="__t3_composer_input">Ask anything…</div>
          <div class="__t3_composer_bar">
            <div class="__t3_composer_left">
              <span class="__t3_composer_chip">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
              </span>
              <span class="__t3_composer_chip">
                <span class="__t3_line" style="width: 44px; height: 6px; background: currentColor; opacity: 0.45"></span>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
              </span>
            </div>
            <span class="__t3_composer_send">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
            </span>
          </div>
        </div>
        <div class="__t3_composer_foot">
          <span>Local</span>
          <span>main</span>
        </div>
      </div>
    </aside>
    <div id="__t3_panel">
      <div id="__t3_tabs" aria-hidden="true">
        <div class="__t3_tabs_left">
          <span class="__t3_tab" data-active>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.75">
              <rect x="14" y="3" width="7" height="7" rx="1"/>
              <path d="M10 21V8a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1H3"/>
            </svg>
            <span id="__t3_tab_title">Plugin</span>
          </span>
          <span class="__t3_icon_btn">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
          </span>
        </div>
        <div class="__t3_tabs_right">
          <span class="__t3_icon_btn">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>
          </span>
          <span class="__t3_icon_btn">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 15h18"/></svg>
          </span>
          <span class="__t3_icon_btn" data-active>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M15 3v18"/></svg>
          </span>
        </div>
      </div>
      <div id="root"></div>
    </div>
  </div>
  <script type="module" src="/__t3_surface.js"></script>
</body>
</html>`;

function previewModule(root, entry, preview) {
  const relative = NodePath.relative(root, NodePath.resolve(root, preview?.entry ?? entry));
  if (relative.startsWith(".." + NodePath.sep) || NodePath.isAbsolute(relative)) {
    throw new Error("The preview entry must be inside the Vite project root.");
  }
  const context =
    preview?.context === null
      ? null
      : {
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
const views = plugin?.contribute?.views ?? [];
const actions = plugin?.contribute?.composerActions ?? [];
const banners = plugin?.contribute?.composerBanners ?? [];
const tab = document.getElementById("__t3_tab_title");
const project = document.getElementById("__t3_project_title");
const chat = ${JSON.stringify(context)};
if (chat?.projectName) project.textContent = chat.projectName;
const container = document.getElementById("root");
const root = createRoot(container);
const picker = document.createElement("select");
picker.setAttribute("aria-label","Preview view and container");
const options = views.flatMap(view => {
 const places = ["panel","dialog"].filter(place=>view.places===undefined || view.places.includes(place));
 if(view.ThreadDetails) places.push("Thread details");
 return places.map(place=>({view,place}));
});
if(actions.length || banners.length){
 if(chat) options.push({place:"Chat"});
 options.push({place:"Draft"});
}
if(!options.length) throw Error("Preview requires a React view, composer action or composer banner.");
for(const {view,place} of options) picker.add(new Option((view?.title ?? "Composer")+" · "+place));
if(options.length>1){
 container.before(picker);
 picker.style.cssText="align-self:flex-start;color:inherit;background:var(--background);padding:4px";
}
function ComposerPreview({draft}){
 const h=React.createElement;
 const editor=React.useRef(null);
 const [files,setFiles]=React.useState([]);
 const props={
   environmentId:chat?.environmentId ?? "preview",
   threadId:draft ? null : chat.threadId,
   draftId:draft ? "preview-draft" : null,
   readSelectedText(){
     const input=editor.current;
     return input ? input.value.slice(input.selectionStart,input.selectionEnd) : null;
   },
   insertTextAtEnd(text){
     const input=editor.current;
     if(!input || !text) return false;
     input.setRangeText(text,input.value.length,input.value.length,"end");
     input.focus();
     input.scrollTop=input.scrollHeight;
     return true;
   },
   focus(){ editor.current?.focus(); },
   async attachFiles(added){
     if(!editor.current || !added.length) return false;
     const names=added.map(file=>file.name);
     setFiles(previous=>previous.concat(names));
     return true;
   }
 };
 return h("section",{className:"__t3_draft","aria-label":"Composer preview"},
   banners.map(({id,value})=>h("div",{key:id,className:"__t3_notice"},h(value,props))),
   h("div",{className:"__t3_composer"},
     h("div",{className:"__t3_files"},files.map((name,index)=>
       h("button",{type:"button",className:"__t3_composer_chip",key:index,"aria-label":"Remove "+name,
         onClick:()=>setFiles(current=>current.filter((_,i)=>i!==index))},
         h("span",{className:"__t3_file_name"},name),"×"))),
     h("textarea",{ref:editor,"aria-label":"Message",placeholder:"Type or select text to try your plugin…"}),
     h("div",{className:"__t3_composer_left"},actions.map(({id,value})=>h(value,{...props,key:id})))),
   h("p",{className:"__t3_composer_foot"},"Preview only · Messages stay here and files are listed by name."));
}
function render(){
 const {view,place}=options[picker.selectedIndex];
 tab.textContent=view?.title ?? "Composer";
 document.title=tab.textContent+" · Plugin preview";
 if(!view) return root.render(React.createElement(ComposerPreview,{draft:place==="Draft",key:place}));
 const props={chat,place,active:true,key:view.id+place};
 if((view.needsChat || place!=="dialog") && !chat) return root.render("This view requires a preview chat.");
 if(place==="Thread details"){
   const {environmentId,threadId,workspaceRoot}=chat;
   return root.render(React.createElement("section",{className:"__t3_details",key:view.id},
     React.createElement("h3",null,view.title),
     React.createElement(view.ThreadDetails,{environmentId,threadId,workspaceRoot})));
 }
 if(place==="panel") return root.render(React.createElement(view.Component,props));
 const close=()=>root.render(React.createElement("button",{onClick:render},"Reopen dialog"));
 root.render(React.createElement("dialog",{open:true,style:{position:"fixed",inset:0,margin:"auto",width:view.dialogSize==="wide"?"min(90vw, 56rem)":"min(90vw, 40rem)",maxHeight:"80vh",overflow:"auto",background:"var(--background)",color:"inherit",border:"1px solid var(--border)"}},
 React.createElement("button",{onClick:close},"Close"),React.createElement(view.Component,{...props,close})));
}
picker.onchange=render;
render();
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
