---
seo:
  description: "Build JavaScript plugins for T3 Code Desktop with shared modules, Appearance settings, and React thread surfaces."
---

# JavaScript plugins

Create a folder with this `plugin.json`.

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.1.0/plugin.schema.json",
  "name": "hello-tools",
  "displayName": "Hello tools",
  "extensions": {
    "com.christopherlally.t3code-plugins": {
      "apiVersion": 1
    }
  }
}
```

Add a self-contained `com.christopherlally.t3code-plugins/index.js`. The named factory receives the frontend’s React instance. Its returned ID must match the manifest’s `name`.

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

[Install the folder](./plugins-install.md) and open **Settings → Tools → Hello**. For an interactive example, see [Project Notes](https://github.com/ChrisLally/t3code-plugin-catalog/blob/main/plugins/project-notes/com.christopherlally.t3code-plugins/index.js).

## Shared modules

Use the factory’s `React` argument if your plugin only needs React. For shared components, set `"hostModules": true` in the [T3 extension object](./plugins-api.md#package-files). See the [Plugin UI and theme reference](./plugins-ui.md) for the supported `~/components/ui/*` catalog and theme CSS variables. See the [Plugin SDK](./plugins-sdk.md) for Vite and TypeScript setup. Include plugin-specific styles in your package.

- **Supported UI** includes the listed exports under `~/components/ui/` documented in [Plugin UI and theme reference](./plugins-ui.md). Use `t3code-plugins-sdk/vite` or read them from `globalThis.__t3PluginHost` (for example, `globalThis.__t3PluginHost["~/components/ui/button"].Button`).
- **Build-specific imports** include T3 stores, settings panels, session hooks and other modules outside that UI directory in [pluginRuntime.ts](https://github.com/ChrisLally/t3code-plugins/blob/main/apps/web/vite/pluginRuntime.ts). These can change with upstream updates. Test plugins using them against the target frontend build. Adding an export requires rebuilding the host.

## Appearance toggles

A JavaScript plugin can contribute `appearanceToggles` with an `id`, `title`, `description`, optional `searchTerms`, a `layout` key and a `css` string. The host shows the same switch in Appearance and plugin settings. It applies the stylesheet only while the plugin and switch are enabled. The saved preference belongs to the installation, plugin ID and toggle ID.

Use the same layout key for mutually exclusive changes. Two enabled plugins cannot claim the same key. CSS applies to the whole document, so scope selectors narrowly. [Interface Extras](https://github.com/ChrisLally/t3code-plugin-catalog/blob/main/plugins/interface-extras/com.christopherlally.t3code-plugins/index.js) targets `[data-slot="settings-sidebar-search"]` when the search field is visible.

## React thread surface

Register one tab per thread with `contribute.surface`. Users open it from the right panel’s surface menu. Its tab ID is `plugin:<plugin-id>`. The host mounts the component on first activation and keeps it mounted across tab switches. Pause background work while inactive. A change of thread, environment, project ID or workspace root resets component state.

```js
export default function activate({ React }) {
  function Outline({ active, workspaceRoot, projectName }) {
    if (!active) return null;
    return React.createElement("p", null, workspaceRoot ?? projectName ?? "No workspace");
  }
  return {
    id: "outline",
    contribute: { surface: { title: "Outline", Component: Outline } },
  };
}
```

See `PluginSurfaceProps` in `apps/web/src/plugins/types.ts` for the thread and project fields. Use the supplied environment ID and workspace root together for file operations. The root may be a worktree or unavailable. Check file permissions before editing. HTML plugins continue to use their sandboxed frame.
