import type {
  OrchestrationV2ProviderTurn,
  OrchestrationV2ProviderTurnTokenUsage,
  OrchestrationV2RunAttempt,
} from "@t3tools/contracts/orchestrationV2";
import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import type { PluginChatHeaderProps } from "./types";

type Source = {
  context: Pick<ContextWindowSnapshot, "usedTokens" | "maxTokens" | "updatedAt"> | null;
  report: OrchestrationV2ProviderTurnTokenUsage | null;
  providerId: string | undefined;
  turns: readonly Pick<
    OrchestrationV2ProviderTurn,
    "providerThreadId" | "tokenUsage" | "runAttemptId" | "status" | "promptDropped"
  >[];
  attempts: readonly Pick<
    OrchestrationV2RunAttempt,
    "id" | "runId" | "status" | "attemptOrdinal"
  >[];
};

// A context estimate may survive compaction, a fork or a retry. The old cache
// deadline belongs only to the provider turn that produced the selected report.
function expiry({ context, report, providerId, turns, attempts }: Source) {
  if (!providerId || !report?.promptCacheExpiresAt || context?.updatedAt !== report.updatedAt)
    return null;
  const turn = turns.findLast((t) => t.providerThreadId === providerId);
  if (
    turn?.tokenUsage !== report ||
    turn.promptDropped ||
    !["completed", "running"].includes(turn.status)
  )
    return null;
  if (turn.runAttemptId !== null) {
    const attempt = attempts.find((a) => a.id === turn.runAttemptId);
    if (
      !attempt ||
      !["completed", "running"].includes(attempt.status) ||
      attempts.some((a) => a.runId === attempt.runId && a.attemptOrdinal > attempt.attemptOrdinal)
    )
      return null;
  }
  return report.promptCacheExpiresAt;
}

export function chatHeaderUsage(
  source: Source,
): Omit<PluginChatHeaderProps, "threadId" | "environmentId"> {
  return {
    contextTokens: source.context?.usedTokens ?? null,
    contextLimit: source.context?.maxTokens ?? null,
    promptCacheExpiresAt: expiry(source),
  };
}
