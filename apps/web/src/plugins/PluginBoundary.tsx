import { useEffect, type ComponentProps, type ReactNode } from "react";
import { RenderErrorBoundary } from "~/components/RenderErrorBoundary";
import { reportPluginFailure } from "./registry";

type Part = { pluginId: string; part: string };

function FailedPart({ pluginId, part, children }: Part & { children: ReactNode }) {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- record only committed failures, leaving telemetry to the host boundary
  useEffect(() => {
    reportPluginFailure(pluginId, part);
  }, [pluginId, part]);
  return children;
}

// Only use where the plugin owns the subtree. Wrappers can catch unrelated host errors.
export function PluginBoundary({
  pluginId,
  part,
  fallback,
  ...props
}: Part & ComponentProps<typeof RenderErrorBoundary>) {
  return (
    <RenderErrorBoundary
      {...props}
      fallback={
        <FailedPart pluginId={pluginId} part={part}>
          {fallback}
        </FailedPart>
      }
    />
  );
}
