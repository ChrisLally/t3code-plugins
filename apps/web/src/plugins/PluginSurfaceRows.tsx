import { Checkbox } from "~/components/ui/checkbox";
import { viewOptions, useViewChoices } from "./views";
import type { FrontendPlugin, PluginView } from "./types";
export function PluginSurfaceRows({ plugin }: { plugin: FrontendPlugin }) {
  const [choices, set] = useViewChoices();
  return viewOptions(plugin, choices).map(({ id, view, panel, sidebar, sidebarOpens }) => {
    function update(patch: NonNullable<PluginView["defaults"]>) {
      set((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
    }
    return (
      <fieldset key={id} className="flex flex-wrap items-center gap-4 text-sm">
        <legend className="mb-2 font-medium">{view.title}</legend>
        {view.places.includes("panel") && (
          <label className="flex items-center gap-2">
            <Checkbox checked={panel} onCheckedChange={(checked) => update({ panel: checked })} />
            Right panel menu
          </label>
        )}
        <label className="flex items-center gap-2">
          <Checkbox checked={sidebar} onCheckedChange={(checked) => update({ sidebar: checked })} />
          Sidebar
        </label>
        {sidebar && view.places.length > 1 && (
          <label>
            Open in{" "}
            <select
              className="rounded border bg-background p-1"
              value={sidebarOpens}
              onChange={(e) =>
                update({ sidebarOpens: e.target.value === "panel" ? "panel" : "dialog" })
              }
            >
              <option value="panel">Right panel</option>
              <option value="dialog">Dialog</option>
            </select>
          </label>
        )}
      </fieldset>
    );
  });
}
