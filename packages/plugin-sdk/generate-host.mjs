import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { rollup } from "rollup";
import { dts } from "rollup-plugin-dts";
import ts from "typescript";
import { discoverUiModules, parseDocumentedUiTable } from "../../apps/web/vite/pluginRuntime.ts";

const sdk = import.meta.dirname;
const root = NodePath.resolve(sdk, "../..");
const web = NodePath.join(root, "apps/web");
const ui = NodePath.join(web, "src/components/ui");
const modules = discoverUiModules(NodeFS.readdirSync(ui));
const output = NodePath.join(sdk, "generated");
const primitives = NodePath.join(sdk, "host-primitives.d.ts");
const privateTypes = {
  "@t3tools/contracts/baseSchemas": "ThreadId",
  "@t3tools/contracts/environment": "ScopedThreadRef",
  "@t3tools/client-runtime/qr-code-path": "QrCodeLevel",
};

function check(errors) {
  if (errors.length)
    throw Error(
      ts.formatDiagnostics(errors, {
        getCurrentDirectory: () => sdk,
        getCanonicalFileName: (name) => name,
        getNewLine: () => "\n",
      }),
    );
}

// Only emit the UI entry points. Emitting the whole web app would pull in server state.
function emit(dir) {
  const config = ts.getParsedCommandLineOfConfigFile(
    NodePath.join(web, "tsconfig.json"),
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (error) => check([error]),
    },
  );
  check(config.errors);
  const files = config.fileNames.filter(
    (f) =>
      NodePath.dirname(f) === ui && modules.includes("~/components/ui/" + NodePath.parse(f).name),
  );
  if (files.length !== modules.length)
    throw Error("Web tsconfig must include every plugin UI module");
  const contract = NodePath.join(dir, "contract.ts");
  NodeFS.writeFileSync(
    contract,
    Object.entries(privateTypes)
      .map(
        ([id, name]) =>
          `type Actual${name} = import("${id}").${name};
     type Expected${name} = import("./host-primitives").${name};
     type Check${name} = Assert<[Actual${name}, Expected${name}] extends [Expected${name}, Actual${name}] ? true : false>;`,
      )
      .join("\n") + "\ntype Assert<T extends true> = T;\n",
  );
  NodeFS.copyFileSync(primitives, NodePath.join(dir, "host-primitives.d.ts"));
  const program = ts.createProgram([...files, contract], {
    ...config.options,
    noEmit: false,
    emitDeclarationOnly: true,
    declaration: true,
    rootDir: root,
    outDir: dir,
    noUnusedLocals: false,
  });
  check(program.getSemanticDiagnostics(program.getSourceFile(contract)));
  // Follow only local imports that survived declaration emit, such as color-picker's color types.
  const pending = new Set(files);
  for (const file of pending) {
    const source = program.getSourceFile(file);
    if (!source) throw Error("Missing UI dependency: " + file);
    check(
      program.emit(source, (out, text) => {
        ts.sys.writeFile(out, text);
        for (const { fileName: id } of ts.preProcessFile(text).importedFiles) {
          if (!id.startsWith(".") && !id.startsWith("~/")) continue;
          const resolved = ts.resolveModuleName(id, file, config.options, ts.sys).resolvedModule;
          if (!resolved) throw Error("Unresolved UI declaration import: " + id);
          pending.add(resolved.resolvedFileName);
        }
      }).diagnostics,
    );
  }
  const checker = program.getTypeChecker();
  return new Map(
    files.map((file) => {
      const id = "~/components/ui/" + NodePath.parse(file).name;
      const symbol = checker.getSymbolAtLocation(program.getSourceFile(file));
      return [id, checker.getExportsOfModule(symbol).map((e) => e.name)];
    }),
  );
}

// Preserve the SDK's convenience types, derived from the actual component signatures.
function aliases(name) {
  const props = (component) =>
    `import("react").ComponentProps<typeof import("#ui/${name}").${component}>`;
  const components = {
    "alert-dialog": ["AlertDialog"],
    badge: ["Badge"],
    button: ["Button", "InlineButton"],
    checkbox: ["Checkbox"],
    dialog: ["Dialog"],
    input: ["Input"],
    switch: ["Switch"],
    textarea: ["Textarea"],
  };
  const types = (components[name] ?? []).map((c) => `export type ${c}Props = ${props(c)};`);
  for (const key of ["size", "variant"]) {
    if (name === "badge" || name === "toggle-group") {
      const c = name === "badge" ? "Badge" : "Toggle";
      types.push(
        `export type ${c}${key === "size" ? "Size" : "Variant"} = NonNullable<${props(c)}["${key}"]>;`,
      );
    }
  }
  if (name === "toast")
    types.push(
      'export type ToastManager = typeof import("#ui/toast").toastManager;',
      'export type ToastOptions = Parameters<ToastManager["add"]>[0];',
      'export type ToastType = import("#ui/toast").StackedThreadToastOptions["type"];',
    );
  return types.join("\n  ");
}

function writeNotices(chunks) {
  const notices = new Map();
  for (const chunk of chunks) {
    for (const [file, info] of Object.entries(chunk.modules)) {
      if (!info.renderedLength || !file.includes("node_modules")) continue;
      const base = file.slice(0, file.lastIndexOf("node_modules/") + "node_modules/".length);
      const name = file.slice(base.length).match(/^(?:@[^/]+\/)?[^/]+/)[0];
      const directory = NodePath.join(base, name);
      if (notices.has(directory)) continue;
      const license = NodeFS.readdirSync(directory).find((f) =>
        /^licen[cs]e(?:\.(?:txt|md))?$/i.test(f),
      );
      if (!license) throw Error("Missing license for bundled declarations: " + name);
      notices.set(
        directory,
        name + "\n" + NodeFS.readFileSync(NodePath.join(directory, license), "utf8"),
      );
    }
  }
  NodeFS.writeFileSync(
    NodePath.join(output, "NOTICE.txt"),
    [
      NodeFS.readFileSync(NodePath.join(root, "LICENSE"), "utf8"),
      ...[...notices.values()].sort(),
    ].join("\n\n"),
  );
}

async function bundle(dir) {
  let privateChunks = 0;
  const source = NodePath.join(dir, "apps/web/src");
  const input = Object.fromEntries(
    modules.map((id) => [NodePath.basename(id), NodePath.join(source, id.slice(2) + ".d.ts")]),
  );
  const build = await rollup({
    input,
    external: (id) => /^react($|\/)/.test(id),
    plugins: [
      dts({
        respectExternal: true,
        compilerOptions: {
          moduleResolution: ts.ModuleResolutionKind.Bundler,
          module: ts.ModuleKind.Preserve,
          paths: {
            "~/*": [source + "/*"],
            ...Object.fromEntries(
              Object.keys(privateTypes).map((id) => [
                id,
                [NodePath.join(dir, "host-primitives.d.ts")],
              ]),
            ),
          },
        },
      }),
    ],
    onwarn(warning, warn) {
      if (warning.code === "UNRESOLVED_IMPORT") throw Error(warning.message);
      if (warning.plugin === "dts" && warning.message.includes("TS2742")) {
        privateChunks++;
        return;
      }
      if (warning.code !== "CIRCULAR_DEPENDENCY") warn(warning);
    },
  });
  try {
    NodeFS.rmSync(output, { force: true, recursive: true });
    const result = await build.write({
      dir: NodePath.join(output, "ui"),
      format: "es",
      entryFileNames: "[name].d.ts",
      chunkFileNames: "chunks/[name]-[hash].d.ts",
    });
    writeNotices(result.output);
    if (privateChunks)
      console.warn(
        `SDK: ${privateChunks} modules reference private type chunks. Plugins emitting declarations may need explicit export annotations (TS2742).`,
      );
  } finally {
    await build.close();
  }
  NodeFS.writeFileSync(
    NodePath.join(output, "host.d.ts"),
    modules
      .map((id) => {
        const name = NodePath.basename(id);
        return `declare module "${id}" {\n  export * from "#ui/${name}";\n  ${aliases(name)}\n}\n`;
      })
      .join("\n"),
  );
}

const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "sdk-ui-"));
try {
  NodeFS.symlinkSync(
    NodePath.join(web, "node_modules"),
    NodePath.join(dir, "node_modules"),
    "junction",
  );
  const expected = emit(dir);
  await bundle(dir);
  const consumer = ts.createProgram([NodePath.join(output, "host.d.ts")], {
    module: ts.ModuleKind.Preserve,
    target: ts.ScriptTarget.ES2023,
    strict: true,
    noEmit: true,
    types: ["react"],
  });
  check(ts.getPreEmitDiagnostics(consumer));
  const checker = consumer.getTypeChecker();
  const documented = parseDocumentedUiTable(
    NodeFS.readFileSync(NodePath.join(root, "docs/user/plugins-ui.md"), "utf8"),
  );
  const declared = new Map(
    checker
      .getAmbientModules()
      .map((m) => [JSON.parse(m.name), checker.getExportsOfModule(m).map((e) => e.name)]),
  );
  for (const [id, names] of [...expected, ...Object.entries(documented)]) {
    if (!declared.has(id)) throw Error("Missing SDK module: " + id);
    for (const name of names)
      if (!declared.get(id)?.includes(name))
        throw Error("Missing SDK type for " + id + ": " + name);
  }
  const count = [...expected.values()].reduce((sum, names) => sum + names.length, 0);
  console.error(`Verified ${count} exports across ${modules.length} UI modules`);
} finally {
  NodeFS.rmSync(dir, { recursive: true, force: true });
}
