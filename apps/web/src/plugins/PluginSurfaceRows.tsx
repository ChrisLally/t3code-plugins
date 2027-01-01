import { Checkbox } from "~/components/ui/checkbox";
import { surfaceOptions, useSurfaceChoices } from "./surfaces";
import type { FrontendPlugin } from "./types";

export function PluginSurfaceRows({ plugin }: { plugin: FrontendPlugin }) {
  const [choices, setChoices] = useSurfaceChoices();
  return surfaceOptions(plugin, choices).map(({ id, surface, on }) => (
    <label key={id} className="flex w-fit cursor-pointer items-center gap-2.5 text-sm">
      <Checkbox
        checked={on}
        onCheckedChange={(checked) =>
          setChoices((current) => ({ ...current, [id]: checked === true }))
        }
      />
      {surface.title}
    </label>
  ));
}
