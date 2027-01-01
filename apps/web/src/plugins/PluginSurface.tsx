import { useState } from "react";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useRightPanelStore } from "~/rightPanelStore";
import { PluginBoundary } from "./PluginBoundary";
import type { PluginChat } from "./types";
import { usePlugins } from "./registry";
import { HtmlPluginFrame } from "./HtmlPluginFrame";
import {
  pluginSurface,
  surfacePluginId,
  useViewChoices,
  type PluginSurfaceId,
  type SidebarAction,
} from "./views";

export default function PluginSurface({
  id,
  ...context
}: PluginChat & ScopedThreadRef & { id: PluginSurfaceId; active: boolean }) {
  const { active, ...chat } = context;
  const [choices] = useViewChoices();
  const surface = pluginSurface(id, usePlugins(), choices);
  // Restoring a background tab must not start a network request.
  const [visited, setVisited] = useState(active);
  if (active && !visited) setVisited(true);
  if (!surface || !visited) return null;
  return <ViewContent id={id} surface={surface} active={active} chat={chat} />;
}
export function ViewContent({
  id,
  surface,
  active,
  chat: context,
  close,
}: {
  id: PluginSurfaceId;
  surface: SidebarAction["view"];
  active: boolean;
  chat: (PluginChat & ScopedThreadRef) | null;
  close?: () => void;
}) {
  if (surface.needsChat && !context) return null;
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
      if (!context) throw Error("Open a chat first.");
      const { environmentId, threadId } = context;
      useRightPanelStore.getState().openFile({ environmentId, threadId }, path);
    }
    const key = JSON.stringify([
      context?.environmentId,
      context?.threadId,
      context?.projectId,
      context?.workspaceRoot,
    ]);
    const chat = context && {
      ...context,
      ...(active && context.workspaceRoot ? { openWorkspaceFile } : {}),
    };
    return (
      <div className={active ? "flex min-h-0 min-w-0 flex-1 flex-col overflow-auto" : "hidden"}>
        <PluginBoundary
          pluginId={surfacePluginId(id)}
          part={surface.title}
          key={key}
          resetKeys={[Component]}
          fallback={<p>Could not display {surface.title}.</p>}
        >
          {close ? (
            <Component active={active} place="dialog" chat={chat} close={close} />
          ) : (
            <Component active={active} place="panel" chat={chat} />
          )}
        </PluginBoundary>
      </div>
    );
  }
  return (
    <div className={active ? "contents" : "hidden"}>
      <PluginBoundary
        pluginId={surfacePluginId(id)}
        part={surface.title}
        fallback={<p>Could not display {surface.title}.</p>}
      >
        <HtmlPluginFrame
          key={surface.revision}
          title={surface.title}
          html={surface.html}
          connect={surface.connect}
        />
      </PluginBoundary>
    </div>
  );
}
