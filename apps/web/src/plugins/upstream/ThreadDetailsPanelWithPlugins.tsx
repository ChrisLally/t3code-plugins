import type { ComponentProps } from "react";
import { ThreadDetailsPanel } from "~/components/chat/ThreadDetailsPanel";
import { ThreadDetailsSection } from "~/components/chat/ThreadDetailsSection";
import { PluginBoundary } from "../PluginBoundary";
import { useThreadDetailViews } from "../threadDetails";

export function ThreadDetailsPanelWithPlugins(
  props: Omit<ComponentProps<typeof ThreadDetailsPanel>, "extraSections">,
) {
  const views = useThreadDetailViews();
  const { environmentId, threadId } = props;
  const workspaceRoot = props.worktreePath ?? props.gitCwd ?? undefined;
  const sections = views
    .filter((view) => view.enabled && props.isServerThread)
    .map(({ id, pluginId, title, Component }) => (
      // T3 looks for content in data-thread-details-block to hide its "Choose what to show" row.
      // A section whose view renders nothing hides, and a divider only follows visible content.
      <div
        key={id}
        data-thread-details-extra-section
        className="border-border/65 not-has-[[data-thread-details-block]>*]:hidden [div:has([data-thread-details-block]>*)~&]:border-t"
      >
        <ThreadDetailsSection headingId={`thread-details-${id}`} title={title} separated={false}>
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
      </div>
    ));
  return <ThreadDetailsPanel {...props} extraSections={sections} />;
}
