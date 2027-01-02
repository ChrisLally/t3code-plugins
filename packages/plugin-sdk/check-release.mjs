import * as NodeAssert from "node:assert/strict";
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import * as NodeUtil from "node:util";

const sdk = NodeURL.fileURLToPath(new URL(".", import.meta.url));
const { values } = NodeUtil.parseArgs({
  options: { catalog: { type: "string" }, archive: { type: "string" } },
});
const catalog =
  values.catalog === undefined
    ? NodePath.resolve(sdk, "../../../chrislally-t3code-plugin-catalog")
    : NodePath.resolve(process.env.INIT_CWD ?? process.cwd(), values.catalog);
const starter = NodePath.join(catalog, "templates/react-surface");
NodeAssert.ok(
  NodeFS.existsSync(NodePath.join(starter, "package.json")),
  "Missing React starter at " + starter,
);
function run(cwd, bin, ...args) {
  try {
    return NodeChildProcess.execFileSync(bin, args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    }).trim();
  } catch (error) {
    if (error.stdout) process.stderr.write(error.stdout);
    throw error;
  }
}
for (const dir of [sdk, catalog]) console.log(dir, run(dir, "git", "rev-parse", "HEAD"));
const temp = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t3-sdk-"));
try {
  const app = NodePath.join(temp, "starter");
  const entry = "com.christopherlally.t3code-plugins/index.js";
  for (const file of run(starter, "git", "ls-files", "-z", ".").split("\0").filter(Boolean)) {
    if (file === entry) continue;
    NodeFS.mkdirSync(NodePath.dirname(NodePath.join(app, file)), { recursive: true });
    NodeFS.copyFileSync(NodePath.join(starter, file), NodePath.join(app, file));
  }
  const archive = "sdk.tgz";
  const source = values.archive
    ? NodePath.resolve(process.env.INIT_CWD ?? process.cwd(), values.archive)
    : NodePath.join(temp, run(sdk, "npm", "pack", "--silent", "--pack-destination", temp));
  NodeFS.copyFileSync(source, NodePath.join(temp, archive));
  const pkg = JSON.parse(NodeFS.readFileSync(NodePath.join(app, "package.json"), "utf8"));
  NodeAssert.ok(pkg.devDependencies["t3code-plugins-sdk"]);
  pkg.devDependencies["t3code-plugins-sdk"] = "file:../" + archive;
  NodeFS.writeFileSync(NodePath.join(app, "package.json"), JSON.stringify(pkg));
  console.log(run(app, "pnpm", "install", "--ignore-workspace", "--no-frozen-lockfile"));
  run(
    app,
    process.execPath,
    "--input-type=module",
    "-e",
    `
 import * as NodeAssert from "node:assert/strict";
 import {createServer} from "vite-plus";
 import.meta.resolve("react-dom/client");
 const server=await createServer({server:{host:"127.0.0.1",port:0,open:false}});
 try {
   await server.listen();
   const base=server.resolvedUrls.local[0];
   async function get(path) {
     const response=await fetch(new URL(path,base));
     const body=await response.text();
     NodeAssert.ok(response.ok,body.slice(0,500));
     return body;
   }
   NodeAssert.match(await get("/"),/__t3_surface.js/);
   NodeAssert.ok((await get("/__t3_surface.js")).includes("/src/entry.tsx"));
   NodeAssert.ok((await get("/src/entry.tsx")).includes("Surface"));
 } finally {await server.close()}
 `,
  );
  // Exercise the packed ambient modules in a plugin with no T3 checkout or private dependencies.
  NodeFS.writeFileSync(
    NodePath.join(app, "src/sdk-check.tsx"),
    `
import { Button, type ButtonProps } from "~/components/ui/button";
import { Table, TableCell } from "~/components/ui/table";
import { QRCodeSvg } from "~/components/ui/qr-code";
import { toastManager } from "~/components/ui/toast";
import type { PluginView } from "t3code-plugins-sdk/types";
const icon: PluginView["icon"] = "palette";
// @ts-expect-error misspelled Lucide names should fail this check
const typo: PluginView["icon"] = "pallete";
const props: ButtonProps = {variant:"outline",size:"sm"};
<Button {...props}>Save</Button>;
<Table><tbody><tr><TableCell colSpan={2}>OK</TableCell></tr></tbody></Table>;
<QRCodeSvg value="T3" level="M"/>;
toastManager.add({title:"OK"});
// @ts-expect-error a missing or widened button type should fail this check
<Button size="colossal"/>;
// @ts-expect-error table cell props inherit numeric colSpan
<TableCell colSpan="wrong"/>;
// @ts-expect-error invalid QR correction level
<QRCodeSvg value="T3" level="unknown"/>;
// @ts-expect-error thread IDs are branded
toastManager.add({data:{threadId:"unbranded"}});
`,
  );
  console.log(run(app, "pnpm", "run", "build"));
  const manifest = JSON.parse(NodeFS.readFileSync(NodePath.join(app, "plugin.json"), "utf8"));
  const header = NodeFS.readFileSync(NodePath.join(app, entry), "utf8").split("\n")[0];
  NodeAssert.ok(header.startsWith("// @t3-plugin-imports "));
  const imports = JSON.parse(header.slice("// @t3-plugin-imports ".length));
  NodeAssert.ok(imports.react.includes("useState"));
  NodeAssert.ok(imports["react/jsx-runtime"].includes("jsx"));
  const require = NodeModule.createRequire(NodePath.join(app, "package.json"));
  globalThis.__t3PluginHost = {
    react: require("react"),
    "react/jsx-runtime": require("react/jsx-runtime"),
  };
  const plugin = (await import(NodeURL.pathToFileURL(NodePath.join(app, entry)))).default();
  NodeAssert.equal(plugin.id, manifest.name);
  NodeAssert.equal(typeof plugin.contribute.views[0].Component, "function");
  console.log("Verified preview and production entry for " + plugin.id);
} finally {
  delete globalThis.__t3PluginHost;
  NodeFS.rmSync(temp, { recursive: true, force: true });
}
