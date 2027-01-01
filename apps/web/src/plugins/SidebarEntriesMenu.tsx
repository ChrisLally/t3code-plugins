import {
  NAVIGATION_ENTRY_LABELS,
  OPTIONAL_NAVIGATION_ENTRIES,
} from "@t3tools/client-runtime/navigation-entries";
import { useMessages } from "gt-react";
import { ChartNoAxesColumnIcon } from "lucide-react";
import { useState, type MouseEvent, type ReactNode } from "react";
import { useHiddenNavigationEntries } from "~/hooks/useHiddenNavigationEntries";
import { PluginSidebarActionItems } from "./PluginSidebarActions";
import { IssueGlyph } from "~/components/issue/issuePresentation";
import { PullRequestGlyph } from "~/components/pullRequest/pullRequestIcons";
import { useNavigate } from "@tanstack/react-router";
import { MenuItem, Menu, MenuCheckboxItem, MenuPopup } from "~/components/ui/menu";

const NAVIGATION_ENTRY_ICONS = {
  pullRequests: PullRequestGlyph.pullRequest,
  issues: IssueGlyph.issue,
  usage: ChartNoAxesColumnIcon,
} as const;

export function NavigationEntryItems() {
  const m = useMessages();
  const navigate = useNavigate();
  const [hidden, setHidden] = useHiddenNavigationEntries();
  return (
    <>
      {OPTIONAL_NAVIGATION_ENTRIES.map((entry) => {
        const Icon = NAVIGATION_ENTRY_ICONS[entry];
        const label = m(NAVIGATION_ENTRY_LABELS[entry]);
        return (
          <MenuCheckboxItem
            key={entry}
            indicatorPlacement="end"
            checked={!hidden.includes(entry)}
            onCheckedChange={(checked) =>
              setHidden((current) =>
                checked ? current.filter((value) => value !== entry) : [...current, entry],
              )
            }
          >
            <span className="flex items-center gap-2">
              <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              <span>{label}</span>
            </span>
          </MenuCheckboxItem>
        );
      })}
      <PluginSidebarActionItems />
      <MenuItem onClick={() => void navigate({ to: "/settings/plugins" })}>
        Manage plugin views…
      </MenuItem>
    </>
  );
}

/** Right-clicking an entry in the row opens the same checklist as Settings. */
export function SidebarEntriesMenu({
  children,
}: {
  children: (onContextMenu: (event: MouseEvent) => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // A fixed rectangle keeps the menu in place when its own entry is hidden.
  const [rect, setRect] = useState<DOMRect>();
  return (
    <>
      {children((event) => {
        const entry =
          event.target instanceof Element && event.target.closest("[data-sidebar-entry]");
        if (!entry) return;
        event.preventDefault();
        setRect(entry.getBoundingClientRect());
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
          </MenuPopup>
        )}
      </Menu>
    </>
  );
}
