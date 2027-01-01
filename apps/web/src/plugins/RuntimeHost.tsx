import type { AnyRouter } from "@tanstack/react-router";
import { PluginRuntimes } from "./host";
import { useActiveThread } from "./useActiveThread";

export function RuntimeHost({ router }: { router: AnyRouter }) {
  return <PluginRuntimes activeThread={useActiveThread(router)} />;
}
