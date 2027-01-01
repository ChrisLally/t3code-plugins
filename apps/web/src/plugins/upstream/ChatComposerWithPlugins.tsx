import { memo } from "react";
import { ChatComposer, type ChatComposerProps } from "~/components/chat/ChatComposer";
import { PluginComposerSlot } from "./PluginComposerSlot";
import { usePlugins } from "../registry";

export const ChatComposerWithPlugins = memo(function ChatComposerWithPlugins(
  props: Omit<ChatComposerProps, "extraActions" | "extraBanners">,
) {
  const plugins = usePlugins();
  const { composerDraftTarget, environmentId, composerRef } = props;
  const draftId = typeof composerDraftTarget === "string" ? composerDraftTarget : null;
  const threadId = typeof composerDraftTarget === "string" ? null : composerDraftTarget.threadId;
  const context = { environmentId, threadId, draftId, composerRef, plugins };
  return (
    <ChatComposer
      {...props}
      extraActions={
        plugins.some((plugin) => plugin.contribute?.composerActions?.length) && (
          <PluginComposerSlot {...context} slot="composerActions" />
        )
      }
      extraBanners={<PluginComposerSlot {...context} slot="composerBanners" />}
    />
  );
});
