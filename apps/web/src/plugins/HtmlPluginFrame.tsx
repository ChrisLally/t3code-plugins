import { useEffect, useRef } from "react";
import { htmlPluginDocument } from "./htmlPluginDocument";

const denied = [
  "camera",
  "microphone",
  "geolocation",
  "clipboard-read",
  "clipboard-write",
  "display-capture",
  "fullscreen",
  "payment",
  "usb",
  "serial",
  "hid",
]
  .map((feature) => feature + " 'none'")
  .join("; ");

const tokens = [
  "background",
  "foreground",
  "muted",
  "muted-foreground",
  "border",
  "primary",
  "primary-foreground",
  "accent",
  "destructive",
];

function sendTheme(frame: HTMLIFrameElement | null) {
  const page = frame?.contentWindow?.[0];
  if (!page) return;
  const root = document.documentElement;
  const style = getComputedStyle(root);
  const colors = Object.fromEntries(
    tokens
      .map((name) => [name, style.getPropertyValue("--" + name).trim()])
      .filter(([, value]) => value),
  );
  page.postMessage(
    { type: "plugin-theme", scheme: root.classList.contains("dark") ? "dark" : "light", colors },
    "*",
  );
}

export function HtmlPluginFrame({
  html,
  title,
  connect,
}: {
  html: string;
  title: string;
  connect?: readonly string[];
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keep the mounted sandbox palette in sync without reloading its page
  useEffect(() => {
    const observer = new MutationObserver(() => sendTheme(frame.current));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme-id"],
    });
    return () => observer.disconnect();
  }, []);
  return (
    <iframe
      ref={frame}
      onLoad={() => sendTheme(frame.current)}
      title={title}
      className="min-h-0 w-full flex-1 border-0"
      sandbox="allow-scripts"
      allow={denied}
      referrerPolicy="no-referrer"
      srcDoc={htmlPluginDocument(html, connect)}
    />
  );
}
