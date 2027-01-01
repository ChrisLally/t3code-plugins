import { previewRuntimeTabId } from "../../browser/previewRuntimeTabId";
import { usePreviewPanelInlineSize } from "../../hooks/usePreviewPanelInlineSize";
import { useThreadPreviewState } from "../../previewStateStore";
import { RightPanelSheet } from "../RightPanelSheet";
import {
  RightPanelTabsWithPlugins,
  type RightPanelTabsWithPluginsProps,
} from "~/plugins/upstream/RightPanelTabsWithPlugins";

type ChatRightPanelProps = Omit<
  RightPanelTabsWithPluginsProps,
  | "mode"
  | "inlineSize"
  | "maximized"
  | "previewSessions"
  | "desktopByTabId"
  | "previewRuntimeTabId"
  | "widthStorageKey"
> & {
  readonly sheet: boolean;
  readonly maximized: boolean;
  readonly workspaceLayoutElement: HTMLElement | null;
  readonly widthStorageKey: string | undefined;
  readonly sheetAnimationDurationMs: number;
  readonly onCloseSheet: () => void;
};

/**
 * The right panel, inline beside the chat column or as a sheet on narrow
 * layouts. Resize drag width and browser preview session state live here rather
 * than in ChatView so frequent updates stay localized to the panel.
 */
export function ChatRightPanel(props: ChatRightPanelProps) {
  const {
    threadRef,
    sheet,
    workspaceLayoutElement,
    widthStorageKey,
    sheetAnimationDurationMs,
    onCloseSheet,
    maximized,
    layoutControls,
    ...tabs
  } = props;
  const inlineSize = usePreviewPanelInlineSize({
    container: workspaceLayoutElement,
    widthStorageKey,
  });
  const previewState = useThreadPreviewState(threadRef);
  const resolvePreviewRuntimeTabId = (tabId: string) =>
    previewRuntimeTabId(threadRef, previewState.serverEpoch, tabId);
  if (!sheet) {
    return (
      <RightPanelTabsWithPlugins
        {...tabs}
        threadRef={threadRef}
        mode="inline"
        maximized={maximized}
        inlineSize={inlineSize}
        previewSessions={previewState.sessions}
        desktopByTabId={previewState.desktopByTabId}
        previewRuntimeTabId={resolvePreviewRuntimeTabId}
      />
    );
  }
  return (
    <RightPanelSheet
      animationDurationMs={sheetAnimationDurationMs}
      open={tabs.open === true}
      onClose={onCloseSheet}
    >
      <RightPanelTabsWithPlugins
        {...tabs}
        threadRef={threadRef}
        mode="sheet"
        inlineSize={inlineSize}
        layoutControls={layoutControls}
        previewSessions={previewState.sessions}
        desktopByTabId={previewState.desktopByTabId}
        previewRuntimeTabId={resolvePreviewRuntimeTabId}
      />
    </RightPanelSheet>
  );
}
