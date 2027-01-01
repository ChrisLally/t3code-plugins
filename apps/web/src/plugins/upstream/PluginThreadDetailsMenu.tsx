import { MenuCheckboxItem, MenuGroup, MenuGroupLabel } from "~/components/ui/menu";
import { useThreadDetailViews, setThreadDetail } from "../threadDetails";
export function PluginThreadDetailsMenu() {
  const views = useThreadDetailViews();
  if (!views.length) return null;
  return (
    <MenuGroup>
      <MenuGroupLabel>Plugins</MenuGroupLabel>
      {views.map(({ id, title, enabled }) => (
        <MenuCheckboxItem
          key={id}
          checked={enabled}
          onCheckedChange={(checked) => setThreadDetail(id, checked)}
        >
          {title}
        </MenuCheckboxItem>
      ))}
    </MenuGroup>
  );
}
