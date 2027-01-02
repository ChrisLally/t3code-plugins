import { applyPluginUpdates, usePluginUpdates } from "../automaticUpdates";
import { pluginSnapshot } from "../registry";

export function pluginUpdatePresentation(
  names: string[],
  included: boolean,
  otherUpdates: string | null,
  hasOtherUpdates: boolean,
) {
  const summary = names.length ? "Plugin updates: " + names.join(", ") : null;
  return {
    summary: [otherUpdates, summary].filter(Boolean).join("\n"),
    separateReview: !!summary && !included && !otherUpdates,
    combined: included || hasOtherUpdates,
  };
}

export function useSidebarPluginUpdates() {
  const { available, included, failures } = usePluginUpdates();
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
    presentation: (otherUpdates: string | null, hasOtherUpdates: boolean) =>
      pluginUpdatePresentation(
        available.map((o) => o.name),
        !!included.length,
        otherUpdates,
        hasOtherUpdates,
      ),
    available: available.length > 0,
    included: included.length > 0,
    review: manual.length > 0,
    reviewLabel: "Review plugin updates",
    notes,
    failed: failures.length > 0,
    confirmation: included.length
      ? { title: "Update everything?", confirmLabel: "Update everything" }
      : {},
    async apply() {
      const result = await applyPluginUpdates(included);
      const reload =
        result.managerSaved ||
        pluginSnapshot().rows.some((row) => row.pending && included.some((o) => o.id === row.id));
      const summary = result.saved.length
        ? "Saved plugin updates: " + result.saved.join(", ") + "."
        : undefined;
      return {
        summary,
        reload: reload ? "Reload the frontend to activate pending changes." : undefined,
        failures: result.failures,
        prompt: [summary, ...result.failures, "Continue with the remaining updates?"]
          .filter(Boolean)
          .join("\n"),
      };
    },
  };
}
