import { memo, useRef, type ComponentType, type RefObject } from "react";
import { useStableCallback } from "~/hooks/useStableCallback";
import type { ChatComposerHandle } from "~/components/chat/ChatComposer";
import { PluginBoundary } from "./PluginBoundary";
import type { FrontendPlugin, PluginComposerProps } from "./types";

type Target = Pick<PluginComposerProps, "environmentId" | "threadId" | "draftId"> & {
  readonly composerRef: RefObject<Pick<
    ChatComposerHandle,
    "readSelectedText" | "insertTextAtEnd" | "focusWhereLeft" | "addDroppedFiles"
  > | null>;
};

// ChatView reuses its ref across threads. Retire callbacks with the individual control.
export function composerProps(
  { composerRef, ...target }: Target,
  isMounted: () => boolean,
): PluginComposerProps {
  const current = () => (isMounted() ? composerRef.current : null);
  return {
    ...target,
    readSelectedText: () => current()?.readSelectedText() ?? null,
    insertTextAtEnd: (text) => current()?.insertTextAtEnd(text) ?? false,
    focus: () => current()?.focusWhereLeft(),
    attachFiles: (files) => current()?.addDroppedFiles(files) ?? Promise.resolve(false),
  };
}

function ComposerControl({
  Component,
  ...target
}: Target & { Component: ComponentType<PluginComposerProps> }) {
  const mount = useRef<HTMLDivElement>(null);
  const isMounted = useStableCallback(() => mount.current?.isConnected === true);
  return (
    <div ref={mount} className="shrink-0 empty:hidden">
      <Component {...composerProps(target, isMounted)} />
    </div>
  );
}

export const PluginComposerSlot = memo(function PluginComposerSlot({
  plugins,
  slot,
  ...target
}: Target & {
  plugins: readonly FrontendPlugin[];
  slot: "composerActions" | "composerBanners";
}) {
  const actions = slot === "composerActions";
  const children = plugins.flatMap((plugin) =>
    (plugin.contribute?.[slot] ?? []).map(({ id, value: Component }) => (
      <PluginBoundary
        key={JSON.stringify([plugin.id, id, target.environmentId, target.threadId, target.draftId])}
        pluginId={plugin.id}
        part={actions ? "Composer action" : "Composer banner"}
        fallback={null}
        resetKeys={[Component]}
      >
        <ComposerControl {...target} Component={Component} />
      </PluginBoundary>
    )),
  );
  if (!children.length) return null;
  return (
    <div
      className={
        actions
          ? "flex min-w-0 max-w-[30%] items-center gap-1 overflow-x-auto empty:hidden [scrollbar-width:none]"
          : "flex min-w-0 flex-col empty:hidden"
      }
      onClickCapture={(event) => {
        // An untyped plugin button inside the composer form would otherwise send the draft.
        const button = event.target instanceof Element && event.target.closest("button");
        if (button && button.type === "submit") event.preventDefault();
      }}
    >
      {children}
    </div>
  );
});
