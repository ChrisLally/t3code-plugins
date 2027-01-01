import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { questionCard } from "./questionCard";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { environmentThreadDetails } from "~/state/threads";

// Read only the projection already on this client. Never request more history for a plugin.
export function readLoadedQuestions(ref: ScopedThreadRef) {
  const projection = appAtomRegistry.get(environmentThreadDetails.quietThreadAtom(ref))?.projection;
  if (!projection) return [];
  const requests = new Map(projection.runtimeRequests.slice(-500).map((r) => [r.id, r]));
  return projection.visibleTurnItems
    .slice(-500)
    .reverse()
    .flatMap(({ item, sourceThreadId, visibility }) => {
      if (
        visibility !== "local" ||
        sourceThreadId !== ref.threadId ||
        item.type !== "user_input_request"
      )
        return [];
      return questionCard(item, requests.get(item.requestId));
    });
}
