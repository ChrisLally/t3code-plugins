import { checkOrigins } from "./catalog";

export function htmlPluginPolicy(connect: readonly string[] = []) {
  checkOrigins(connect);
  return [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    "img-src data: blob:",
    "font-src data:",
    "worker-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
    "connect-src " + (connect.length ? [...new Set(connect)].join(" ") : "'none'"),
  ].join("; ");
}

// The host sends only presentation values. Never rebuild srcDoc to change the palette.
const themeScript = `<script>
addEventListener("message", (event) => {
  if (event.source !== parent.parent || event.data?.type !== "plugin-theme") return;
  const root = document.documentElement;
  root.style.colorScheme = event.data.scheme;
  for (const [name, color] of Object.entries(event.data.colors)) {
    root.style.setProperty("--" + name, color);
  }
  root.dataset.theme = event.data.scheme;
});
</script>`;

export function htmlPluginDocument(html: string, connect?: readonly string[]) {
  const policy = htmlPluginPolicy(connect);
  // Keep the page in a second opaque frame under the outer document's restrictive policy.
  const page = "<!doctype html>" + themeScript + html.replace(/^\s*<!doctype html>/i, "");
  const escaped = page.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="color-scheme" content="light dark"><body style="margin:0"><iframe sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc="${escaped}" style="display:block;width:100%;height:100dvh;border:0"></iframe>`;
}
