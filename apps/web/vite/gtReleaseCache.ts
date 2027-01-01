// oxlint-disable effecttsgo/node-builtin-import -- Vite's build hooks run in Node outside the app runtime.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";
import type { Plugin } from "vite-plus";

function digest(...parts: string[]) {
  const hash = NodeCrypto.createHash("sha256");
  for (const part of parts) hash.update(part).update("\0");
  return hash.digest("hex");
}

// GT checks the runtime resolved from the importing package before emitting
// precomputed messages. The web app reaches gt-i18n through gt-react.
function compilerInputs(web: string) {
  const fromWeb = NodeModule.createRequire(NodePath.join(web, "package.json"));
  const react = fromWeb.resolve("gt-react");
  const files = [
    NodePath.join(web, "../../pnpm-lock.yaml"),
    NodePath.join(web, "gt.config.json"),
    NodePath.join(web, "vite.config.ts"),
    NodePath.join(web, "vite/gtReleaseCache.ts"),
    fromWeb.resolve("@generaltranslation/compiler"),
    react,
    NodeModule.createRequire(react).resolve("gt-i18n/internal"),
    ...["shared", "client-runtime"].map((name) =>
      NodeModule.createRequire(NodePath.join(web, "../../packages", name, "package.json")).resolve(
        "gt-i18n/internal",
      ),
    ),
  ];
  return digest(
    process.version,
    ...files.flatMap((file) => [file, NodeFS.readFileSync(file, "utf8")]),
  );
}

export function cacheGtTransforms(
  plugin: Plugin,
  web: string,
  directory = NodePath.join(web, "node_modules/.cache/t3code-gt"),
): Plugin {
  const hook = plugin.transform;
  if (
    plugin.name !== "@generaltranslation/GT_PLUGIN" ||
    !hook ||
    typeof hook === "function" ||
    plugin.closeBundle
  ) {
    throw Error("GT compiler hooks changed. Review the release cache or set T3CODE_GT_CACHE=0.");
  }
  const inputs = compilerInputs(web);
  NodeFS.mkdirSync(directory, { recursive: true });
  const roots = ["src", "../../packages/shared/src", "../../packages/client-runtime/src"].map(
    (root) => NodePath.join(web, root, "/").replaceAll("\\", "/"),
  );
  let hits = 0;
  let writes = 0;
  return {
    ...plugin,
    transform: {
      ...hook,
      async handler(code, id, ...args) {
        if (!roots.some((root) => id.startsWith(root)) || !/\.[jt]sx?$/.test(id)) {
          return hook.handler.call(this, code, id, ...args);
        }
        // One slot per source path bounds growth across edits. Include the output
        // in the checksum so a truncated entry cannot become executable code.
        const file = NodePath.join(directory, digest(id));
        if (NodeFS.existsSync(file)) {
          const entry = NodeFS.readFileSync(file, "utf8");
          const output = entry.slice(64);
          if (entry.slice(0, 64) === digest(inputs, id, code, output)) {
            hits++;
            return { code: output, map: null };
          }
        }
        const result = await hook.handler.call(this, code, id, ...args);
        // Leave no-ops, diagnostics and source maps to the compiler.
        if (
          result &&
          typeof result === "object" &&
          typeof result.code === "string" &&
          Object.keys(result).every(
            (key) => key === "code" || (key === "map" && result.map === null),
          )
        ) {
          const temp = file + "." + NodeCrypto.randomUUID();
          NodeFS.writeFileSync(temp, digest(inputs, id, code, result.code) + result.code);
          NodeFS.renameSync(temp, file);
          writes++;
        }
        return result;
      },
    },
    closeBundle() {
      console.log(`GT release cache: ${hits} reused, ${writes} compiled and saved`);
    },
  };
}
