import { useState } from "react";
import { usePlugins } from "./registry";
import { HtmlPluginFrame } from "./HtmlPluginFrame";
import { pluginSurface, type PluginSurfaceId } from "./surfaces";

export default function HtmlSurface({ id, active }: { id: PluginSurfaceId; active: boolean }) {
  const surface = pluginSurface(id, usePlugins());
  // Restoring a background tab must not start a network request.
  const [visited, setVisited] = useState(active);
  if (active && !visited) setVisited(true);
  if (!surface || !visited) return null;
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
