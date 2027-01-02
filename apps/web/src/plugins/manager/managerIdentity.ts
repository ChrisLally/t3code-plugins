import type { Installed } from "../catalog.ts";
import { versionKey } from "../releaseVersion.ts";

export const managerId = "plugin-manager";
export const managerPath = "plugins/plugin-manager";
export const managerSource =
  "https://github.com/ChrisLally/t3code-plugin-catalog/tree/main/" + managerPath;
export function managerVersion({
  item,
}: {
  item: Pick<Installed, "id" | "format" | "hostModules" | "version">;
}) {
  if (item.id !== managerId || item.format || !item.hostModules || !item.version)
    throw Error("Expected a versioned JavaScript Plugin Manager.");
  return versionKey(item.version);
}

export function assertOrdinary(id: string) {
  if (id === managerId)
    throw Error(
      "The plugin-manager ID is reserved. Use the built-in Plugin Manager update controls.",
    );
}
