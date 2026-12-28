# Development and hot reload

Build compiled plugins in their own repository. For live editing, set `T3_PLUGIN_DIR` to the absolute path of a **trusted** directory containing plugin folders when starting the frontend.

```sh
T3_PLUGIN_DIR=/absolute/path/to/catalog/plugins pnpm run dev:web
```

Each development plugin needs a manifest, an installable `com.christopherlally.t3code-plugins/index.js` and a `src/entry.ts` default factory. Install it once through **Settings → Plugins → Install plugin → Browse**. The **Development** badge means the enabled plugin runs your current source with hot reload. Edits to that source leave the reviewed package unchanged. Set `VITE_PLUGIN_SOURCE=0` to test the saved copy. GitHub and Local folder installs always use their reviewed copies.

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
