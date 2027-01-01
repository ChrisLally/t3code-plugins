---
seo:
  description: "Install, activate, update, or roll back the t3code-plugins frontend for T3 Code Desktop while keeping your existing projects and server."
---

# Install and manage the frontend

Add plugins to T3 Code Desktop with the [community frontend](https://github.com/ChrisLally/t3code-plugins). Keep your existing projects, agents and server.

## Install the frontend

Run this on the computer running Desktop with Node.js 22.14 or newer. On Windows, use PowerShell outside WSL.

```sh
npx t3code-plugins@latest
```

1. Review the prompts, confirm installation and copy the folder path.
2. In Desktop, choose **View → Use Custom Frontend…**.
3. Paste the path and choose **Trust and Use** if you trust the build.

[Install without Node.js](#install-from-a-zip-without-nodejs) · [Build from source](https://github.com/ChrisLally/t3code-plugins#try-the-github-checkout)

## Try a plugin

1. Open **Settings → Plugins → Install plugin → Browse**.
2. Select **Counter**, review its [permissions](./plugins-security.md) and install it.
3. In a thread’s right panel, choose **+ → Counter**.

[Browse the catalog](https://plugins.christopherlally.com/catalog) · [Manage plugins](./plugins-install.md) · [Build your first plugin](./plugins-first.md)

## Update the frontend

The custom frontend checks GitHub for new releases shortly after Desktop starts and then hourly, unless your organization disables updates. Click the sidebar update button, review the changes and confirm. For a managed install, the version shown is the minimum you approve. The installer checks GitHub again when the download starts and may install a newer release. Desktop may reload.

With **Update everything**, a new Desktop download can also move to a newer release on the same channel. If Desktop already downloaded the installer, the restart uses that exact version. Individual plugin approvals still apply to the reviewed revisions.

Desktop, the custom frontend and installed plugins have separate versions. [Automatic plugin checks](./plugins-install.md#check-for-updates-automatically) are optional. Turning them off leaves frontend checks running.

To check manually, open **Settings → About → Frontend**. [Update issues or ZIP installation?](./plugins-troubleshooting.md#update-manually)

## Restore the previous version

If you used the installer, run this on the same computer and confirm.

```sh
npx t3code-plugins@latest --rollback
```

To switch back to stock T3 Code, choose **View → Restore Bundled Frontend**.

## Install from a ZIP without Node.js

1. [Download the frontend ZIP](https://github.com/ChrisLally/t3code-plugins/releases/latest/download/t3code-plugins.zip) and [verify it](#verify-the-zip).
2. Extract it somewhere permanent. Keep all files together.
3. In **View → Use Custom Frontend…**, select the folder containing `index.html`, then choose **Trust and Use**.

## Verify the ZIP

Download the checksum from the [same release](https://github.com/ChrisLally/t3code-plugins/releases) as the ZIP. In the download folder, run the command for your system.

| System             | Command                                                                                             |
| ------------------ | --------------------------------------------------------------------------------------------------- |
| macOS              | `shasum -a 256 -c t3code-plugins.zip.sha256`                                                        |
| Linux              | `sha256sum -c t3code-plugins.zip.sha256`                                                            |
| Windows PowerShell | `Get-FileHash .\t3code-plugins.zip -Algorithm SHA256` and compare the result with the checksum file |

Discard the ZIP if the values differ. A match checks file integrity only. It doesn't verify the publisher.
