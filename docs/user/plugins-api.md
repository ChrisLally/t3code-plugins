# Plugin API

## Package files

Settings reads `plugin.json` and one self-contained entry file, either `index.js` (up to 2 MiB) or `index.html` (up to 1 MiB). Include an optional `README.md` for the installation review. Use the [checkout workflow](./plugins-development.md#checkout-installations) for multi-file JavaScript builds.

Set a unique lowercase hyphenated `id` and `apiVersion: 1`. Use `title`, `author`, `description` and an optional `version` to identify the package. HTML also requires `format: "html"` and a title. Only JavaScript can request `hostModules`.

Declare up to six `screenshots` using objects with `src` or paired `light` and `dark` paths and optional `alt` text. The same file types and size limits apply as for icons.

## Plugin icons

Set `icon` in `plugin.json` so the logo appears before installation and while the plugin is disabled. Use relative PNG, JPEG or WebP paths, up to 2 MiB per file. Choose one form.

| Artwork                                   | Example value for `icon`                                |
| ----------------------------------------- | ------------------------------------------------------- |
| One image for both themes                 | `"assets/icon.png"`                                     |
| One image with a solid background         | `{"src":"assets/icon.png","background":"#6366F1"}`      |
| Separate images for light and dark themes | `{"light":"assets/light.png","dark":"assets/dark.png"}` |
| Monochrome mark matching the text color   | `{"mask":"assets/mark.png"}`                            |

Use a transparent PNG or WebP for a mask. Its alpha channel defines the shape. Any object form accepts an optional `background` with one opaque `#RRGGBB` color or a pair such as `{"light":"#FFFFFF","dark":"#18181B"}`. With a background, the host adds padding and renders masks in black or white for contrast. Omit it for a transparent tile. The host handles sizing and corner rounding.

## JavaScript factory result

See [FrontendPlugin and component props](https://github.com/ChrisLally/t3code-plugins/blob/main/apps/web/src/plugins/types.ts) for the exact types. Only `id` is required.

| Field                                                                        | Behavior                                                                                                                                                            |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SettingsPanel`                                                              | Renders controls in the running plugin’s dialog. The host manages trust and removal.                                                                                |
| `Runtime`                                                                    | Mounts beside the router while enabled. Release subscriptions, timers and clients on unmount. Share state through a store because the runtime does not wrap the UI. |
| `contribute.sidebarFooter`, `projectSettings`, `projectMenu`, `toolsWrapper` | Arrays of `{ id, value }` entries. The value is a component. Wrappers render their children.                                                                        |
| `contribute.surface` | One React thread surface with a title and component. See [React thread surface](./plugins-javascript.md#react-thread-surface). |
| `contribute.toolsTabs`                                                       | Tabs with an ID, label, unique hash segment and component. See [JavaScript plugins](./plugins-javascript.md).                                                       |
| `contribute.appearanceToggles`                                               | Optional styles controlled by device-local switches.                                                                                                                |
| `replace.settingsAccount`, `accountDialog`, `toolsMcpPanel`                  | Exclusive replacements for stock controls, the dialog or the MCP panel.                                                                                             |

Additive entries compose in registration order. The host qualifies contribution IDs with the plugin ID. Each replacement has one owner. If another plugin already owns it, disable that plugin before enabling the new one.
