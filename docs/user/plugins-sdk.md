---
seo:
  description: "Set up the t3code-plugins SDK for React, TypeScript, and Vite. Preview a thread surface, build a plugin, and configure the Vite options."
---

# Plugin SDK

Use [`t3code-plugins-sdk` on npm](https://www.npmjs.com/package/t3code-plugins-sdk) to build JavaScript or React plugins with Vite. It includes TypeScript definitions and a standalone preview for React thread surfaces.

[HTML plugins](./plugins-html.md) and [plain JavaScript plugins](./plugins-javascript.md) can run without the SDK. To install the frontend itself, use [`t3code-plugins`](./plugins.md#install-the-frontend).

## Start with a template

Use Node.js 26 and pnpm 12 for the starter. Copy the [React surface starter](https://github.com/ChrisLally/t3code-plugin-catalog/tree/main/templates/react-surface) into your project. From the copied folder, run `pnpm install`, then `pnpm dev`. Open the URL printed in the terminal.

Run `pnpm build` to type-check and package the plugin. The starter uses Vite Plus and includes its own configuration. Skip to [Install the build](#install-the-build).

## Add the SDK to a Vite project

Use Node.js 22.14 or newer. In the plugin project, install the dependencies you need for a React preview.

```sh
pnpm add -D t3code-plugins-sdk vite @vitejs/plugin-react react react-dom
```

In `vite.config.ts`, point the SDK at your [plugin factory](./plugins-javascript.md#views). The entry must default-export an activation function.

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

If your project lacks TypeScript or React declarations, install them with `pnpm add -D typescript @types/react @types/react-dom`. Import plugin types where you use them.

```ts
import type { FrontendPlugin, PluginViewProps } from "t3code-plugins-sdk/types";
```

For [shared UI components](./plugins-ui.md#supported-ui-components), add this line to `src/env.d.ts` to load the SDK’s `~/components/ui/*` declarations.

```ts
/// <reference types="t3code-plugins-sdk/host" />
```

The SDK includes a snapshot of every top-level production UI module, including experimental components. You don’t need a frontend checkout. Remove local declarations for those modules to avoid conflicts. The [UI reference](./plugins-ui.md#supported-ui-components) identifies the supported subset.

To check against unreleased source, install the frontend checkout’s workspace dependencies. In a separate plugin TypeScript config, replace the SDK host reference with a `paths` mapping from `~/*` to the checkout’s `apps/web/src/*` for direct source access. This also loads T3’s transitive types and may require its compiler settings. Keep the mapping out of Vite so the production bundle still uses the host.

## Preview and build

Run `pnpm exec vite` to preview a React view or [composer controls](./plugins-javascript.md#composer). The preview has no Desktop session, workspace services, or host UI modules. If your entry depends on them, [use a preview entry with test data](./plugins-development.md#use-test-data).

Plugins with `composerActions` or `composerBanners` can preview both together without declaring a view. Choose **Composer · Chat** for a saved thread or **Composer · Draft** for an unsent draft. Setting `preview.context` to `null` leaves only the draft option for the composer. Panels always have a chat in T3 Code, so without one the preview shows a message in their place. Switching modes clears the editor and attachments.

Type and select text to try your controls. The preview editor never sends messages. Its `attachFiles` lists file names locally and accepts any nonempty list while mounted. Verify upload limits, rich text and mobile layout in Desktop.

Run `pnpm exec vite build` to bundle the production entry. Keep the JavaScript self-contained. Import CSS with `?inline` and apply it inside your plugin. The SDK rejects extra output assets.

## Install the build

The SDK builds `index.js`. The React starter includes `plugin.json`. If you started from your own project, [create the manifest](./plugins-api.md#package-files) in your plugin folder.

With the default build settings, your plugin folder should contain both files.

```text
plugin.json
com.christopherlally.t3code-plugins/index.js
```

In **Settings → Plugins → Install plugin**, choose **Environment** or **Local folder** and select the folder containing `plugin.json`. Review the package and test it in Desktop. For repeated edits, see [Development mode](./plugins-development.md#development-mode).

## Check frontend compatibility

The frontend supplies the runtime modules. The SDK builds your plugin against import names. You can use new frontend exports without waiting for an SDK release.

1. Open `plugin-host.json` beside the target frontend’s `index.html`. For an installer-managed build, look in `~/.t3/frontends/t3code-plugins/current/` on the computer running Desktop. For a ZIP, use the extracted folder.
2. Find the exact path under `modules`. Check `exports` for the name and `loading` for `static` or `lazy`. The [documented UI exports](./plugins-ui.md#supported-ui-components) appear in `supportedUiExports`. The installed frontend may differ from your SDK snapshot. Imports outside the UI directory may need local declarations.
3. Build the plugin and test it in Desktop. If you support several frontend versions, check each target. A successful Vite preview only tests your preview entry.

The SDK records static imports that survive bundling in the first line of `index.js`. Frontends with import checking catch missing modules and named exports before activation. Prefer named imports. Namespace imports only check the module, and lazy imports resolve when used. Older bundles without this metadata skip the check. Changes to props, return values or behavior can still break a plugin.

If T3 renames an export, [check for a compatible update](./plugins-troubleshooting.md#missing-host-import). When maintaining the plugin, change the import and any affected calls, then rebuild and share the updated package.

## Vite options

Pass these options to `t3Plugin()`. Paths are relative to the Vite project root.

| Option             | Default                                        | Purpose                                                                                                                    |
| ------------------ | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `entry`            | `src/entry.ts`                                 | Production plugin factory.                                                                                                 |
| `preview`          | Enabled unless `index.html` exists             | Set to `false` to disable the generated page, or supply the options below.                                                 |
| `preview.entry`    | Same as `entry`                                | Development-only factory inside the project.                                                                               |
| `preview.context`  | Synthetic chat or `null`                       | Override fields such as `projectName` or `threadId`. Values are visible in the preview page.                               |
| `outFile`          | `com.christopherlally.t3code-plugins/index.js` | Where to write the bundle. Keep the required layout in the installable folder.                                             |
| `maxBytes`         | `2097152` (2 MiB)                              | Build size limit. Raising it does not change the frontend’s install limit.                                                 |
| `extraHostModules` | None                                           | Select additional host modules with a regular expression or an array of paths and patterns. A module map selects its keys. |
| `lazyHostImports`  | `false`                                        | Rewrite dynamic `import("~/…")` calls in `src/` to use the host’s module loaders.                                          |
| `licenseFile`      | None                                           | Append the project license and dependency notices to the bundle.                                                           |
| `noticesFile`      | `licenses.md`                                  | Name of the generated dependency notices asset when using `licenseFile`.                                                   |

The SDK forwards imports from `react`, `react/jsx-runtime` and top-level `~/components/ui/*` modules automatically. For other T3 modules, use `extraHostModules` (for example, `["~/hooks/useTheme"]`). Only match paths the frontend supplies. Leave plugin-local aliases and bundled packages out.

For example, to use the experimental `useTheme` hook on a frontend that lists it as static, add the module to your production build.

```ts
t3Plugin({
  entry: "src/entry.tsx",
  extraHostModules: ["~/hooks/useTheme"],
  preview: { entry: "src/preview.tsx" },
});
```

Import `{ useTheme }` from `"~/hooks/useTheme"` in the production entry. Keep the [preview entry](./plugins-development.md#use-test-data) independent of T3. Adding a path to `extraHostModules` only tells Vite where to resolve it. The frontend must already expose it.

## Migrate from the combined package

Replace the `t3code-plugins` development dependency with `t3code-plugins-sdk`. Update the package name in imports and TypeScript references for `/vite`, `/types`, and `/host`. Keep the manifest key, output folder, and Desktop installation command unchanged.
