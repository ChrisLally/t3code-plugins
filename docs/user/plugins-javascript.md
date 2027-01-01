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

Use the [plugin factory and contribution APIs](./plugins-api.md#javascript-factory-result) to register your plugin. For UI, start with the documented exports. Other components, hooks and stores are experimental. Check the [target build’s inventory](./plugins-ui.md#supported-ui-components) before relying on them.

For a compiled plugin, [check frontend compatibility](./plugins-sdk.md#check-frontend-compatibility). The SDK records static imports in the bundle. The frontend checks them before activation and reports missing modules or named exports. Handwritten JavaScript using the factory’s React argument needs no build step.

## Message and selection actions

Use `contribute.messageActions` for buttons on user and assistant messages and `contribute.selectionMenu` for selected text in an assistant reply. Both accept arrays of `{ id, label, run }`. Use a unique ID within each list and a short button label.

The host calls `run` with `environmentId`, `threadId`, `messageId`, `role` and `text`. The text is the message body or the selected citation. Use these source IDs even if the user switches chats while your action runs. The selection toolbar dismisses before the callback runs. A callback may return a promise. Explain any storage or sharing before saving sensitive text.

## Chat header

Add compact controls to `contribute.chatHeader` in registration order. Each entry has a local `id` and a React component as its `value`. The host mounts them beside the chat title on server threads, skips unsent drafts and resets each control when the environment or thread changes.

```js
export default function activate({ React }) {
  function Context({ contextTokens }) {
    if (contextTokens === null) return null;
    return React.createElement("span", null, contextTokens.toLocaleString() + " tokens");
  }
  return { id: "context", contribute: { chatHeader: [{ id: "count", value: Context }] } };
}
```

`PluginChatHeaderProps` supplies `environmentId`, `threadId`, `contextTokens`, `contextLimit` and `promptCacheExpiresAt`. Each usage value can be `null`. Zero is a valid token count. The cache timestamp is an estimate on the environment’s clock. Hide expired values and pause timers while the document is hidden. Keep controls keyboard accessible and short enough to share the scrollable header with other plugins.

## Sidebar icons

Add icons to the row at the bottom of the main sidebar with `contribute.sidebarActions`. Each entry has an `id`, a `label`, an `icon` component and what it `opens`.

```js
sidebarActions: [
  { id: "log", label: "Decisions", icon: LogIcon, opens: { surface: "log" } },
  { id: "note", label: "Quick note", icon: NoteIcon, opens: { Dialog: QuickNote } },
];
```

- **`surface`** opens one of your own right-panel tabs in the current chat. Use an ID from `contribute.surfaces`, or `true` for a single `contribute.surface`. The icon is unavailable until a chat is open and disappears if the user turns that tab off.
- **`Dialog`** renders your component inside a host dialog titled with the label. It receives `activeThread`, which can be `null`, and `close`.

The host draws the button and tooltip. It shows up to three plugin icons and moves the rest into a menu. Users can hide any of them by right-clicking the row or under **Settings → General → Sidebar → Navigation entries**. Keep another way to reach important features. Older frontends ignore `sidebarActions`. HTML plugins cannot add sidebar icons.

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

To let users choose between several surfaces, return `contribute.surfaces` with an `id`, `title` and `Component` for each. Set `defaultOn: true` to offer a surface until the user decides. The host adds the checkboxes to the plugin’s settings, saves the choices on this device and closes a surface when it is unchecked. Surface IDs are `plugin:<plugin-id>/<surface-id>`.

See `PluginSurfaceProps` in `t3code-plugins-sdk/types` for the thread and project fields. Use the supplied environment ID and workspace root together for file operations. The root may be a worktree or unavailable. Check file permissions before editing. HTML plugins continue to use their sandboxed frame.

Active React surfaces with a workspace can call `openWorkspaceFile("src/app.ts")` to open the file in the current thread’s Files panel. Check for the callback before showing an action. Previews, older hosts and surfaces without a workspace may omit it. Pass a workspace-relative path with forward slashes. Absolute paths, home paths and traversal are rejected. Files handles missing files and permission errors on the destination environment.
