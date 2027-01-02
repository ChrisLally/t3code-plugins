---
seo:
  description: "Preview a React plugin in T3 Browser, test changes from a source folder, and update a plugin with your coding agent."
---

# Development and updates

The development frontend uses the same plugin catalog and runs the same reviewed copies as the released frontend. To try an unpublished change, build the plugin in its own repository. Open **Settings → Plugins → Install plugin** and select **Environment** for a connected environment or **Local folder** for a folder on this device. Choose the folder containing `plugin.json`.

For automatic discovery in **Environment**, put your built plugin at `~/.t3/plugins/my-plugin/plugin.json` with its package files alongside it. You can also link an existing plugin or catalog directory into `~/.t3/plugins/` on the environment. For example, on Linux or macOS run

```sh
mkdir -p ~/.t3/plugins
ln -s /absolute/path/to/catalog ~/.t3/plugins/community
```

Keep the link in place for updates. The installer checks immediate subfolders for a plugin or a catalog with `marketplace.json`. A `marketplace.json` directly in `~/.t3/plugins/` takes precedence over scanning subfolders.

After editing the source, rebuild if needed. In **Settings → Plugins**, open the plugin and use the [update button](./plugins-install.md#update-or-remove) beside its switch to review the new package. Reload the frontend when prompted to switch to a new JavaScript revision.

## Preview a React surface in T3 Browser

For JavaScript plugins with React views or [composer controls](./plugins-sdk.md#preview-and-build), run Vite in the plugin project. You can edit the surface without installing it or reloading Desktop. The preview uses your own code and dependencies. It has a separate React state and no T3 session.

[Set up the Plugin SDK](./plugins-sdk.md) first. Run `pnpm exec vite`, or `pnpm dev` if your dev script runs Vite. Open the reported port in T3 Browser on the environment running Vite. Ask your agent to inspect the preview, try interactions and recheck after edits. Keep the surface component in its own file for Fast Refresh. Some edits reload the preview page.

The generated page fills the viewport. Your own `index.html` takes precedence. Set `preview: false` to disable the generated page. The surface starts active with preview IDs, project name **Preview** and no workspace path.

The generated preview uses T3’s standard HTML preview colors, font stacks and radius. It follows the browser’s color preference. Open `/?theme=light` or `/?theme=dark` to check contrast, or `/?theme=system` to follow the browser again. Add `&frame=panel` to include a right-panel tab strip, or `&frame=sidebar` (with an optional `&width=480`) to preview and screenshot the surface inside a simulated right sidebar beside a thread. Use [semantic CSS variables](./plugins-ui.md) such as `--background`, `--foreground` and `--primary`. Check custom themes and installed fonts in Desktop.

### Use test data

If your production entry imports T3-only modules, create a separate factory that imports the same view with local data, styles and providers. Select it in the plugin options.

```ts
t3Plugin({
  entry: "src/entry.tsx",
  preview: {
    entry: "src/preview.tsx",
    context: { projectName: "Sample course", threadId: "lesson-1" },
  },
});
```

Both entries must default-export a [plugin factory](./plugins-javascript.md#views). Select a view and container from the preview menu when there are several choices. Set `preview.context` to `null` to try a dialog without a chat. The preview supplies no T3 UI modules, custom client theme, runtime or workspace services. Keep credentials and private data out of fixtures. Plugin code can still make real network requests.

Use `pnpm exec vite build` to package the production entry. Install that build to verify T3 styling, permissions and real workspace behavior.

### Capture screenshots

To create preview images for the catalog and plugin overview, start the Vite preview and open the framed URLs in T3 Browser (or another browser) at a 16:10 viewport such as `960×600`.

- `/?theme=dark&frame=sidebar` and `/?theme=light&frame=sidebar` show the surface inside a simulated right sidebar beside a thread. Append `&width=480` (280–1200) to adjust the right-panel width.
- `/?theme=dark&frame=panel` and `/?theme=light&frame=panel` show only the right-panel tab strip above the surface.

Save the PNG or WebP files under `com.christopherlally.t3code-plugins/` and declare them in [`plugin.json`](./plugins-api.md#package-files):

```json
"screenshots": [
  {
    "light": "com.christopherlally.t3code-plugins/screenshots/preview-light.png",
    "dark": "com.christopherlally.t3code-plugins/screenshots/preview-dark.png",
    "alt": "Surface preview beside a thread"
  }
]
```

#### Toasts, settings and other UI

The preview renders React views. For a plugin that adds a toast, Settings control or header item, point `preview.entry` at a separate sample file:

```ts
t3Plugin({ entry: "src/entry.tsx", preview: { entry: "src/preview.tsx" } });
```

Export a factory from that file whose `contribute.views[0].Component` draws the UI where it appears in T3 Code. Reuse your plugin’s own components where they don’t need T3 modules. Leave out `frame` unless the UI belongs in the right panel. The sample file stays out of your production build.

- Keep labels and wording identical to the real plugin.
- Use made-up names, files and `example.com` addresses. Start the alt text with “Sample” so people know it isn’t live data.
- Capture both themes at the same size.

You can also capture the installed plugin in Desktop. Check the image for private project names, conversations and account details before sharing it.

## Development mode

Run any installed plugin from a folder you're working in, including plugins from a catalog and Plugin Manager itself. You don't need to publish, commit or change the version.

1. Open **Settings → Plugins**, select the plugin and open **Settings**.
2. Turn on **Development mode** and choose a connected environment. The frontend looks for the plugin in that environment's T3 projects, your saved catalogs and `~/.t3/plugins`. You can also browse to the folder.
3. Review the changes and choose **Trust and start**.

Keep editing the original folder. Checks read built files, so rebuild compiled plugins there. The client checks when you start, return to the window, reconnect to the environment or complete an agent run in the relevant project. If the folder has no matching T3 project, any completed run on that environment can trigger a check. There is no polling. If a background build finishes later, choose **Check for changes**.

- **HTML** updates apply automatically and reset page state. Anyone who can write to the folder can change the running page. A change to the format or requested API origins requires review.
- **JavaScript** stays on the running revision until you choose **Update and reload**. Choose **View changes** to inspect the diff first. A change to the plugin format, host module access or declared `uses` requires review.

The development copy runs over your installation without changing it. Turn off development mode to return to the original, with its earlier on or off state. Catalog updates and client-only edits are unavailable until then. Checks pause while the plugin is disabled or disconnected.

### Plugin Manager

If a Plugin Manager build fails, the original runs instead. If a build stops responding while it starts or opens in Settings, quit and reopen Desktop to return to the original. **Settings → Plugins** shows the error and **Turn off development mode**. Fix and rebuild the folder to try again. A build can only use host imports that the built-in Plugin Manager already uses. Adding one needs a frontend release. New Tailwind classes may also be unstyled until then. Plugin Manager development is unavailable if your organization turned off updates.

When you run the frontend from source, set `VITE_PLUGINS_RELEASE` to the release you are testing. Plugin Manager builds need it to check compatibility.

## Checkout installations

Building the frontend requires the [plugin catalog checkout](https://github.com/ChrisLally/t3code-plugins#try-the-github-checkout) for the bundled Plugin Manager. If it is outside the default sibling directory, set `T3_PLUGIN_CATALOG` to its absolute path.

Set `VITE_PLUGINS_RELEASE` to the frontend release you are testing in the shell used to install and run local builds. The installer rejects an unknown version.

For a checkout-wide install, use `plugins install` with local directories or GitHub URLs. The commands below run from the repository root. Relative paths resolve from `apps/web`. Neither sample needs a build.

```sh
pnpm --dir apps/web run plugins install https://github.com/ChrisLally/t3code-plugin-catalog counter
pnpm --dir apps/web run plugins install https://github.com/ChrisLally/t3code-plugin-catalog github-dashboard
```

You can also select a local catalog entry with `pnpm --dir apps/web run plugins install /absolute/path/to/t3code-plugin-catalog counter`.

In **Settings → Plugins**, refresh and switch on the sample. Check its source, revision and requested API origins before choosing **Trust and enable**. Only enable authors you trust. The sandbox restricts access to the host and common network requests. WebRTC may still connect beyond the listed APIs.

Run `pnpm --dir apps/web run plugins install /absolute/path/to/my-dashboard` on the computer serving the frontend. Install again after editing either file. Approval follows the file contents, so even an edit with the same version needs review. To uninstall, run `pnpm --dir apps/web run plugins remove my-dashboard` and refresh. This keeps your source files.

```sh
# Repository root
pnpm --dir apps/web run plugins install https://github.com/OWNER/REPO
# Folder
pnpm --dir apps/web run plugins install https://github.com/OWNER/REPO/tree/main/my-dashboard
# Catalog entry named my-dashboard in the repository root
pnpm --dir apps/web run plugins install https://github.com/OWNER/REPO my-dashboard
```

For checkout plugins, **Customize**, **Update** and **Uninstall** open an unsent agent draft for your review. Adding a local T3 project is optional for running plugins. Opening a local draft requires a connected, writable checkout and adds it as a project if needed. When working remotely, copy the task to the agent that can actually edit those files. Refresh after the agent finishes.

The installer reuses a checkout for each repository. If entries share a checkout or you have local edits, review changes before reinstalling each affected directory.

## Update with an agent

**Check only**

> Fetch the configured tracking branch for this checkout. Report incoming changes, local commits, edits and plugin customizations. Do not change my files or rebuild.

**Apply an update**

> Follow AGENTS.md to update the current checkout in place, preserve custom plugins, rebuild and report what changed. Stop for review if histories diverge or local edits need merging.

Keep the checkout, including `apps/web/.plugins/`. The generated `apps/web/dist/` is disposable. See [agent instructions](https://github.com/ChrisLally/t3code-plugins/blob/main/AGENTS.md) for source formats, Git updates and recovery.
