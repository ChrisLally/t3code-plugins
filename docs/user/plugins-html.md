---
seo:
  description: "Create a sandboxed HTML surface for T3 Code threads. Configure the plugin manifest, theme, and network access."
---

# HTML plugins

An HTML plugin provides a single view called `main`. By default, it appears in the right panel’s **+** menu. You can [add a left sidebar shortcut](./plugins-install.md#choose-where-views-open) that opens a panel tab or a dialog. The page receives no chat details. Start with [the two-file tutorial](./plugins-first.md). The host reads `format: "html"` and the required `displayName` from the manifest. Each open tab owns its page state. Disabling the plugin or replacing the page closes its tabs.

## Theme and scripts

To write a surface, copy [Counter](https://github.com/ChrisLally/t3code-plugin-catalog/blob/main/plugins/counter/plugin.json) and its [self-contained page](https://github.com/ChrisLally/t3code-plugin-catalog/blob/main/plugins/counter/com.christopherlally.t3code-plugins/index.html). Give the manifest a unique lowercase hyphenated `name` and a `displayName`. Keep scripts and styles inline. The host sets the color scheme (`data-theme`) and the [HTML theme CSS variables](./plugins-ui.md#sandboxed-html-plugin-tokens).

## Connect to an API

In the extension object, omit `connect` to block fetch and WebSocket requests. The only supported entry is `"connect": ["https://api.github.com"]`. See the [GitHub manifest](https://github.com/ChrisLally/t3code-plugin-catalog/blob/main/plugins/github-dashboard/plugin.json). Use public data, omit credentials and reject redirects. Read the [sandbox limits](./plugins-security.md).

For a checkout installation, the installer serves the HTML as `page.txt`. Keep the original file named `index.html`.
