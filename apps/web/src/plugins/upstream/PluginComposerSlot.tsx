import {
  memo,
  useRef,
  useState,
  useLayoutEffect,
  type ComponentType,
  type KeyboardEvent,
  type MouseEvent,
  type SyntheticEvent,
  type RefObject,
} from "react";
import { useStableCallback } from "~/hooks/useStableCallback";
import { ComposerBanner } from "~/components/chat/ComposerBanner";
import type { ChatComposerHandle } from "~/components/chat/ChatComposer";
import { PluginBoundary } from "../PluginBoundary";
import type { FrontendPlugin, PluginComposerProps } from "../types";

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
  ...target
}: Target & { Component: ComponentType<PluginComposerProps>; banner: boolean }) {
  const mount = useRef<HTMLDivElement>(null);
  const isMounted = useStableCallback(() => mount.current?.isConnected === true);
  // The shell and scroll measurements both use the surface marker, even on hidden elements.
  const [empty, setEmpty] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a plugin can independently switch between a notice and null
  useLayoutEffect(() => {
    const root = mount.current;
    if (!banner || !root) return;
    const measure = () => setEmpty(!root.hasChildNodes());
    measure();
    const observer = new MutationObserver(measure);
    observer.observe(root, { childList: true });
    return () => observer.disconnect();
  }, [banner]);
  const content = <Component {...composerProps(target, isMounted)} />;
  if (banner) {
    return (
      <ComposerBanner.Attachment
        hidden={empty}
        data-slot={empty ? undefined : "composer-banner-attachment"}
      >
        <ComposerBanner.Root
          ref={mount}
          {...composerEvents}
          className="px-3"
          data-composer-banner-surface={empty ? undefined : "attached"}
        >
          {content}
        </ComposerBanner.Root>
      </ComposerBanner.Attachment>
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
