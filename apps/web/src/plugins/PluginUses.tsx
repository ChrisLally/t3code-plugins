import { Badge } from "~/components/ui/badge";
import { describeUses, listUses, type Installed } from "./catalog";

/** Lists what the author says the plugin touches. Pass `previous` to mark additions in an update. */
export function PluginUses({
  item,
  previous,
}: {
  readonly item: Installed;
  readonly previous?: Installed;
}) {
  const before = previous && listUses(previous);
  const { rows, note } = describeUses(item);
  return (
    <section
      aria-label="What this plugin uses"
      className="space-y-2 rounded-lg border bg-muted/20 p-3 text-xs"
    >
      <h4 className="font-medium">What this plugin uses</h4>
      {rows.length > 0 && (
        <ul className="list-disc space-y-1 pl-4">
          {rows.map(({ id, label }) => (
            <li key={id}>
              {label}
              {before && !before.includes(id) && (
                <Badge size="sm" variant="warning" className="ml-1.5">
                  New
                </Badge>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="leading-relaxed text-muted-foreground">{note}</p>
    </section>
  );
}
