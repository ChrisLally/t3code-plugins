import { toastManager } from "~/components/ui/toast";
import { applyPluginUpdates, usePluginUpdates } from "./automaticUpdates";
import { pluginSnapshot } from "./registry";

export function useSidebarPluginUpdates() {
  const { available, included, hasOptIns, checking, failures } = usePluginUpdates();
  const manual = available.filter((offer) => !included.includes(offer));
  const notes: string[] = [];
  if (included.length) {
    const names = included.map(
      ({ name, next }) => name + (next.item.version ? " " + next.item.version : ""),
    );
    notes.push("Included plugin updates: " + names.join(", ") + ".");
  }
  if (manual.length)
    notes.push(
      "Review separately in Settings → Plugins: " + manual.map((o) => o.name).join(", ") + ".",
    );
  if (failures.length)
    notes.push("Could not check some plugins. See Settings → Plugins for details.");
  return {
    hasOptIns,
    available: available.length > 0,
    included: included.length > 0,
    review: manual.length > 0,
    reviewLabel: "Review plugin updates",
    summary: "Updates available · " + available.map((o) => o.name).join(", "),
    notes,
    failed: failures.length > 0,
    checking,
    confirmation: {
      ...(included.length
        ? { title: "Update everything?", confirmLabel: "Update everything" }
        : {}),
      ...(checking ? { disabledReason: "Checking for plugin updates…" } : {}),
    },
    async apply() {
      try {
        await applyPluginUpdates(included);
        const reload = pluginSnapshot().rows.some(
          (row) => row.pending && included.some((o) => o.id === row.id),
        );
        toastManager.add({
          type: "success",
          title: "Plugin updates saved",
          description:
            included.map((o) => o.name).join(", ") +
            (reload ? ". Reload the frontend to activate pending changes." : ""),
        });
      } catch (error) {
        toastManager.add({
          type: "error",
          title: "Plugin update stopped",
          description: error instanceof Error ? error.message : String(error),
        });
      }
    },
  };
}
