import { useState, type MouseEvent, type ReactNode } from "react";
import { Menu, MenuPopup } from "~/components/ui/menu";
import { NavigationEntryItems } from "~/components/settings/SidebarNavigationSettings";
import { PluginNavigationItems } from "./SidebarNavigationSettingsWithPlugins";

/** Right-clicking an entry in the row opens the same checklist as Settings, plus ways to move it. */
export function SidebarEntriesMenu({
  children,
}: {
  children: (onContextMenu: (event: MouseEvent) => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // A fixed rectangle keeps the menu in place when its own entry is hidden.
  const [rect, setRect] = useState<DOMRect>();
  const [clicked, setClicked] = useState<string>();
  return (
    <>
      {children((event) => {
        const entry =
          event.target instanceof Element && event.target.closest("[data-sidebar-entry]");
        if (!entry) return;
        event.preventDefault();
        setRect(entry.getBoundingClientRect());
        setClicked(entry.getAttribute("data-sidebar-entry") ?? undefined);
        setOpen(true);
      })}
      <Menu open={open} onOpenChange={setOpen}>
        {rect && (
          <MenuPopup
            align="start"
            side="top"
            anchor={{ getBoundingClientRect: () => rect }}
            aria-label="Sidebar entries"
          >
            <NavigationEntryItems />
            <PluginNavigationItems entry={clicked} />
          </MenuPopup>
        )}
      </Menu>
    </>
  );
}
