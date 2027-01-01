import { useRouterState, type AnyRouter } from "@tanstack/react-router";
import {
  getAppModalReturnThreadTarget,
  isAppModalPage,
} from "~/components/sidebar/mainAppLocation";
import { useComposerDraftStore } from "~/composerDraftStore";
import { resolveActiveThreadRouteRef, resolveThreadRouteTarget } from "~/threadRoutes";
import { PluginRuntimes } from "./host";

export function RuntimeHost({ router }: { router: AnyRouter }) {
  const match = useRouterState({ router, select: ({ matches }) => matches.at(-1) });
  const target =
    match && isAppModalPage(match.pathname)
      ? getAppModalReturnThreadTarget()
      : resolveThreadRouteTarget(match?.params ?? {});
  const activeThread = useComposerDraftStore((state) =>
    target?.kind === "draft"
      ? resolveActiveThreadRouteRef(
          target,
          state.getDraftSession(target.draftId),
          state.getPromotedDraftRedirect(target.draftId),
        )
      : (target?.threadRef ?? null),
  );
  return <PluginRuntimes activeThread={activeThread} />;
}
