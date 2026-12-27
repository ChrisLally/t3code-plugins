// oxlint-disable effecttsgo/node-builtin-import -- Vite middleware runs in Node before the app starts.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import type { Plugin } from "vite-plus";
import { parseCatalog } from "../src/plugins/catalog.ts";

const types: Record<string, string> = {
  ".txt": "text/plain; charset=utf-8",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".json": "application/json",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
};

// Run after desktop signing and before Vite transforms. Published files must hash
// to the same bytes in both the live frontend and a selected build folder.
export function devPlugins(): Plugin {
  return {
    name: "frontend:dev-plugins",
    apply: "serve",
    config() {
      // Vite replaces its default deny list when adding an entry.
      return {
        server: {
          fs: {
            deny: [
              ".env",
              ".env.*",
              "*.{crt,pem,key,p12,pfx,cer,der}",
              ".npmrc",
              ".yarnrc.yml",
              "**/.git/**",
              "**/.plugins/**",
            ],
          },
          watch: { ignored: ["**/.plugins/**"] },
        },
      };
    },
    configureServer(server) {
      const web = server.config.root;
      const root = NodePath.join(web, "dist/plugins");
      const registry = NodePath.join(root, "registry.json");
      if (!NodeFS.existsSync(registry)) {
        NodeChildProcess.execFileSync(process.execPath, ["scripts/plugins.mjs", "refresh"], {
          cwd: web,
        });
      }
      server.middlewares.use("/plugins", (req, res) => {
        const path = req.url?.split("?")[0]?.slice(1) ?? "";
        const missing = () => {
          res.statusCode = 404;
          res.end();
        };
        if (req.method !== "GET" && req.method !== "HEAD") return missing();
        try {
          if (path !== "registry.json" && path !== "proof.json") {
            const catalog = parseCatalog(JSON.parse(NodeFS.readFileSync(registry, "utf8")));
            const [id, revision, ...parts] = path.split("/");
            if (
              !catalog.entries.some(
                (entry) =>
                  entry.id === id &&
                  entry.revision === revision &&
                  entry.files.includes(parts.join("/")),
              )
            )
              return missing();
          }
          const file = NodePath.join(root, path);
          if (NodeFS.realpathSync(file) !== file) return missing();
          const bytes = NodeFS.readFileSync(file);
          res.setHeader("X-Content-Type-Options", "nosniff");
          res.setHeader("Cache-Control", "no-store");
          res.setHeader(
            "Content-Type",
            types[NodePath.extname(file)] ?? "application/octet-stream",
          );
          // A checkout may have moved since the registry was generated.
          if (path === "registry.json") {
            const catalog = JSON.parse(bytes.toString("utf8"));
            res.end(JSON.stringify({ ...catalog, root: NodePath.resolve(web, "../..") }));
          } else res.end(bytes);
        } catch (error) {
          if (error instanceof Error && "code" in error && error.code === "ENOENT")
            return missing();
          server.config.logger.error(String(error));
          res.statusCode = 500;
          res.end();
        }
      });
    },
  };
}
