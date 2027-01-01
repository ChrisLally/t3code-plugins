import { memo } from "react";
import { ChatComposer, type ChatComposerProps } from "~/components/chat/ChatComposer";
import { usePluginComposerActions } from "./PluginComposerActions";
import { PluginComposerSlot } from "./PluginComposerSlot";
import { usePlugins } from "../registry";

export const ChatComposerWithPlugins = memo(function ChatComposerWithPlugins(
  props: Omit<ChatComposerProps, "extras" | "extraActionsHost">,
) {
  const plugins = usePlugins();
  const { composerDraftTarget, environmentId, composerRef, routeThreadRef } = props;
  const draftId = typeof composerDraftTarget === "string" ? composerDraftTarget : null;
  const threadId = typeof composerDraftTarget === "string" ? null : composerDraftTarget.threadId;
  const context = {
    environmentId,
    threadId,
    draftId,
    threadRef: routeThreadRef,
    composerRef,
    plugins,
  };
  const actions = usePluginComposerActions(
    <PluginComposerSlot {...context} slot="composerActions" />,
  );
  return (
    <ChatComposer
      {...props}
      extras={
        <>
          {actions.mounted}
          <PluginComposerSlot {...context} slot="composerBanners" />
        </>
      }
      extraActionsHost={actions.host}
    />
  );
});
