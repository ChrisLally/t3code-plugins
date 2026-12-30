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
      { label: "Docs", href: "/plugins" },
      { label: "GitHub", href: "https://github.com/ChrisLally/t3code-plugins" },
    ],
  },
  footer: {
    links: [
      { label: "Catalog", href: "/plugins-catalog" },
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
