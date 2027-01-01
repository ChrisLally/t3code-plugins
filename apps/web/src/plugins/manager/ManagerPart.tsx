import { lazy, Suspense, type ReactNode } from "react";
import { RenderErrorBoundary } from "~/components/RenderErrorBoundary";

import { usePluginUpdatesOff } from "../automaticUpdates";
import { usePluginState } from "../registry";
import type { ManagerUI } from "./managerSession";

const Content = lazy(async () => ({ default: (await import("./PluginsPanel")).ManagerContent }));

const Updates = lazy(async () => ({ default: (await import("./PluginsPanel")).AutomaticUpdates }));
export function PluginUpdateChecks({ installation }: { installation: string }) {
  if (usePluginUpdatesOff()) return null;
  return (
    <RenderErrorBoundary fallback={null}>
      <Suspense fallback={null}>
        <Updates installation={installation} />
      </Suspense>
    </RenderErrorBoundary>
  );
}

// Keep manager failures and loading confined to its own part of each host surface.
export function ManagerPart({ children }: { children: (ui: ManagerUI) => ReactNode }) {
  const { catalog } = usePluginState();
  if (!catalog) return null;
  return (
    <RenderErrorBoundary fallback={null}>
      <Suspense fallback={null}>
        <Content installation={catalog.installation}>{children}</Content>
      </Suspense>
    </RenderErrorBoundary>
  );
}
