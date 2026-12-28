# JavaScript plugins

Create a folder with this `plugin.json`.

```json
{ "id": "hello-tools", "title": "Hello tools", "apiVersion": 1 }
```

Add a self-contained `index.js`. The named factory receives the frontend’s React instance. Its returned ID must match the manifest.

```js
export default function activate({ React }) {
  function Hello() {
    return React.createElement("p", null, "Hello from Tools");
  }
  return {
    id: "hello-tools",
    contribute: {
      toolsTabs: [{ id: "hello", label: "Hello", hashSegment: "hello-tools", Component: Hello }],
    },
  };
}
```

[Install the folder](./plugins-install.md) and open **Settings → Tools → Hello**. For an interactive example, see [Project Notes](https://github.com/ChrisLally/t3code-plugin-catalog/blob/main/plugins/project-notes/index.js).

## Shared modules

Use the factory’s `React` argument if your plugin only needs React. For shared components, set `"hostModules": true` in `plugin.json` and use the [exports listed by the host](https://github.com/ChrisLally/t3code-plugins/blob/main/apps/web/vite/pluginRuntime.ts). Include plugin-specific styles in your package.

- **Supported UI** includes the listed exports under `~/components/ui/`. Set up your build to read them from `globalThis.__t3PluginHost` before using them. For example, `globalThis.__t3PluginHost["~/components/ui/button"].Button` uses the host’s button.
- **Build-specific imports** include T3 stores, settings panels, session hooks and other modules outside that UI directory. These can change with upstream updates. Test plugins using them against the target frontend build. Adding an export requires rebuilding the host.

## Appearance toggles

A JavaScript plugin can contribute `appearanceToggles` with an `id`, `title`, `description`, optional `searchTerms`, a `layout` key and a `css` string. The host shows the same switch in Appearance and plugin settings. It applies the stylesheet only while the plugin and switch are enabled. The saved preference belongs to the installation, plugin ID and toggle ID.

Use the same layout key for mutually exclusive changes. Two enabled plugins cannot claim the same key. CSS applies to the whole document, so scope selectors narrowly. [Interface Extras](https://github.com/ChrisLally/t3code-plugin-catalog/blob/main/plugins/interface-extras/index.js) targets `[data-slot="settings-sidebar-search"]` when the search field is visible.
