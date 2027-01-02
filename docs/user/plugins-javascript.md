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
      "minFrontendVersion": "0.0.0-20270101.25"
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

## Choose how to integrate

Start with the first option that fits. A plugin can combine them.

1. **Add to a spot.** Use `contribute` to put a button, notice or menu item in a place T3 Code provides, such as the [composer](#composer), [messages](#message-and-selection-actions) or [chat header](#chat-header). A view can also add a [Thread details](#views) section. The frontend places your UI, contains rendering errors and removes it when the plugin is disabled.
2. **Own a view.** Use [`contribute.views`](#views) for a whole panel or dialog with any layout. HTML plugins always use this option.
3. **Replace a T3 Code area.** Use `replace` for the account controls in Settings (`settingsAccount`), the account dialog (`accountDialog`) or the MCP panel in Tools (`toolsMcpPanel`). Only one plugin can replace each area at a time.

`settingsAccount` and `toolsMcpPanel` receive T3 Code’s version as `Original`, so you can render it inside yours. If your replacement fails to render, T3 Code’s version returns. `accountDialog` has no `Original`. T3 Code’s dialog opens until you call `onReadyChange(true)`. Call `onReadyChange(false)` when your component unmounts to hand it back.

If nothing fits, [open an issue](https://github.com/ChrisLally/t3code-plugins/issues) describing what your plugin does and where it needs to appear. New spots and replacements are added when a plugin needs one.

## Shared modules

Use the factory’s `React` argument if your plugin only needs React. For shared components, set `"hostModules": true` in the [T3 extension object](./plugins-api.md#package-files). See the [Plugin UI and theme reference](./plugins-ui.md) for the supported `~/components/ui/*` catalog and theme CSS variables. See the [Plugin SDK](./plugins-sdk.md) for Vite and TypeScript setup. Include plugin-specific styles in your package.

Use the [plugin factory and contribution APIs](./plugins-api.md#javascript-factory-result) to register your plugin. For UI, start with the documented exports. Other components, hooks and stores are experimental. Check the [target build’s inventory](./plugins-ui.md#supported-ui-components) before relying on them.

For a compiled plugin, [check frontend compatibility](./plugins-sdk.md#check-frontend-compatibility). The SDK records static imports in the bundle. The frontend checks them before activation and reports missing modules or named exports. Handwritten JavaScript using the factory’s React argument needs no build step.

## Message and selection actions

Use `contribute.messageActions` for buttons on user and assistant messages and `contribute.selectionMenu` for selected text in an assistant reply. Both accept arrays of `{ id, label, run }`. Use a unique ID within each list and a short button label.

The host calls `run` with `environmentId`, `threadId`, `messageId`, `role` and `text`. The text is the message body or the selected citation. Use these source IDs even if the user switches chats while your action runs. The selection toolbar dismisses before the callback runs. A callback may return a promise. Explain any storage or sharing before saving sensitive text.

## Composer

Register compact buttons in `contribute.composerActions` and notices in `contribute.composerBanners`. Both lists take `{ id, value }` entries in registration order. Actions appear beside the attachment button in the expanded footer. An action’s dialog stays open when the mobile footer collapses. An iframe placed directly in the button area reloads when that happens, so put iframes in the dialog. Each banner has its own rounded frame above T3 Code’s banners. Return `null` to hide a banner.

Try both placements in the [standalone SDK preview](./plugins-sdk.md#preview-and-build).

Opening Settings or Usage unmounts composer actions and banners. They mount again with fresh local state when you return to the chat. Save any state you need to keep outside the component. Controls also unmount during question responses, queued message edits and dictation that locks the editor.

```tsx
import type { PluginComposerProps } from "t3code-plugins-sdk/types";

function Checklist({ insertTextAtEnd }: PluginComposerProps) {
  return (
    <button type="button" onClick={() => insertTextAtEnd("\n- [ ] ")}>
      Checklist
    </button>
  );
}

export default function activate() {
  return { id: "checklist", contribute: { composerActions: [{ id: "add", value: Checklist }] } };
}
```

Each component receives `environmentId` and either a saved `threadId` or an unsent `draftId`. The other ID is null. Call `readSelectedText()` on demand, `focus()` to return to the editor, or `await attachFiles(files)` to stage browser files like a drop. It returns true if the draft accepted at least one file. `insertTextAtEnd(text)` appends without sending and returns whether the insertion succeeded. Once the control unmounts, selection reads return null, insertion and attachment return false, and focus does nothing. Use `type="button"` inside the composer form.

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

## Appearance toggles

A JavaScript plugin can contribute `appearanceToggles` with an `id`, `title`, `description`, optional `searchTerms`, a `layout` key and a `css` string. The host shows the same switch in Appearance and plugin settings. It applies the stylesheet only while the plugin and switch are enabled. The saved preference belongs to the installation, plugin ID and toggle ID.

Use the same layout key for mutually exclusive changes. Two enabled plugins cannot claim the same key. CSS applies to the whole document, so scope selectors narrowly. [Interface Extras](https://github.com/ChrisLally/t3code-plugin-catalog/blob/main/plugins/interface-extras/com.christopherlally.t3code-plugins/index.js) targets `[data-slot="settings-sidebar-search"]` when the search field is visible.

## Views

Declare each view once in `contribute.views`. Users choose where to open it under **Settings → Plugins → your plugin → Settings → Views**. They can also right-click the sidebar row to hide shortcuts or restore ones shown by default, and right-click a plugin view in the right panel’s **+** menu to choose which views it lists. Views start in plugin order, and users can [rearrange them](./plugins-install.md#change-the-order).

```js
export default function activate({ React }) {
  function Project({ chat }) {
    return React.createElement("p", null, chat.projectName ?? "No project");
  }
  function Help({ place, close }) {
    return place === "dialog"
      ? React.createElement("button", { onClick: close }, "Dismiss help")
      : React.createElement("p", null, "Select a chat to see its project.");
  }
  return {
    id: "project-guide",
    contribute: {
      views: [
        { id: "project", title: "Project", Component: Project, needsChat: true },
        {
          id: "help",
          title: "Help",
          Component: Help,
          needsChat: false,
          defaults: { panel: false, sidebar: true, sidebarOpens: "dialog" },
        },
      ],
    },
  };
}
```

For an optional **Thread details** placement, add a `ThreadDetails` React component to a view alongside `Component`. It receives `{ environmentId, threadId, workspaceRoot }` for the saved thread shown on the card. Return an HTML element for visible content (wrap plain text in a span) or `null` to hide the entire section. The host supplies the view title and scrolls content taller than 10rem. The section always sits below T3 Code’s items. It starts off and is independent of `places` and the sidebar shortcut. Users can turn it on or off in the plugin’s view settings or the Thread details menu. **Reset to default** in that menu leaves plugin sections unchanged.

Use a stable lowercase ID with digits or hyphens.

Set a view’s `icon` to a [Lucide](https://lucide.dev/icons) name such as `"palette"`. T3 Code already includes the icons, so your plugin doesn’t bundle them. Annotate your factory with `FrontendPlugin` to autocomplete names and catch typos when you type-check. Without an `icon`, the view uses the plugin’s logo. Users can choose a different icon in the plugin’s settings.

For your own artwork, import a PNG or SVG with the [Plugin SDK](./plugins-sdk.md). The build puts the image inside your plugin.

```ts
import logo from "./logo.svg";

// In the view
icon: { mask: logo },
```

Use `mask` for a single-color shape that follows the text color, or `src` to keep the image’s colors. For TypeScript, add `vite/client` to `types` so it recognizes image imports. You can also pass a React component that accepts `className`. Lucide names and images need frontend `0.0.0-20270102.31` or newer, so set [`minFrontendVersion`](./plugins-api.md#package-files) to match.

A view can open as a right panel tab or a dialog. Leave out `places` to support both. List only `["panel"]` or `["dialog"]` when the other would not work, such as a tool that must stay visible beside the chat. Leaving it out needs frontend `0.0.0-20270102.31` or newer, so set [`minFrontendVersion`](./plugins-api.md#package-files) to match.

Use `defaults` to suggest where a view starts. The user decides from there. Without `defaults`, a view that supports the panel starts in the add menu and a dialog-only view starts in the sidebar. A sidebar shortcut opens the panel when supported unless you set `sidebarOpens`. It can open a tab even when the view is hidden from the add menu.

Set `dialogSize: "wide"` when a view needs more room as a dialog, such as an image gallery. The wide dialog has a fixed height, so let your content scroll inside it.

See `PluginViewProps` in `t3code-plugins-sdk/types`. Use `active` to pause background work. A dialog receives `close` and a panel does not, so check `place` before using it. Every panel requires a chat. A dialog with `needsChat: true` closes when its chat changes. Otherwise `chat` can be null.

Use `chat.environmentId` together with `chat.workspaceRoot`, which can be a worktree or unavailable. Active views can call `chat.openWorkspaceFile?.("src/app.ts")` when available. Pass a workspace-relative path with forward slashes. The host rejects absolute paths, home paths and traversal.
