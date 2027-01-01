import { ProviderThreadId, RunAttemptId, RunId } from "@t3tools/contracts/baseSchemas";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";
import { PluginChatHeader, PluginMessageActions } from "./host";
import { chatHeaderUsage } from "./chatHeaderUsage";
import type { FrontendPlugin } from "./types";

const providerId = ProviderThreadId.make("provider");
const report = {
  usedTokens: 0,
  updatedAt: "2026-12-31T10:00:00Z",
  promptCacheExpiresAt: "2026-12-31T10:05:00Z",
};
const attempt = {
  id: RunAttemptId.make("first"),
  runId: RunId.make("run"),
  attemptOrdinal: 1,
  status: "completed" as const,
};
const turn = {
  providerThreadId: providerId,
  tokenUsage: report,
  runAttemptId: attempt.id,
  status: "completed" as const,
};
const source = {
  providerId,
  report,
  context: { ...report, maxTokens: 1000 },
  turns: [turn],
  attempts: [attempt],
};
it("keeps context separate from the current provider's cache estimate", () => {
  expect(chatHeaderUsage(source)).toEqual({
    contextTokens: 0,
    contextLimit: 1000,
    promptCacheExpiresAt: report.promptCacheExpiresAt,
  });
  for (const input of [
    { ...source, providerId: "other" },
    { ...source, turns: [] },
    { ...source, context: { ...source.context, updatedAt: "2026-12-31T10:01:00Z" } },
    { ...source, turns: [turn, { ...turn, tokenUsage: undefined }] },
    {
      ...source,
      attempts: [attempt, { ...attempt, id: RunAttemptId.make("retry"), attemptOrdinal: 2 }],
    },
    { ...source, turns: [{ ...turn, promptDropped: true as const }] },
  ])
    expect(chatHeaderUsage(input).promptCacheExpiresAt).toBeNull();
  expect(chatHeaderUsage({ ...source, context: null })).toEqual({
    contextTokens: null,
    contextLimit: null,
    promptCacheExpiresAt: null,
  });
});
it("mounts enabled controls in registration order only for a scoped server chat", () => {
  const thread = { environmentId: "remote", threadId: "chat" };
  const usage = chatHeaderUsage(source);
  const contribution = (id: string): FrontendPlugin => ({
    id,
    contribute: {
      chatHeader: [
        {
          id: "info",
          value: (props) => (
            <button>
              {[id, props.environmentId, props.threadId, props.contextTokens].join("/")}
            </button>
          ),
        },
      ],
    },
  });
  const plugins = [contribution("second"), contribution("first")];
  const render = (enabled: FrontendPlugin[], draft = false) =>
    renderToStaticMarkup(
      <PluginChatHeader thread={draft ? null : thread} usage={usage} plugins={enabled} />,
    );
  expect(render([])).toBe("");
  expect(render(plugins, true)).toBe("");
  expect(render(plugins)).toContain(
    "<button>second/remote/chat/0</button><button>first/remote/chat/0</button>",
  );
  expect(render(plugins.slice(1))).not.toContain("second/remote");
});

it("keeps selection controls separate from scoped message buttons", () => {
  const plugins = ["one", "two"].map((id) => ({
    id,
    contribute: {
      messageActions: [{ id: "save", label: id, run: () => {} }],
      selectionMenu: [{ id: "save", label: "selection", run: () => {} }],
    },
  }));
  const props = {
    messageId: "m",
    text: "sample",
    role: "assistant" as const,
    plugins,
    thread: { environmentId: "e", threadId: "t" },
  };
  expect(renderToStaticMarkup(<PluginMessageActions {...props} thread={null} />)).toBe("");
  expect(renderToStaticMarkup(<PluginMessageActions {...props} />)).toMatch(/>one<.*>two</);
  expect(
    renderToStaticMarkup(
      <PluginMessageActions {...props} selection={{ valid: () => true, dismiss: () => {} }} />,
    ),
  ).toMatch(/>selection<.*>selection</);
});
