# Plugins for T3 Code Desktop

> **Unofficial community installer by Christopher Lally.** This project is not affiliated with, endorsed by, or maintained by T3 Tools, Inc.

Install or update the [community frontend](https://github.com/ChrisLally/t3code-plugins) that adds **Settings → Plugins** to T3 Code Desktop. You choose which plugins to install.

## Install or update

On the computer running Desktop, open a terminal with Node.js 22.14 or newer. On Windows, use PowerShell outside WSL. Save unfinished work before updating because Desktop may reload.

```sh
npx t3code-plugins@latest
```

If npm asks to install the package, check its name and proceed only if you trust it. Review the source, frontend version, download size and folder before confirming the download. The installer verifies the ZIP against the release’s SHA-256 checksum.

The installer reads Desktop’s saved selection. If it can’t confirm that this folder is selected, it prints the path and offers to copy it to your clipboard. To activate the frontend, open **View → Use Custom Frontend…** in T3 Code Desktop. Paste the folder path printed by the installer and choose **Trust and Use** only if you trust the build.

Run the same command for future updates. npm supplies the installer, which checks GitHub Releases for the latest frontend. The two versions can differ. You only need to select the folder once.

## Roll back

To restore the previous installer-managed build, run

```sh
npx t3code-plugins@latest --rollback
```

To return to stock T3 Code, choose **View → Restore Bundled Frontend**.

See the [installation guide](https://github.com/ChrisLally/t3code-plugins/blob/main/docs/user/plugins.md) for ZIP installation without Node.js and how to try your first plugin.

## Building plugins

Use [t3code-plugins-sdk](https://www.npmjs.com/package/t3code-plugins-sdk) for Vite previews, builds and TypeScript definitions. The installer and SDK ship independently.
