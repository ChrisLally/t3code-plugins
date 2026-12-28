# Development and updates

The development frontend uses the same plugin catalog and runs the same reviewed copies as the released frontend. To try an unpublished change, build the plugin in its own repository. Open **Settings → Plugins → Install plugin** and select **Environment** for a connected environment or **Local folder** for a folder on this device. Choose the folder containing `plugin.json`.

After editing the source, rebuild if needed. In **Settings → Plugins**, use the [update button](./plugins-install.md#update-or-remove) beside the plugin’s switch to review the new package. Reload the frontend when prompted to switch to a new JavaScript revision.

## Development mode

Install through **Environment** on a connected local computer or VM. Open **Settings → Plugins**, select the installed plugin, open **Settings** and turn on **Development mode**. This is optional and off by default. A catalog is optional too.

Keep editing the original folder. Rebuild compiled plugins there. The client checks the package when you enable the mode, return to the window, reconnect to the environment or complete an agent run in the relevant project. If the folder has no matching T3 project, any completed run on that environment can trigger a check. There is no polling. If a background build finishes later, use the manual update button.

- **HTML** requires explicit trust in the source folder. Anyone who can write there can change the running page. Updates reset page state. A change to the format or requested API origins requires review.
- **JavaScript** stays on the running revision until you act. Choose **View changes** to inspect the diff. If you trust the build, save your work and choose **Update and reload** to replace the installed copy and reload the frontend. Changes to host module access require review.

Checks pause while the plugin is disabled or disconnected. If the package fails inspection, fix the files and check again. Turning off development mode keeps the installed copy. Changing the source, accepting new permissions, or applying a client-only edit clears development mode. Use a manual update to return an edited copy to the source version before enabling it again.

## Checkout installations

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

For checkout plugins, **Customize**, **Update** and **Uninstall** prepare an agent task for your review. Adding a local T3 project is optional for running plugins. Opening a local agent draft requires a connected, writable checkout. When working remotely, copy the task to the agent that can actually edit those files. Refresh after the agent finishes.

The installer reuses a checkout for each repository. If entries share a checkout or you have local edits, review changes before reinstalling each affected directory.

## Update with an agent

**Check only**

> Fetch the configured tracking branch for this checkout. Report incoming changes, local commits, edits and plugin customizations. Do not change my files or rebuild.

**Apply an update**

> Follow AGENTS.md to update the current checkout in place, preserve custom plugins, rebuild and report what changed. Stop for review if histories diverge or local edits need merging.

Keep the checkout, including `apps/web/.plugins/`. The generated `apps/web/dist/` is disposable. See [agent instructions](https://github.com/ChrisLally/t3code-plugins/blob/main/AGENTS.md) for source formats, Git updates and recovery.
