---
seo:
  description: "Look up plugin package files, manifest fields, icon requirements, and the contributions a JavaScript plugin can return."
---

# Plugin API

## Package files

The frontend reads an [Agent Plugins 1.1.0 manifest](https://agent-plugins.org/schemas/1.1.0/plugin.schema.json) and loads only the `com.christopherlally.t3code-plugins` extension. Installing a UI does not install skills, MCP servers or hooks.

Keep `plugin.json` and the optional review guide `README.md` at the package root. Set `$schema` to the linked schema URL and use a unique lowercase hyphenated `name` of up to 64 characters as the plugin ID. Set `license` to an identifier such as `MIT` to show it on the plugin overview. Link the full license in your README using an absolute HTTPS URL. The preview leaves relative links and embedded images inactive.

Optional metadata includes `displayName`, `description`, [`keywords`](./plugins-catalog.md#choose-search-keywords), `version`, an `https://` `repository` URL for linking to source code, and an author object such as `{"name":"Ada"}`.

Set `apiVersion: 1` inside `extensions["com.christopherlally.t3code-plugins"]`. Put the entry file and custom artwork in the matching `com.christopherlally.t3code-plugins/` directory. Choose one entry file.

- [JavaScript](./plugins-javascript.md) uses a self-contained `index.js` up to 2 MiB. Only JavaScript can request `hostModules`. Use the [checkout workflow](./plugins-development.md#checkout-installations) for multi-file builds.
- [HTML](./plugins-first.md) uses a self-contained `index.html` up to 1 MiB. Set `displayName` at the root and `"format": "html"` inside the extension object.

Artwork paths start at the package root and include the namespace directory. In the extension object, declare up to six `screenshots` using objects with `src` or paired `light` and `dark` paths and optional `alt` text. The same file types and size limits apply as for icons.

## What the plugin uses

In a JavaScript plugin’s extension object, set `uses` to list what it touches. People see this list on the website and when they install, enable, update or open the plugin. Set `"uses": []` if none apply. Without the field, they’re told you haven’t listed anything.

```json
"uses": ["reads-chats", "saves-on-device"]
```

| Value              | Include it when your plugin                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------- |
| `reads-chats`      | Reads messages, activity or other conversation content                                      |
| `edits-files`      | Creates, changes or deletes files in an environment                                         |
| `changes-settings` | Changes T3 Code settings, or shows controls that do                                         |
| `runs-commands`    | Runs commands or starts agent work                                                          |
| `network`          | Sends requests to a service other than T3 Code                                              |
| `saves-on-device`  | Stores its own data on the device, such as in `localStorage`. Explain removal in the README |

T3 Code doesn’t enforce this list. Omit it for HTML plugins. Their network access comes from [`connect`](./plugins-html.md), which the sandbox applies. Older frontends reject packages that contain `uses`, so people may need to update the frontend first.

## Plugin icons

Set `icon` in the extension object so the logo appears before installation and while the plugin is disabled. Use relative PNG, JPEG or WebP paths, up to 2 MiB per file. Choose one form.

| Artwork                                   | Example value for `icon`                                                                                          |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| One image for both themes                 | `"com.christopherlally.t3code-plugins/icon.png"`                                                                  |
| One image with a solid background         | `{"src":"com.christopherlally.t3code-plugins/icon.png","background":"#6366F1"}`                                   |
| Separate images for light and dark themes | `{"light":"com.christopherlally.t3code-plugins/light.png","dark":"com.christopherlally.t3code-plugins/dark.png"}` |
| Monochrome mark matching the text color   | `{"mask":"com.christopherlally.t3code-plugins/mark.png"}`                                                         |

Use a transparent PNG or WebP for a mask. Its alpha channel defines the shape. Any object form accepts an optional `background` with one opaque `#RRGGBB` color or a pair such as `{"light":"#FFFFFF","dark":"#18181B"}`. With a background, the host adds padding and renders masks in black or white for contrast. Omit it for a transparent tile. The host handles sizing and corner rounding.

## JavaScript factory result

See [FrontendPlugin and component props](https://github.com/ChrisLally/t3code-plugins/blob/main/packages/plugin-sdk/types.d.ts) (or import from `"t3code-plugins-sdk/types"`) for the exact types, and [Plugin UI and theme reference](./plugins-ui.md) for host UI components and CSS variables. Only `id` is required.

| Field                                                                        | Behavior                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SettingsPanel`                                                              | Renders controls in the running plugin’s dialog. The host manages trust and removal.                                                                                                                                                                                                                                                                 |
| `Runtime`                                                                    | Mounts beside the router while enabled. Receives `activeThread` with `environmentId` and `threadId` for the main chat, including under Settings or Usage. It is `null` outside a server thread, including unsent drafts. Release subscriptions, timers and clients on unmount. Share state through a store because the runtime does not wrap the UI. |
| `contribute.messageActions`, `contribute.selectionMenu`                      | [Actions on messages and selected reply text](./plugins-javascript.md#message-and-selection-actions).                                                                                                                                                                                                                                                |
| `contribute.chatHeader`                                                      | Compact controls in a server chat’s header. See [Chat header](./plugins-javascript.md#chat-header).                                                                                                                                                                                                                                                  |
| `contribute.sidebarActions`                                                  | Icons in the sidebar’s bottom row that open one of the plugin’s surfaces or a dialog. See [Sidebar icons](./plugins-javascript.md#sidebar-icons).                                                                                                                                                                                                    |
| `contribute.sidebarFooter`, `projectSettings`, `projectMenu`, `toolsWrapper` | Arrays of `{ id, value }` entries. The value is a component. Wrappers render their children.                                                                                                                                                                                                                                                         |
| `contribute.surface`                                                         | One React thread surface with a title and component. See [React thread surface](./plugins-javascript.md#react-thread-surface).                                                                                                                                                                                                                       |
| `contribute.surfaces`                                                        | Several React thread surfaces with `id`, `title`, `Component` and optional `defaultOn`. The plugin’s dialog shows a checkbox for each and the host saves the choices on this device.                                                                                                                                                                 |
| `contribute.toolsTabs`                                                       | Tabs with an ID, label, unique hash segment and component. See [JavaScript plugins](./plugins-javascript.md).                                                                                                                                                                                                                                        |
| `contribute.appearanceToggles`                                               | Optional styles controlled by device-local switches.                                                                                                                                                                                                                                                                                                 |
| `replace.settingsAccount`, `accountDialog`, `toolsMcpPanel`                  | Exclusive replacements for stock controls, the dialog or the MCP panel.                                                                                                                                                                                                                                                                              |

Additive entries compose in registration order. The host qualifies contribution IDs with the plugin ID. Each replacement has one owner. If another plugin already owns it, disable that plugin before enabling the new one.
