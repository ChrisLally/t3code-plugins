---
seo:
  description: "Set up the t3code-plugins SDK for React, TypeScript, and Vite. Preview a thread surface, build a plugin, and configure the Vite options."
---

# Plugin SDK

Use [`t3code-plugins-sdk` on npm](https://www.npmjs.com/package/t3code-plugins-sdk) to build JavaScript or React plugins with Vite. It includes TypeScript definitions and a standalone preview for React thread surfaces.

[HTML plugins](./plugins-html.md) and [plain JavaScript plugins](./plugins-javascript.md) can run without the SDK. To install the frontend itself, use [`t3code-plugins`](./plugins.md#install-the-frontend).

## Start with a template

Copy the [React surface starter](https://github.com/ChrisLally/t3code-plugin-catalog/tree/main/templates/react-surface) into your project. From the copied folder, run `pnpm install`, then `pnpm dev`. Open the URL printed in the terminal.

Run `pnpm build` to type-check and package the plugin. The starter uses Vite Plus and includes its own configuration. Skip to [Install the build](#install-the-build).

## Add the SDK to a Vite project

Use Node.js 22.14 or newer. In the plugin project, install the dependencies you need for a React preview.

```sh
pnpm add -D t3code-plugins-sdk vite @vitejs/plugin-react react react-dom
```

In `vite.config.ts`, point the SDK at your [plugin factory](./plugins-javascript.md#react-thread-surface). The entry must default-export an activation function.

```ts
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { t3Plugin } from "t3code-plugins-sdk/vite";

export default defineConfig({
  plugins: [react(), t3Plugin({ entry: "src/entry.tsx" })],
});
```

Set `hostModules: true` in the [manifest’s T3 extension](./plugins-api.md#package-files) when importing React or shared UI. The production build uses the running frontend’s copies of these modules.

### TypeScript

Import plugin types where you use them.

```ts
import type { FrontendPlugin, PluginSurfaceProps } from "t3code-plugins-sdk/types";
```

For [shared UI components](./plugins-ui.md#supported-ui-components), add this line to `src/env.d.ts` to declare the supported `~/components/ui/*` imports.

```ts
/// <reference types="t3code-plugins-sdk/host" />
```

## Preview and build

Run `pnpm exec vite` to preview a React thread surface. The preview has no Desktop session, workspace services, or host UI modules. If your entry depends on them, [use a preview entry with test data](./plugins-development.md#use-test-data).

Run `pnpm exec vite build` to bundle the production entry. Keep the JavaScript self-contained. Import CSS with `?inline` and apply it inside your plugin. The SDK rejects extra output assets.

## Install the build

The SDK builds `index.js`. The React starter includes `plugin.json`. If you started from your own project, [create the manifest](./plugins-api.md#package-files) in your plugin folder.

With the default build settings, your plugin folder should contain both files.

```text
plugin.json
com.christopherlally.t3code-plugins/index.js
```

In **Settings → Plugins → Install plugin**, choose **Environment** or **Local folder** and select the folder containing `plugin.json`. Review the package and test it in Desktop. For repeated edits, see [Development mode](./plugins-development.md#development-mode).

## Vite options

Pass these options to `t3Plugin()`. Paths are relative to the Vite project root.

| Option             | Default                                        | Purpose                                                                                                                    |
| ------------------ | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `entry`            | `src/entry.ts`                                 | Production plugin factory.                                                                                                 |
| `preview`          | Enabled unless `index.html` exists             | Set to `false` to disable the generated page, or supply the options below.                                                 |
| `preview.entry`    | Same as `entry`                                | Development-only factory inside the project.                                                                               |
| `preview.context`  | Sample surface props                           | Override fields such as `projectName` or `threadId`. Values are visible in the preview page.                               |
| `outFile`          | `com.christopherlally.t3code-plugins/index.js` | Where to write the bundle. Keep the required layout in the installable folder.                                             |
| `maxBytes`         | `2097152` (2 MiB)                              | Build size limit. Raising it does not change the frontend’s install limit.                                                 |
| `extraHostModules` | None                                           | Select additional host modules with a regular expression or an array of paths and patterns. A module map selects its keys. |
| `lazyHostImports`  | `false`                                        | Rewrite dynamic `import("~/…")` calls in `src/` to use the host’s module loaders.                                          |
| `licenseFile`      | None                                           | Append the project license and dependency notices to the bundle.                                                           |
| `noticesFile`      | `licenses.md`                                  | Name of the generated dependency notices asset when using `licenseFile`.                                                   |

The SDK forwards imports from `react`, `react/jsx-runtime` and top-level `~/components/ui/*` modules automatically. For other T3 modules, use `extraHostModules` (for example, `["~/hooks/useTheme"]`). Only match paths the frontend supplies. Leave plugin-local aliases and bundled packages out.

The SDK records the static imports that survive bundling at the top of the generated entry. Frontends with import checking report missing modules and named exports before activation. Namespace imports only check that the module exists. Lazy modules load when requested.

Check `plugin-host.json` in the target frontend build for available exports. Only the [documented UI subset](./plugins-ui.md#supported-ui-components) comes with SDK declarations. Other exports can change with upstream updates. The inventory replaces the SDK’s `supportedUiModules` list.

## Migrate from the combined package

Replace the `t3code-plugins` development dependency with `t3code-plugins-sdk`. Update the package name in imports and TypeScript references for `/vite`, `/types`, and `/host`. Keep the manifest key, output folder, and Desktop installation command unchanged.
