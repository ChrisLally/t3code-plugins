# Plugins for T3 Code Desktop

This custom frontend adds plugin support to stock T3 Code Desktop. Choose which plugins to install on each client. No server changes or plugin accounts are required.

## Try the GitHub checkout

Use a checkout on the computer running T3 Desktop. You need Git and the Node and pnpm versions in [package.json](package.json).

Ask an agent with access to that computer:

> Clone this repository at the branch I selected. Follow its README and AGENTS.md to build the custom frontend. Give me the absolute build folder path and activation instructions. Leave my T3 settings alone.

From the checkout root:

```sh
pnpm install --frozen-lockfile
pnpm --dir apps/web run build
```

1. In **View → Use Custom Frontend…**, select this checkout’s `apps/web/dist` folder. Choose **Trust and Use** only if you trust the checkout.
2. Open **Settings → Plugins → Install plugin** and select a plugin. Review the package and choose **Install plugin**. Save unfinished work and use **Reload frontend** when prompted.
3. To return to stock T3, choose **View → Restore Bundled Frontend**. This does not uninstall plugins or sign you out.

JavaScript plugins run with the frontend’s privileges, including access to connected environments, conversations and commands. Review each changed build before enabling it. Settings and the CLI calculate the same revision for the same package. It covers the manifest, entry file, README, declared icons and screenshots, plus any extra files in a checkout build. It does not identify the author.

## Install a plugin in Settings

Open **Settings → Plugins → Install plugin**. Use **Browse** to load the [plugin catalog](https://github.com/ChrisLally/t3code-plugin-catalog) from GitHub and see local development plugins, **GitHub** to inspect a public repository, folder or marketplace URL, or **Local folder** to pick a directory on this device.

Review the screenshots, `README.md`, syntax-highlighted source files, revision and access before confirming trust and choosing **Install plugin**. Installation enables the reviewed copy on this client. Enabling, disabling and removing a plugin take effect immediately. Replacing already loaded JavaScript requires a frontend reload. GitHub sources are pinned to the displayed commit. The installer reads `plugin.json` and one self-contained entry file (`index.js` up to 2 MiB or `index.html` up to 1 MiB), plus an optional `README.md`, an optional icon and up to six relative PNG, JPEG or WebP screenshots declared in `plugin.json` (each entry uses either `src` or `light`/`dark` paths with optional `alt`, up to 2 MiB per image; paired `light` and `dark` screenshots follow the active theme with a Light/Dark toggle). For JavaScript, export a named `export default function activate({ React })` factory. Use the checkout workflow for multi-file builds.

The same Overview appears during installation, review and after installation. Expand **Installation details** at the bottom of an installed plugin’s Overview to check its source and revision. Use **Source** to search files by path and preview them without running the plugin. Use the pencil to edit an installed copy, then review and approve the changes. This leaves the original GitHub repository or folder untouched. The editor button opens the original file when a connected T3 environment can verify the source, manifest and selected text file. In development, Source automatically finds the connected environment serving the checkout. Edit files inline or open them in your preferred editor without adding a T3 project. Set `title`, `author`, `description`, `version` and `icon` in `plugin.json` to introduce your plugin. Use `README.md` for getting started and usage instructions. See the [Project Notes example](https://github.com/ChrisLally/t3code-plugin-catalog/tree/main/plugins/project-notes/).

### Plugin icons

Set `icon` in `plugin.json` so the logo appears before installation and while the plugin is disabled. Use relative PNG, JPEG or WebP paths, up to 2 MiB per file. Choose one form.

| Artwork                                   | Example value for `icon`                                |
| ----------------------------------------- | ------------------------------------------------------- |
| One image for both themes                 | `"assets/icon.png"`                                     |
| One image with a solid background         | `{"src":"assets/icon.png","background":"#6366F1"}`      |
| Separate images for light and dark themes | `{"light":"assets/light.png","dark":"assets/dark.png"}` |
| Monochrome mark matching the text color   | `{"mask":"assets/mark.png"}`                            |

Use a transparent PNG or WebP for a mask. Its alpha channel defines the shape. Any object form accepts an optional `background` with one opaque `#RRGGBB` color or a pair such as `{"light":"#FFFFFF","dark":"#18181B"}`. With a background, the host adds padding and renders masks in black or white for contrast. Omit it for a transparent tile. The host handles sizing and corner rounding.

The client saves the reviewed copy and its update source in this browser or Desktop profile for this frontend installation. Clearing site data removes it. Open an installed plugin and select **Settings** to check for updates (GitHub installs check the selected branch and local folders prompt you to select the folder again), inspect the file diff, and apply updates explicitly — or choose **Uninstall plugin** to remove the stored copy without deleting source files. If a checkout already supplies the same ID, manage that plugin in the checkout.

## Live development

Build compiled plugins in their own repository. For live editing, set `T3_PLUGIN_DIR` to the absolute path of a **trusted** directory containing plugin folders when starting the frontend.

```sh
T3_PLUGIN_DIR=/absolute/path/to/catalog/plugins pnpm run dev:web
```

Each development plugin needs a manifest, an installable `index.js` and a `src/entry.ts` default factory. Install it once through **Settings → Plugins → Install plugin → Browse**. The **Development** badge means the enabled plugin runs your current source with hot reload. Edits to that source leave the reviewed package unchanged. Set `VITE_PLUGIN_SOURCE=0` to test the saved copy. GitHub and Local folder installs always use their reviewed copies.

Use the factory’s `React` argument if your plugin only needs React. For shared components, set `"hostModules": true` in `plugin.json` and use the [exports listed by the host](apps/web/vite/pluginRuntime.ts). Include plugin-specific styles in your package.

- **Supported UI** includes the listed exports under `~/components/ui/`. Set up your build to read them from `globalThis.__t3PluginHost` before using them. For example, `globalThis.__t3PluginHost["~/components/ui/button"].Button` uses the host’s button.
- **Build-specific imports** include T3 stores, settings panels, session hooks and other modules outside that UI directory. These can change with upstream updates. Test plugins using them against the target frontend build. Adding an export requires rebuilding the host.

## HTML surfaces

For a checkout-wide install, use `plugins install` with local directories or GitHub URLs. The commands below run from the repository root. Relative paths resolve from `apps/web`. Neither sample needs a build.

```sh
pnpm --dir apps/web run plugins install https://github.com/ChrisLally/t3code-plugin-catalog counter
pnpm --dir apps/web run plugins install https://github.com/ChrisLally/t3code-plugin-catalog github-dashboard
```

You can also select a local catalog entry with `pnpm --dir apps/web run plugins install /absolute/path/to/t3code-plugin-catalog counter`.

In **Settings → Plugins**, refresh and switch on the sample. Check its source, revision and requested API origins before choosing **Trust and enable**. Only enable authors you trust. The sandbox restricts access to the host and common network requests. WebRTC may still connect beyond the listed APIs.

Open a thread’s right panel and pick **Counter** or **GitHub** from **Open a surface** or **+**. Switching tabs keeps the page mounted. Closing it clears the page state. Reinstall edits and refresh to review the new revision. Disabling or replacing a page closes its tabs.

To write a surface, copy [Counter](https://github.com/ChrisLally/t3code-plugin-catalog/blob/main/plugins/counter/plugin.json) and its [self-contained page](https://github.com/ChrisLally/t3code-plugin-catalog/blob/main/plugins/counter/index.html). Give the manifest a unique lowercase hyphenated ID and a title. Keep scripts and styles inline. The host sets the color scheme and CSS variables such as `--background` and `--foreground`. Omit `connect` to block fetch and WebSocket requests. The only reviewed API origin is `https://api.github.com`, as shown in the [GitHub manifest](https://github.com/ChrisLally/t3code-plugin-catalog/blob/main/plugins/github-dashboard/plugin.json). Use public data, omit credentials and reject redirects.

### Install your own HTML surface

Put exactly two files in the plugin directory. Use this `plugin.json` alongside a self-contained `index.html`.

```json
{
  "format": "html",
  "id": "my-dashboard",
  "title": "My dashboard",
  "apiVersion": 1
}
```

Run `pnpm --dir apps/web run plugins install /absolute/path/to/my-dashboard` on the computer serving the frontend. Install again after editing either file. Approval follows the file contents, so even an edit with the same version needs review. To uninstall, run `pnpm --dir apps/web run plugins remove my-dashboard` and refresh. This keeps your source files.

For GitHub distribution, put both files in the repository root or a folder on a branch with no slash in its name. To offer several plugins together, add a [marketplace.json](https://github.com/ChrisLally/t3code-plugin-catalog/blob/main/marketplace.json) with a local directory for each entry. Choose one install method per plugin. Replace the example repository and paths with your own.

```sh
# Repository root
pnpm --dir apps/web run plugins install https://github.com/OWNER/REPO
# Folder
pnpm --dir apps/web run plugins install https://github.com/OWNER/REPO/tree/main/my-dashboard
# Catalog entry named my-dashboard in the repository root
pnpm --dir apps/web run plugins install https://github.com/OWNER/REPO my-dashboard
```

The installer reuses a checkout for each repository. If several entries share one checkout or you have local edits, ask an agent to review updates and reinstall each changed directory. The installer serves HTML as `page.txt`. Open it from a thread after approval. Keep secrets out of both files.

## Appearance toggles

A JavaScript plugin can contribute `appearanceToggles` with an `id`, `title`, `description`, optional `searchTerms`, a `layout` key and a `css` string. The host shows the same switch in Appearance and plugin settings. It applies the stylesheet only while the plugin and switch are enabled. The saved preference belongs to the installation, plugin ID and toggle ID.

Use the same layout key for mutually exclusive changes. Two enabled plugins cannot claim the same key. CSS applies to the whole document, so scope selectors narrowly. [Interface Extras](https://github.com/ChrisLally/t3code-plugin-catalog/blob/main/plugins/interface-extras/index.js) targets `[data-slot="settings-sidebar-search"]` when the search field is visible.

## Interface Extras

[Interface Extras](https://github.com/ChrisLally/t3code-plugin-catalog) is a community plugin maintained by ChrisLally. It adds **Keep settings search visible** under **Settings → Appearance → Interface**. The switch starts off. Search Settings for `sticky` to find it.

Choose **Settings → Plugins → Install plugin → Browse → Interface Extras**. Browse loads the catalog and visible icons. Selecting an entry fetches the package at the same commit. To browse the personal catalog directly, enter `https://github.com/ChrisLally/t3code-plugin-catalog` in the installer. You can also select the personal repository’s root with **Local folder** to browse its catalog.

For a checkout-wide install, run this command from the frontend repository root and refresh **Settings → Plugins**.

```sh
pnpm --dir apps/web run plugins install https://github.com/ChrisLally/t3code-plugin-catalog interface-extras
```

## Try a drop-in without a host rebuild

```sh
pnpm --dir apps/web run plugins install https://github.com/ChrisLally/t3code-plugin-catalog project-notes
```

In **Settings → Plugins**, click **Refresh**, then enable **project-notes**. Open **Settings → Tools → Notes**. Its scratch text lasts only while the tab stays mounted. Remove the sample with `pnpm --dir apps/web run plugins remove project-notes` and refresh.

For checkout plugins, **Customize**, **Update** and **Uninstall** prepare an agent task for your review. Adding a local T3 project is optional for running plugins. Opening a local agent draft requires a connected, writable checkout. When working remotely, copy the task to the agent that can actually edit those files. Refresh after the agent finishes. A plugin can export a `Runtime` component on its plugin object for shared subscriptions. It mounts beside the router while enabled and should release resources on unmount.

## Update with an agent

**Check only**

> Fetch the configured tracking branch for this checkout. Report incoming changes, local commits, edits and plugin customizations. Do not change my files or rebuild.

**Apply an update**

> Follow AGENTS.md to update the current checkout in place, preserve custom plugins, rebuild and report what changed. Stop for review if histories diverge or local edits need merging.

Keep the checkout, including `apps/web/.plugins/`. The generated `apps/web/dist/` is disposable. See [agent instructions](AGENTS.md) for source formats, Git updates and recovery.

---

<p align="center">
  <a href="https://t3.codes">
    <img src="./assets/prod/t3-black-web-icon-192x192.png" width="80" height="80" alt="T3 Code logo" />
  </a>
</p>

<h1 align="center">T3 Code</h1>

<p align="center">The open-source control plane for coding agents.</p>

<p align="center">
  <a href="https://t3.codes/download"><strong>Download</strong></a> ·
  <a href="https://apps.apple.com/us/app/t3-code-remote-claude-more/id6787819824">iOS</a> ·
  <a href="https://play.google.com/store/apps/details?id=com.t3tools.t3code">Android</a> ·
  <a href="https://app.t3.codes">Web</a> ·
  <a href="./docs/README.md">Docs</a> ·
  <a href="https://discord.gg/jn4EGJjrvv">Discord</a>
</p>

<p align="center">
  <a href="https://t3.codes">
    <img src="./.github/readme/hero.webp" width="100%" alt="T3 Code on desktop with a finished Claude thread, next to the phone app asking to approve a command from Codex" />
  </a>
</p>

T3 Code runs the coding agents on your machine and gives them one fast interface. Start a thread at your desk, then approve the next step from your phone.

It works with Claude Code, Codex, OpenCode, Grok Build, Antigravity, Kiro, Pi, Muse Code, fx, GitHub Copilot, and any [ACP](./docs/user/providers-acp.md) agent. If an agent is set up on your computer, T3 Code can control it.

## What you get

- **Your subscriptions.** T3 Code does not resell tokens. It drives the agents you are already signed in to.
- **Every agent in one place.** Change models in the middle of a thread. Let Claude hand a task to Codex.
- **Desktop, web, and phone.** One server, and every client shows the same threads. There are apps for iOS and Android.
- **Remote ready.** Run agents on any machine. Connect over your local network, Tailscale, or [T3 Connect](./docs/user/remote-access.md).
- **Git built in.** Each thread can work in its own worktree. Review the diff, then commit, push, and open a pull request with one button.
- **Fast.** Performance is a feature here. We measure it, and we treat a dropped frame as a bug.
- **Open.** Source code is MIT licensed. If you don't like something, fork it under your own branding (see [Trademarks and forks](#trademarks-and-forks)).

## Install

### Desktop app

[Download T3 Code](https://t3.codes/download) for macOS, Windows, or Linux. You can also use a package manager:

| Platform       | Command                                                              |
| -------------- | -------------------------------------------------------------------- |
| macOS          | `brew install --cask t3-code`                                        |
| Windows        | `winget install T3Tools.T3Code` or `scoop install extras/t3code`     |
| Arch Linux     | `yay -S t3code-bin`                                                  |
| Nix            | `nix profile add github:NixOS/nixpkgs/nixos-unstable#t3code`         |
| Debian, Ubuntu | `.deb` from [Releases](https://github.com/pingdotgg/t3code/releases) |

If you haven't added the Extras bucket, run `scoop bucket add extras` before installing with Scoop.

### Command line

This installs the `t3` command. Run `t3` to start the server and open the web app.

```bash
curl -fsSL https://t3.codes/install.sh | sh
```

On Windows, in PowerShell:

```powershell
irm https://t3.codes/install.ps1 | iex
```

To try it once without an install, run `npx t3@latest`.

### Phone

Get the app from the [App Store](https://apps.apple.com/us/app/t3-code-remote-claude-more/id6787819824) or [Google Play](https://play.google.com/store/apps/details?id=com.t3tools.t3code). Then follow [remote access](./docs/user/remote-access.md) to connect it to your computer.

### Sign in to an agent

T3 Code needs one agent that is installed and signed in. For example, install [Claude Code](https://claude.com/product/claude-code) and run `claude auth login`, or install [Codex CLI](https://developers.openai.com/codex/cli) and run `codex login`.

[Provider setup](./docs/user/install.md#providers) has the steps for each agent. [Install T3 Code](./docs/user/install.md) covers nightly builds, AppImage, WSL, and NixOS.

## "Wait, what are you selling me?"

Nothing. We built T3 Code because we wanted the best possible development experience with agents. We were inspired by existing solutions like the Codex desktop app, Conductor, Claude Desktop and Cursor Glass, but none met our bar.

We wanted something performant, remote-ready, and truly open. If we ever go the wrong direction, we want you to have everything you need to fork the source code and build the tool that you want, under your own name and branding.

## Documentation

- [Install and first run](./docs/user/install.md)
- [Remote access from a phone or another machine](./docs/user/remote-access.md)
- [Permission modes](./docs/user/permission-modes.md)
- [Source control](./docs/user/source-control.md)
- [Connect outside agents over MCP](./docs/user/outside-agents.md)
- [FAQ](./docs/user/faq.md)

[All docs](./docs/README.md) has the full list.

## Contributing

We have limited review capacity. Small, focused fixes are the most likely to be merged. Features need an approved discussion first.

- Read [CONTRIBUTING.md](./CONTRIBUTING.md) before you report a bug or open a pull request.
- Put feature requests in [Ideas](https://github.com/pingdotgg/t3code/discussions/categories/ideas).
- Build from source with the [development runbook](./docs/operations/00_development.md#first-checkout). The [architecture overview](./docs/internals/01_architecture.md) explains how it works.
- Get help in [Discord](https://discord.gg/jn4EGJjrvv).

## License

The source code in this repository is licensed under the [MIT License](./LICENSE).

## Trademarks and forks

The MIT license applies **only to the source code**. It does not grant any rights to T3 Tools, Inc.'s trademarks, branding, or trade dress, including the **T3 Code** name, wordmark, logos, and application icons.

If you fork, redistribute, or build on T3 Code's source code:

- **Use your own branding.** Replace the T3 Code name, wordmark, logos, and application icons in any public fork, redistributed build, website, package, or app store listing.
- **Be explicitly clear that your project is unofficial.** Do not use the T3 Code name, wordmark, logo, or branding in your own projects without making it unmistakably clear that your project is unofficial and not affiliated with or endorsed by T3 Tools, Inc.

Using our name, wordmark, logo, or branding in a way that suggests official status or affiliation is trademark infringement and unlawful. **Any project indicating or implying that it is an official version of T3 Code when it is not will be pursued to the full extent of the law.**

See [TRADEMARK.md](./TRADEMARK.md) for the full trademark and branding policy.
