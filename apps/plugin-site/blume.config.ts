import { defineConfig } from "blume";

const sidebar = [
  {
    label: "Getting started",
    items: [
      "/plugins",
      "/plugins-install",
      "/plugins-security",
      "/plugins-privacy",
      "/plugins-troubleshooting",
    ],
  },
  {
    label: "Development",
    items: [
      "/plugins-first",
      "/plugins-html",
      "/plugins-javascript",
      "/plugins-sdk",
      "/plugins-development",
      "/plugins-ui",
      "/plugins-api",
    ],
  },
  { label: "Distribution", items: ["/plugins-catalog"] },
];

export default defineConfig({
  integrations: [
    {
      name: "local-plugin-catalog",
      hooks: {
        "astro:server:setup": async ({ server }) => {
          const { devCatalog } = await import("./devCatalog.ts");
          const { load, image } = devCatalog();
          server.middlewares.use((req, res, next) => {
            const path = req.url?.split("?")[0] ?? "";
            const art = /^\/catalog\/images\/([a-z0-9-]+)\/(.+)$/.exec(path);
            if (art) {
              void image(art[1], art[2])
                .then((found) => {
                  res.statusCode = found ? 200 : 404;
                  if (found) res.setHeader("Content-Type", found.type);
                  res.end(found?.bytes);
                })
                .catch(next);
              return;
            }
            const pack = /^\/catalog\/packs\/([a-z0-9-]+)\/?$/.exec(path);
            if (pack) {
              void load("/api/catalog")
                .then((data) => {
                  if (
                    !data ||
                    !("packs" in data) ||
                    !data.packs.some((item) => item.id === pack[1])
                  ) {
                    res.statusCode = 404;
                    res.end("Plugin pack not found.");
                    return;
                  }
                  req.url = "/pack-detail";
                  next();
                })
                .catch(next);
              return;
            }
            if (/^\/catalog\/[a-z0-9-]+\/?$/.test(path)) req.url = "/plugin-detail";
            if (!/^\/api\/catalog(\/[a-z0-9-]+)?$/.test(path)) return next();
            void load(path)
              .then((value) => {
                res.setHeader("Content-Type", "application/json");
                res.statusCode = value ? 200 : 404;
                res.end(JSON.stringify(value ?? null));
              })
              .catch(next);
          });
        },
      },
    },
  ],
  title: "Plugins for T3 Code",
  description:
    "Install t3code-plugins, an unofficial community frontend for T3 Code Desktop. Browse plugins or build your own with HTML, JavaScript, or React.",
  logo: { image: "/logo.svg", text: "t3code-plugins", href: "/" },
  github: { owner: "ChrisLally", repo: "t3code-plugins", dir: "apps/plugin-site" },
  content: {
    root: "../../docs/user",
    include: sidebar.flatMap(({ items }) => items.map((path) => path.slice(1) + ".md")),
  },
  navigation: {
    sidebar,
    repo: false,
    actions: [
      { label: "GitHub", href: "https://github.com/ChrisLally/t3code-plugins" },
      { label: "Catalog", href: "/catalog" },
      { label: "Docs", href: "/plugins" },
    ],
  },
  footer: {
    links: [
      { label: "Catalog", href: "/catalog" },
      // Blume publishes llms.txt at build time. The dev server exposes its Markdown mirror.
      { label: "For agents", href: process.argv.includes("dev") ? "/index.md" : "/llms.txt" },
      { label: "Security", href: "/plugins-security" },
      { label: "Privacy", href: "/plugins-privacy" },
      { label: "T3 Code", href: "https://t3.codes" },
    ],
  },
  ai: { openInChat: false },
  feedback: false,
  seo: {
    metatags: { author: "Chris Lally" },
    jsonLd: { author: { "@id": "https://christopherlally.com" } },
  },
  deployment: { site: "https://plugins.christopherlally.com" },
});
