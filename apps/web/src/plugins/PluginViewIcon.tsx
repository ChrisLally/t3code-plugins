import { createElement } from "react";
import { BlocksIcon } from "lucide-react";
import { PluginLogo } from "./PluginLogo";
import { PluginBoundary } from "./PluginBoundary";
import { usePlugins, usePluginState } from "./registry";
import { surfacePluginId, pluginViews, type PluginSurfaceId } from "./views";

export function PluginViewIcon({
  id,
  className = "size-4",
}: {
  id: PluginSurfaceId;
  className?: string;
}) {
  const pluginId = surfacePluginId(id);
  const plugin = usePlugins().find((item) => item.id === pluginId);
  const row = usePluginState().rows.find((item) => item.id === pluginId);
  const Icon = plugin && pluginViews(plugin).find((view) => view.id === id.split("/")[1])?.icon;
  const logo = row ? (
    <PluginLogo row={row} className={className} />
  ) : (
    <BlocksIcon className={className} />
  );
  return Icon ? (
    <PluginBoundary pluginId={pluginId} part="View icon" resetKeys={[Icon]} fallback={logo}>
      {createElement(Icon, { "aria-hidden": true, className })}
    </PluginBoundary>
  ) : (
    logo
  );
}
