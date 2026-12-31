import type { Installed } from "./catalog.ts";

// The SDK prefixes bundled entries with a single line of JSON mapping static
// imports to their required names. An empty list requires only the namespace.
export const importsPrefix = "// @t3-plugin-imports ";

export function checkImports(
  item: Pick<Installed, "id" | "title">,
  code: string,
  modules: Record<string, unknown>,
) {
  if (!code.startsWith(importsPrefix)) return false;
  const invalid = () => Error(`${item.id} has invalid host import metadata. Rebuild the plugin.`);
  const end = code.indexOf("\n");
  if (end < 0) throw invalid();
  let imports: unknown;
  try {
    imports = JSON.parse(code.slice(importsPrefix.length, end));
  } catch {
    throw invalid();
  }
  if (!imports || typeof imports !== "object" || Array.isArray(imports)) throw invalid();
  for (const [path, names] of Object.entries(imports)) {
    if (
      !path ||
      !Array.isArray(names) ||
      !names.every((name) => typeof name === "string" && name.length > 0)
    )
      throw invalid();
    const namespace = Object.hasOwn(modules, path) ? modules[path] : undefined;
    const missing = names.find((name) => !namespace || !Object.hasOwn(namespace, name));
    if (!namespace || typeof namespace !== "object" || missing) {
      const request = missing ? `${missing} from ${path}` : path;
      throw Error(
        `${item.title || item.id} needs ${request}, which this frontend cannot provide as a static import. Check for a compatible frontend or plugin update.`,
      );
    }
  }
  return true;
}
