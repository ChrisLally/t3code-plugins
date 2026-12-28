# Development and updates

The development frontend uses the same plugin catalog and runs the same reviewed copies as the released frontend. To try an unpublished change, build the plugin in its own repository. Open **Settings → Plugins → Install plugin** and select **Environment** for a connected environment or **Local folder** for a folder on this device. Choose the folder containing `plugin.json`.

After editing the source, rebuild if needed. In **Settings → Plugins**, use the [update button](./plugins-install.md#update-or-remove) beside the plugin’s switch to review the new package. Reload the frontend when prompted to switch to a new JavaScript revision.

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
