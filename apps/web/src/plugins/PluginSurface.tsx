import { PluginBoundary } from "./PluginBoundary";

import type { PluginSurfaceProps } from "./types";
import { useState } from "react";
import { usePlugins } from "./registry";
import { HtmlPluginFrame } from "./HtmlPluginFrame";
import { pluginSurface, type PluginSurfaceId } from "./surfaces";

export default function PluginSurface({
  id,
  ...context
}: PluginSurfaceProps & { id: PluginSurfaceId }) {
  const { active } = context;
  const surface = pluginSurface(id, usePlugins());
  // Restoring a background tab must not start a network request.
  const [visited, setVisited] = useState(active);
  if (active && !visited) setVisited(true);
  if (!surface || !visited) return null;
  if ("Component" in surface) {
    const { Component } = surface;
    const key = JSON.stringify([
      context.environmentId,
      context.threadId,
      context.projectId,
      context.workspaceRoot,
    ]);
    return (
      <div className={active ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-auto" : "hidden"}>
        <PluginBoundary
          pluginId={id.slice("plugin:".length)}
          part={surface.title + " panel"}
          key={key}
          resetKeys={[Component]}
          fallback={<p>Could not display {surface.title}.</p>}
        >
          <Component {...context} />
        </PluginBoundary>
      </div>
    );
  }
  return (
    <div className={active ? "contents" : "hidden"}>
      <HtmlPluginFrame
        key={surface.revision}
        title={surface.title}
        html={surface.html}
        connect={surface.connect}
      />
    </div>
  );
}
