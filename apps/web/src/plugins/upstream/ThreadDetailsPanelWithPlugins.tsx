import type { ComponentProps } from "react";
import { ThreadDetailsPanel } from "~/components/chat/ThreadDetailsPanel";
import { ThreadDetailsSection } from "~/components/chat/ThreadDetailsSection";
import { PluginBoundary } from "../PluginBoundary";
import { useThreadDetailViews } from "../threadDetails";

export function ThreadDetailsPanelWithPlugins(
  props: Omit<ComponentProps<typeof ThreadDetailsPanel>, "extraBlocks">,
) {
  const views = useThreadDetailViews();
  const { environmentId, threadId } = props;
  const workspaceRoot = props.worktreePath ?? props.gitCwd ?? undefined;
  const extraBlocks = views
    .filter((view) => view.enabled && props.isServerThread)
    .map(({ id, pluginId, title, Component }) => ({
      id,
      title,
      group: null,
      content: (
        <ThreadDetailsSection
          data-thread-details-extra-section
          headingId={`thread-details-${id}`}
          title={title}
          separated={false}
        >
          <div data-thread-details-block className="max-h-40 min-w-0 overflow-auto px-2.5 text-xs">
            <PluginBoundary
              pluginId={pluginId}
              part={title}
              key={JSON.stringify([environmentId, threadId, workspaceRoot])}
              resetKeys={[Component]}
              fallback={<p>Could not display {title}.</p>}
            >
              <Component
                environmentId={environmentId}
                threadId={threadId}
                workspaceRoot={workspaceRoot}
              />
            </PluginBoundary>
          </div>
        </ThreadDetailsSection>
      ),
    }));
  return <ThreadDetailsPanel {...props} extraBlocks={extraBlocks} />;
}
