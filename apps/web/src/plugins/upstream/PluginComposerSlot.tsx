import {
  memo,
  useRef,
  type ComponentType,
  type KeyboardEvent,
  type MouseEvent,
  type SyntheticEvent,
  type RefObject,
} from "react";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useStableCallback } from "~/hooks/useStableCallback";
import { ComposerBanner } from "~/components/chat/ComposerBanner";
import type { ChatComposerHandle } from "~/components/chat/ChatComposer";
import { PluginBoundary } from "../PluginBoundary";
import type { FrontendPlugin, PluginComposerProps } from "../types";

type Target = Pick<PluginComposerProps, "environmentId" | "threadId" | "draftId"> & {
  /** A draft already has the thread ID it will be saved under, so this identifies drafts too. */
  readonly threadRef: ScopedThreadRef;
  readonly composerRef: RefObject<Pick<
    ChatComposerHandle,
    "readSelectedText" | "insertTextAtEnd" | "focusWhereLeft" | "attachFilesToThread"
  > | null>;
};

// ChatView reuses its ref across threads. Retire callbacks with the individual control.
export function composerProps(
  { composerRef, ...target }: Omit<Target, "threadRef">,
  isMounted: () => boolean,
  threadRef: () => ScopedThreadRef,
): PluginComposerProps {
  const current = () => (isMounted() ? composerRef.current : null);
  return {
    ...target,
    readSelectedText: () => current()?.readSelectedText() ?? null,
    insertTextAtEnd: (text) => current()?.insertTextAtEnd(text) ?? false,
    focus: () => current()?.focusWhereLeft(),
    attachFiles: (files) =>
      current()?.attachFilesToThread(threadRef(), files) ?? Promise.resolve(false),
  };
}

// React events bubble through portals. Only guard controls in the composer form itself.
const composerEvents = {
  onClickCapture(event: MouseEvent<HTMLDivElement>) {
    const { currentTarget, target } = event;
    if (!(target instanceof Element) || !currentTarget.contains(target)) return;
    const button = target.closest("button, input");
    if (
      (button instanceof HTMLButtonElement || button instanceof HTMLInputElement) &&
      (button.type === "submit" || button.type === "image") &&
      button.form === currentTarget.closest("form")
    ) {
      event.preventDefault();
    }
  },
  onKeyDownCapture(event: KeyboardEvent<HTMLDivElement>) {
    const { currentTarget, target } = event;
    if (
      event.key === "Enter" &&
      !event.nativeEvent.isComposing &&
      target instanceof HTMLInputElement &&
      currentTarget.contains(target) &&
      target.form === currentTarget.closest("form") &&
      /^(text|search|url|tel|email|password|date|month|week|time|datetime-local|number)$/.test(
        target.type,
      )
    ) {
      // Prevent implicit submission without stopping the plugin's own key handler.
      event.preventDefault();
    }
  },
  onSubmit(event: SyntheticEvent) {
    event.stopPropagation();
  },
};

function ComposerControl({
  Component,
  banner,
  threadRef,
  ...target
}: Target & { Component: ComponentType<PluginComposerProps>; banner: boolean }) {
  const mount = useRef<HTMLDivElement>(null);
  const isMounted = useStableCallback(() => mount.current?.isConnected === true);
  // A failed first send can give the same draft a new thread ID while a plugin awaits files.
  const latestThreadRef = useStableCallback(() => threadRef);
  const content = <Component {...composerProps(target, isMounted, latestThreadRef)} />;
  if (banner) {
    return (
      <ComposerBanner.Root
        detached
        data-plugin-composer-banner
        ref={mount}
        {...composerEvents}
        className="mx-2 mt-2 px-3 before:rounded-xl before:shadow-none empty:hidden dark:before:shadow-none"
      >
        {content}
      </ComposerBanner.Root>
    );
  }
  return (
    <div ref={mount} {...composerEvents} className="shrink-0 empty:hidden">
      {content}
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
        <ComposerControl {...target} Component={Component} banner={!actions} />
      </PluginBoundary>
    )),
  );
  if (!children.length) return null;
  if (!actions) return children;
  return (
    <div className="me-2 flex min-w-0 max-w-[30%] items-center gap-1 overflow-x-auto not-has-[>:not(:empty)]:hidden [scrollbar-width:none]">
      {children}
    </div>
  );
});
