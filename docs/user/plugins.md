# Plugins overview

Plugins add features to the [community frontend for T3 Code Desktop](https://github.com/ChrisLally/t3code-plugins). Stock Desktop can load this frontend through **View → Use Custom Frontend…**. The bundled frontend does not include these plugin controls. Your T3 server and agents stay the same.

## Install the frontend

On the computer running Desktop, open a terminal with Node.js 22.14 or newer. On Windows use PowerShell outside WSL.

```sh
npx t3code-plugins@latest
```

If npm asks to install the package, check that it lists `t3code-plugins` and proceed only if you trust it. When the installer opens, review the GitHub source, frontend version, download size and destination. Confirm to download and verify the build. The installer reads Desktop’s saved selection. If it can’t confirm that this folder is selected, it prints the path and offers to copy it to your clipboard. Save unfinished work, open **View → Use Custom Frontend…**, paste the printed path and choose **Trust and Use**. The installer keeps the active build in `~/.t3/frontends/t3code-plugins/current`.

### Install from a ZIP without Node.js

1. [Download t3code-plugins.zip](https://github.com/ChrisLally/t3code-plugins/releases/latest/download/t3code-plugins.zip) on the computer running T3 Code Desktop. Choose the named ZIP under [release assets](https://github.com/ChrisLally/t3code-plugins/releases). GitHub’s source archives require a build.
2. Extract the archive and move the `t3code-plugins` folder somewhere permanent. Keep all its files together.
3. Save unfinished work. In **View → Use Custom Frontend…**, select the folder containing `index.html`. Choose **Trust and Use** only if you trust the release. The window reloads.

For a development checkout, [build from source](https://github.com/ChrisLally/t3code-plugins#try-the-github-checkout). Checkout builds and releases have separate plugin installations.

## Update the frontend

Open **Settings → About** and look for **Frontend ([ChrisLally/t3code-plugins](https://github.com/ChrisLally/t3code-plugins))**. Release builds check GitHub shortly after startup and hourly while running. When an update is available, choose **Update** in that row or use the existing sidebar update button.

When several updates are available, the sidebar opens **Update Everything**. Check that the dialog includes the plugins frontend and save your work before confirming. On a managed installation with a verified local terminal, the window reloads into the new frontend before Desktop restarts. Choosing **Later** during the countdown postpones both. If only servers or providers also need updates, expect a window reload without a Desktop restart.

If the dialog says to update the frontend separately, finish T3 Code’s updates first, then use **Settings → About**. If the window reloads but Desktop doesn’t restart, check both versions in About and use the sidebar to finish any remaining update.

When only the frontend needs updating, hover over the sidebar button or focus it with the keyboard to preview changes when available. Follow a release link for the full notes on GitHub.

For an installer-managed frontend with a verified local terminal, **Update** opens a confirmation with the target version and release notes. Save your work before confirming. Confirmation authorizes Desktop to run the latest npm installer without further prompts. Cancelling leaves your installation unchanged. You can follow progress in About. The terminal opens if the installer needs attention. Desktop may reload when the update finishes. If no native local terminal is available, copy the command and run it on the computer running Desktop. Use PowerShell outside WSL on Windows. ZIP installations offer a download instead.

Check the running version in About after Desktop reloads. If it hasn’t reloaded, reload the window. Older builds without this row need one manual update. Source builds use Git and a rebuild, and development servers skip release checks.

For an installer-managed frontend, save your work and run `npx t3code-plugins@latest` again. Desktop may reload after the update. To restore the previous build, run `npx t3code-plugins@latest --rollback` and confirm. The command gets the installer from npm and checks GitHub Releases for the latest frontend. They ship independently, so their version numbers can differ.

If you previously selected an extracted ZIP or an older installation folder, the installer leaves it in place. Select the new folder once in **View → Use Custom Frontend…** to switch to managed updates.

### Update a ZIP installation

Check `VERSION.txt` in the extracted folder for the frontend version. The frontend version includes a UTC date and a release number that continues across dates. T3 Code Desktop and the npm installer have their own versions.

Download the latest ZIP and extract it separately. Quit Desktop, move the old folder aside and put the new folder at the **same path**. Check that `index.html` sits directly inside that folder. Reopen Desktop. Keeping the same path and Desktop profile lets the new release find your Settings plugins. Update those [separately](./plugins-install.md#update-or-remove).

If the update fails, quit Desktop and put the previous folder back, or choose **View → Restore Bundled Frontend**. T3’s own updater manages the desktop application separately.

## Verify the ZIP

Cloudflare Workers Builds packages the frontend and publishes it to [GitHub Releases](https://github.com/ChrisLally/t3code-plugins/releases). Download [the SHA-256 checksum](https://github.com/ChrisLally/t3code-plugins/releases/latest/download/t3code-plugins.zip.sha256) alongside the ZIP from the same release. In the download folder, run the command for your system.

- macOS: `shasum -a 256 -c t3code-plugins.zip.sha256`
- Linux: `sha256sum -c t3code-plugins.zip.sha256`
- Windows PowerShell: `Get-FileHash .\t3code-plugins.zip -Algorithm SHA256` and compare the hash with the checksum file.

Discard the ZIP if the values differ. A matching checksum detects corruption. It does not establish who published the files.

## Try a plugin

1. Open **Settings → Plugins → Install plugin → Browse**. Select **Counter**, review its files and access, then install it if you trust it.
2. In a thread, open the right panel and choose **Open a surface** or **+**, then **Counter**. Increment the counter and switch tabs. The value stays until you close the surface.

[Manage installed plugins](./plugins-install.md) or [explore the catalog](./plugins-catalog.md). You can return to the bundled frontend at any time from **View → Restore Bundled Frontend**.

## Choose a format

- [HTML surfaces](./plugins-html.md) run in a sandboxed frame in a thread. Use one for a self-contained dashboard or utility.
- [JavaScript plugins](./plugins-javascript.md) run inside the frontend. Use one for Settings, project menus, sidebar controls or shared subscriptions. Read [Security and permissions](./plugins-security.md) before enabling one.

[Build your first plugin](./plugins-first.md) with two files and no build tools.
