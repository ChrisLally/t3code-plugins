import { afterEach, expect, it, vi } from "vite-plus/test";
import { jsEntry, type Installed } from "./catalog";
import { checkImports } from "./hostImports";
import { activateSnapshot, load } from "./loader";
import { packageRevision } from "./package";

const modules = {
  "~/ui": { Button: () => null },
  "~/picker": () => {
    throw Error("Unexpected lazy import");
  },
};

const item: Installed = {
  id: "outline",
  title: "Outline",
  minFrontendVersion: "0.0.0-20270101.25",
  revision: "",
  files: [jsEntry],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each([
  ['{"~/ui":["Missing"]}', "Outline needs Missing from ~/ui"],
  ['{"~/gone":[]}', "Outline needs ~/gone"],
  ['{"~/ui":["constructor"]}', "Outline needs constructor"],
  ['{"~/picker":["default"]}', "Outline needs default"],
  ['{"~/ui":true}', "invalid host import metadata"],
  ["{", "invalid host import metadata"],
])("reports incompatible static imports in %s", (metadata, reason) => {
  const code = "// @t3-plugin-imports " + metadata + "\n";
  expect(() => checkImports(item, code, modules)).toThrow(reason);
});

it("accepts older plugins and valid static imports without starting lazy modules", () => {
  checkImports(item, "export default function activate() {}", modules);
  checkImports(item, '// @t3-plugin-imports {"~/ui":["Button"]}\n', modules);
});

it("rejects unavailable imports before executing either plugin entry", async () => {
  const code = '// @t3-plugin-imports {"~/gone":[]}\nthrow Error("executed")';
  const reason = "Outline needs ~/gone";
  const revision = await packageRevision(item.files, async () => code);
  const fetch = vi.fn(async () => new Response(code));
  vi.stubGlobal("fetch", fetch);
  await expect(load({ ...item, revision })).rejects.toThrow(reason);
  expect(fetch).toHaveBeenCalledOnce();
  await expect(activateSnapshot(item, code, new AbortController().signal)).rejects.toThrow(reason);
});

it("executes verified SDK bytes once without fetching again", async () => {
  const code =
    '// @t3-plugin-imports {}\nexport default function activate() {return {id:"outline"}}';
  const revision = await packageRevision(item.files, async () => code);
  const fetch = vi.fn(async () => new Response(code));
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal(
    "document",
    Object.assign(new EventTarget(), {
      createElement: () => ({ remove: vi.fn() }),
      head: {
        append(script: { textContent: string; onerror: () => void }) {
          void import(
            /* @vite-ignore */ "data:text/javascript," + encodeURIComponent(script.textContent)
          ).catch(script.onerror);
        },
      },
    }),
  );
  await expect(load({ ...item, revision })).resolves.toEqual({ id: "outline" });
  expect(fetch).toHaveBeenCalledOnce();
});
