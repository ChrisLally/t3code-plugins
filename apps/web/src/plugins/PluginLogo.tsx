import { BlocksIcon } from "lucide-react";
import { useState } from "react";
import { useTheme } from "~/hooks/useTheme";
import { cn } from "~/lib/utils";
import type { CatalogLogo } from "./installSource";
import type { Installed } from "./catalog";
import type { InspectablePackage } from "./inspectablePackage";
import { pluginIconUrl } from "./registry";

type Props =
  | { card: CatalogLogo | undefined }
  | { row: Parameters<typeof pluginIconUrl>[0]; className?: string }
  | { item: Installed; pkg: InspectablePackage | null };

function maskColor(background?: string) {
  if (!background) return "currentColor";
  const linear = (offset: number) => {
    const c = Number.parseInt(background.slice(offset, offset + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
  return luminance > 0.179 ? "black" : "white";
}

export function PluginLogo(props: Props) {
  const { resolvedTheme } = useTheme();
  const [failed, setFailed] = useState<string>();
  const large = "pkg" in props;
  const icon = "card" in props ? props.card?.icon : large ? props.item.icon : props.row.icon;
  const options = typeof icon === "object" ? icon : undefined;
  const background =
    typeof options?.background === "object"
      ? options.background[resolvedTheme]
      : options?.background;
  const src =
    "card" in props
      ? resolvedTheme === "dark"
        ? (props.card?.darkSrc ?? props.card?.src)
        : props.card?.src
      : large
        ? (resolvedTheme === "dark" && options && "dark" in options
            ? props.pkg?.darkIcon
            : props.pkg?.icon
          )?.dataUrl
        : pluginIconUrl(props.row, resolvedTheme);
  const visible = src && src !== failed;
  const mask = options && "mask" in options;
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden",
        large ? "size-14 rounded-xl" : "size-5 rounded",
        "row" in props && props.className,
        !visible && large && "border bg-muted/40",
        visible &&
          background &&
          (large
            ? "p-2"
            : "row" in props && props.className?.includes("size-3")
              ? "p-px"
              : "p-0.5"),
      )}
      style={{ backgroundColor: visible ? background : undefined }}
    >
      {visible ? (
        <span
          className="size-full"
          style={
            mask
              ? {
                  mask: `url("${src}") center / contain no-repeat`,
                  backgroundColor: maskColor(background),
                }
              : undefined
          }
        >
          <img
            alt=""
            className={cn("size-full object-contain", mask && "opacity-0")}
            src={src}
            onError={() => setFailed(src)}
          />
        </span>
      ) : (
        <BlocksIcon
          className={cn(
            "text-muted-foreground",
            large ? "size-6" : "row" in props && props.className ? "size-full" : "size-4",
          )}
        />
      )}
    </span>
  );
}
