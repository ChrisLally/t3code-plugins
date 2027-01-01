// oxlint-disable effecttsgo/node-builtin-import -- Node's test runner and Vitest exercise the same on-disk CLI packages.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeOS from "node:os";

import { pluginNamespace, jsEntry, htmlEntry } from "../src/plugins/catalog.ts";
import { manifestSchema } from "../src/plugins/package.ts";

export function fixtureManifest({ id, title, author, version, ...ui }: Record<string, unknown>) {
  return {
    $schema: manifestSchema,
    name: id,
    displayName: title,
    author: author ? { name: author } : undefined,
    version,
    extensions: { [pluginNamespace]: ui },
  };
}

// Synthetic packages keep installer tests independent of any published catalog.
export function writePluginFixture(dir: string, id = "project-notes", html = false) {
  NodeFS.mkdirSync(NodePath.join(dir, pluginNamespace), { recursive: true });
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const light = pluginNamespace + "/screenshots/counter-light.png";
  const dark = pluginNamespace + "/screenshots/counter-dark.png";
  const manifest = {
    id,
    minFrontendVersion: "0.0.0-20270101.25",
    icon: { mask: pluginNamespace + "/mark.png" },
    ...(html ? { format: "html", title: "Counter", screenshots: [{ light, dark }] } : {}),
  };
  NodeFS.writeFileSync(
    NodePath.join(dir, "plugin.json"),
    JSON.stringify(fixtureManifest(manifest)),
  );
  NodeFS.writeFileSync(NodePath.join(dir, pluginNamespace + "/mark.png"), png);
  NodeFS.writeFileSync(NodePath.join(dir, "README.md"), "# Counter");
  if (html) {
    NodeFS.mkdirSync(NodePath.join(dir, pluginNamespace + "/screenshots"));
    for (const path of [light, dark]) NodeFS.writeFileSync(NodePath.join(dir, path), png);
    NodeFS.writeFileSync(NodePath.join(dir, htmlEntry), "<p>Test</p>");
  } else {
    NodeFS.writeFileSync(
      NodePath.join(dir, jsEntry),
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
  const packs = [
    {
      id: "starter",
      title: "Starter",
      description: "Try individual HTML and JavaScript plugins.",
      plugins: ["project-notes", "counter"],
    },
  ];
  NodeFS.writeFileSync(NodePath.join(root, "marketplace.json"), JSON.stringify({ plugins, packs }));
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
