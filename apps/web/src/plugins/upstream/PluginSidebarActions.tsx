import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useSidebarMobile } from "~/components/ui/sidebar";
import { useRightPanelStore } from "~/rightPanelStore";
import { ManagerPart } from "../manager/ManagerPart";
import { ViewContent } from "../PluginSurface";
import { useQuietThreadShell, useProject } from "~/state/entities";
import { useSidebarActions, type SidebarAction } from "../views";
import { useActiveThread } from "../useActiveThread";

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
  return (
    <ManagerPart>
      {(ui) => (
        <ui.ViewDialog
          title={item.view.title}
          // Plugin Manager draws its larger dialog for HTML views.
          html={"html" in item.view || item.view.dialogSize === "wide"}
          close={close}
        >
          <ViewContent id={item.id} surface={item.view} active chat={chat} close={close} />
        </ui.ViewDialog>
      )}
    </ManagerPart>
  );
}

export function PluginSidebarActions() {
  const { visible, move } = useSidebarActions();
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
  const needsChat = (item: SidebarAction) =>
    !activeThread && (item.view.needsChat || item.sidebarOpens === "panel");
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
      <ManagerPart>
        {(ui) => (
          <ui.SidebarShortcuts
            move={move}
            items={visible.map((item) => ({
              id: item.id,
              title: item.view.title,
              disabled: needsChat(item),
              onClick: () => run(item),
            }))}
          />
        )}
      </ManagerPart>
      {dialog && <ViewDialog item={dialog} close={() => setOpened(null)} />}
    </>
  );
}
