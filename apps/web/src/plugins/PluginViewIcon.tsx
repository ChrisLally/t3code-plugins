import { createElement, lazy, Suspense } from "react";
import type { PluginView } from "./types";

// Every Lucide icon shares one chunk with T3's project icons. Load it only when a name is used.
const LucideByName = lazy(async () => {
  const { lucideIconByName } = await import("~/lib/lucideIconByName");
  return {
    default: function LucideByName({ name, className }: { name: string; className: string }) {
      const icon = lucideIconByName(name);
      if (!icon) throw Error(`Unknown Lucide icon "${name}". Check the name at lucide.dev/icons.`);
      return createElement(icon, { "aria-hidden": true, className });
    },
  };
});

/** Throws for an unknown Lucide name, so render it inside an error boundary. */
export function PluginViewIcon({
  icon,
  className,
}: {
  icon: NonNullable<PluginView["icon"]>;
  className: string;
}) {
  if (typeof icon === "string")
    return (
      // Hold the icon's space so labels don't move when it loads.
      <Suspense
        fallback={<span aria-hidden className={className} style={{ display: "inline-block" }} />}
      >
        <LucideByName name={icon} className={className} />
      </Suspense>
    );
  if ("src" in icon)
    return <img src={icon.src} alt="" className={className} style={{ objectFit: "contain" }} />;
  if ("mask" in icon)
    return (
      <span
        aria-hidden
        className={className}
        style={{
          display: "inline-block",
          background: "currentColor",
          mask: `url(${JSON.stringify(icon.mask)}) center / contain no-repeat`,
        }}
      />
    );
  return createElement(icon, { "aria-hidden": true, className });
}
