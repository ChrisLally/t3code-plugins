import { useRouter } from "@tanstack/react-router";
import { EllipsisIcon } from "lucide-react";
import { useState } from "react";
import {
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Menu, MenuCheckboxItem, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { SidebarMenuButton, SidebarMenuItem, useSidebarMobile } from "~/components/ui/sidebar";
import { useRightPanelStore } from "~/rightPanelStore";
import { PluginViewIcon } from "./PluginViewIcon";
import { ViewContent } from "./PluginSurface";
import { useQuietThreadShell, useProject } from "~/state/entities";
import { splitSidebarActions, useSidebarActions, type SidebarAction } from "./views";
import { useActiveThread } from "./useActiveThread";

function ActionIcon({ item }: { item: SidebarAction }) {
  return <PluginViewIcon id={item.id} />;
}

function ViewDialog({ item, close }: { item: SidebarAction; close: () => void }) {
  const ref = useActiveThread(useRouter());
  const shell = useQuietThreadShell(ref);
  const project = useProject(
    ref && shell ? { environmentId: ref.environmentId, projectId: shell.projectId } : null,
  );
  const chat = ref && {
    ...ref,
    projectId: project?.id,
    projectName: project?.title ?? null,
    workspaceRoot: shell?.worktreePath ?? project?.workspaceRoot,
  };
  const html = "html" in item.view;
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogPopup className={html ? "w-[90vw] sm:max-w-4xl" : undefined}>
        <DialogHeader>
          <DialogTitle>{item.view.title}</DialogTitle>
        </DialogHeader>
        <DialogPanel className={html ? "flex h-[70dvh] min-h-0 flex-col" : "flex min-h-0 flex-col"}>
          <ViewContent id={item.id} surface={item.view} active chat={chat} close={close} />
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

export function PluginSidebarActions() {
  const { visible } = useSidebarActions();
  const activeThread = useActiveThread(useRouter());
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const [opened, setOpened] = useState<{ id: string; thread: string } | null>(null);
  const thread = JSON.stringify([activeThread?.environmentId, activeThread?.threadId]);
  const dialog = visible.find(
    (item) =>
      item.id === opened?.id &&
      item.sidebarOpens === "dialog" &&
      (!item.view.needsChat || (activeThread && opened.thread === thread)),
  );
  if (opened && !dialog) setOpened(null);
  if (!visible.length) return null;
  const { inline, overflow } = splitSidebarActions(visible);
  const needsChat = (item: SidebarAction) =>
    !activeThread && (item.view.needsChat || item.sidebarOpens === "panel");
  const labelOf = (item: SidebarAction) =>
    needsChat(item) ? `${item.view.title} (open a chat first)` : item.view.title;
  const run = (item: SidebarAction) => {
    if (needsChat(item)) return;
    if (item.sidebarOpens === "dialog") {
      // The dialog lives in the sidebar, so closing the mobile sidebar would unmount it.
      setOpened({ id: item.id, thread });
    } else if (activeThread) {
      if (isMobile) setOpenMobile(false);
      useRightPanelStore.getState().openPlugin(activeThread, item.id);
    }
  };

  return (
    <>
      {inline.map((item) => (
        <SidebarMenuItem
          key={item.id}
          className="min-w-0 *:max-w-full"
          data-sidebar-entry={item.id}
        >
          <SharedTooltipTrigger
            render={
              <SidebarMenuButton
                aria-label={labelOf(item)}
                // Stays focusable and hoverable so the tooltip can say why it is unavailable.
                aria-disabled={needsChat(item) || undefined}
                className="aria-disabled:pointer-events-auto aria-disabled:cursor-default"
                onClick={() => run(item)}
                size="icon"
              >
                <ActionIcon item={item} />
              </SidebarMenuButton>
            }
            label={labelOf(item)}
          />
        </SidebarMenuItem>
      ))}
      {overflow.length > 0 && (
        <SidebarMenuItem className="min-w-0 *:max-w-full" data-sidebar-entry="plugin-overflow">
          <Menu>
            <MenuTrigger
              render={
                <SidebarMenuButton aria-label="More plugin actions" size="icon">
                  <EllipsisIcon />
                </SidebarMenuButton>
              }
            />
            <MenuPopup align="start" side="top">
              {overflow.map((item) => (
                <MenuItem key={item.id} disabled={needsChat(item)} onClick={() => run(item)}>
                  <ActionIcon item={item} />
                  {labelOf(item)}
                </MenuItem>
              ))}
            </MenuPopup>
          </Menu>
        </SidebarMenuItem>
      )}
      {dialog && <ViewDialog item={dialog} close={() => setOpened(null)} />}
    </>
  );
}

/** Checkboxes for plugin actions, shared by the sidebar menu and Settings. */
export function PluginSidebarActionItems() {
  const { actions, visible, setVisible } = useSidebarActions();
  return actions.map((item) => (
    <MenuCheckboxItem
      key={item.id}
      indicatorPlacement="end"
      checked={visible.includes(item)}
      onCheckedChange={(checked) => setVisible(item.id, checked)}
    >
      <span className="flex items-center gap-2 text-muted-foreground [&_svg]:size-3.5">
        <ActionIcon item={item} />
        <span className="text-foreground">{item.view.title}</span>
      </span>
    </MenuCheckboxItem>
  ));
}
