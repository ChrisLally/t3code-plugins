import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useRightPanelStore } from "~/rightPanelStore";
import { PluginBoundary } from "./PluginBoundary";

import type { PluginSurfaceProps } from "./types";
import { useState } from "react";
import { usePlugins } from "./registry";
import { HtmlPluginFrame } from "./HtmlPluginFrame";
import {
  pluginSurface,
  surfacePluginId,
  useSurfaceChoices,
  type PluginSurfaceId,
} from "./surfaces";

export default function PluginSurface({
  id,
  ...context
}: Omit<PluginSurfaceProps, "openWorkspaceFile"> & ScopedThreadRef & { id: PluginSurfaceId }) {
  const { active } = context;
  const [choices] = useSurfaceChoices();
  const surface = pluginSurface(id, usePlugins(), choices);
  // Restoring a background tab must not start a network request.
  const [visited, setVisited] = useState(active);
  if (active && !visited) setVisited(true);
  if (!surface || !visited) return null;
  if ("Component" in surface) {
    const { Component } = surface;
    function openWorkspaceFile(path: string) {
      if (
        !path.trim() ||
        /[\\:\x00-\x1f]|^~/.test(path) ||
        path.split("/").some((part) => !part || part === "." || part === "..")
      ) {
        throw new Error("Expected a workspace-relative file path without traversal.");
      }
      const { environmentId, threadId } = context;
      useRightPanelStore.getState().openFile({ environmentId, threadId }, path);
    }
    const key = JSON.stringify([
      context.environmentId,
      context.threadId,
      context.projectId,
      context.workspaceRoot,
    ]);
    return (
      <div className={active ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-auto" : "hidden"}>
        <PluginBoundary
          pluginId={surfacePluginId(id)}
          part={surface.title + " panel"}
          key={key}
          resetKeys={[Component]}
          fallback={<p>Could not display {surface.title}.</p>}
        >
          <Component
            {...context}
            {...(active && context.workspaceRoot ? { openWorkspaceFile } : {})}
          />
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
