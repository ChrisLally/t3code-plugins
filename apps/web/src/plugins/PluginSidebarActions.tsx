import { useRouter } from "@tanstack/react-router";
import { BlocksIcon, EllipsisIcon } from "lucide-react";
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
import { PluginBoundary } from "./PluginBoundary";
import { splitSidebarActions, useSidebarActions, type SidebarAction } from "./sidebarActions";
import { useActiveThread } from "./useActiveThread";

function ActionIcon({ item }: { item: SidebarAction }) {
  const Icon = item.action.icon;
  return (
    <PluginBoundary
      pluginId={item.pluginId}
      part="Sidebar icon"
      fallback={<BlocksIcon aria-hidden className="size-4" />}
      resetKeys={[Icon]}
    >
      <Icon aria-hidden className="size-4" />
    </PluginBoundary>
  );
}

export function PluginSidebarActions() {
  const { visible } = useSidebarActions();
  const activeThread = useActiveThread(useRouter());
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const [openId, setOpenId] = useState<string>();
  if (!visible.length) return null;

  const { inline, overflow } = splitSidebarActions(visible);
  const dialog = visible.find(({ id }) => id === openId);
  const Content = dialog && "Dialog" in dialog.action.opens ? dialog.action.opens.Dialog : null;
  const close = () => setOpenId(undefined);
  const needsChat = (item: SidebarAction) => !!item.surfaceId && !activeThread;
  const labelOf = (item: SidebarAction) =>
    needsChat(item) ? `${item.action.label} (open a chat first)` : item.action.label;
  const run = (item: SidebarAction) => {
    if (needsChat(item)) return;
    if (!item.surfaceId) {
      // The dialog lives in the sidebar, so closing the mobile sidebar would unmount it.
      setOpenId(item.id);
    } else if (activeThread) {
      if (isMobile) setOpenMobile(false);
      useRightPanelStore.getState().openPlugin(activeThread, item.surfaceId);
    }
  };

  return (
    <>
      {inline.map((item) => (
        <SidebarMenuItem
          key={item.id}
          className="min-w-0 *:max-w-full"
          data-sidebar-entry={`plugin:${item.id}`}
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
      {dialog && Content && (
        <Dialog open onOpenChange={(open) => !open && close()}>
          <DialogPopup>
            <DialogHeader>
              <DialogTitle>{dialog.action.label}</DialogTitle>
            </DialogHeader>
            <DialogPanel>
              <PluginBoundary
                pluginId={dialog.pluginId}
                part="Sidebar dialog"
                fallback={
                  <p className="text-sm text-muted-foreground">
                    This plugin couldn’t open. Check its status in Settings → Plugins.
                  </p>
                }
                resetKeys={[Content]}
              >
                <Content activeThread={activeThread} close={close} />
              </PluginBoundary>
            </DialogPanel>
          </DialogPopup>
        </Dialog>
      )}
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
        <span className="text-foreground">{item.action.label}</span>
      </span>
    </MenuCheckboxItem>
  ));
}
