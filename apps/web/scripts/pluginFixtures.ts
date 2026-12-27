// oxlint-disable effecttsgo/node-builtin-import -- Node's test runner and Vitest exercise the same on-disk CLI packages.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeOS from "node:os";

// Synthetic packages keep installer tests independent of any published catalog.
export function writePluginFixture(dir: string, id = "project-notes", html = false) {
  NodeFS.mkdirSync(dir, { recursive: true });
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const light = "screenshots/counter-light.png";
  const dark = "screenshots/counter-dark.png";
  const manifest = {
    id,
    apiVersion: 1,
    icon: { mask: "mark.png" },
    ...(html ? { format: "html", title: "Counter", screenshots: [{ light, dark }] } : {}),
  };
  NodeFS.writeFileSync(NodePath.join(dir, "plugin.json"), JSON.stringify(manifest));
  NodeFS.writeFileSync(NodePath.join(dir, "mark.png"), png);
  NodeFS.writeFileSync(NodePath.join(dir, "README.md"), "# Counter");
  if (html) {
    NodeFS.mkdirSync(NodePath.join(dir, "screenshots"));
    for (const path of [light, dark]) NodeFS.writeFileSync(NodePath.join(dir, path), png);
    NodeFS.writeFileSync(NodePath.join(dir, "index.html"), "<p>Test</p>");
  } else {
    NodeFS.writeFileSync(
      NodePath.join(dir, "index.js"),
      `export default function activate({ React }) {
      return { id: ${JSON.stringify(id)}, contribute: { toolsTabs: [
        { id: "notes", label: "Notes", hashSegment: "notes", Component: () => React.createElement("p", null, "Temporary notes") }
      ] } };
    }`,
    );
  }
}

export function writeCatalogFixture(root: string) {
  const plugins = ["counter", "github-dashboard", "project-notes"].map((name) => {
    writePluginFixture(NodePath.join(root, "plugins", name), name, name !== "project-notes");
    return { name, source: "./plugins/" + name };
  });
  NodeFS.writeFileSync(NodePath.join(root, "marketplace.json"), JSON.stringify({ plugins }));
}

export function temporaryCatalog() {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "plugin-catalog-"));
  writeCatalogFixture(root);
  return {
    remove: () => NodeFS.rmSync(root, { recursive: true, force: true }),
    pluginDir: (name: string) => NodePath.join(root, "plugins", name),
    read: (path: string) => {
      const file = NodePath.join(root, path);
      return NodeFS.existsSync(file) ? new Uint8Array(NodeFS.readFileSync(file)) : undefined;
    },
  };
}
